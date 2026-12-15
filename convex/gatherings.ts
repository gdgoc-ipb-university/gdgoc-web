import { ConvexError, v } from "convex/values";
import { query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { mutation, pagedQuery } from "./functions";
import type { Doc, Id } from "./_generated/dataModel";
import { authComponent, isOwner } from "./auth";
import { can, holdsByRole, isActive, requireMember, requireMemberPermissions, requirePermission, roleOf } from "./access";
import { logAccess } from "./accessLog";
import { cardStatus, profileOf } from "./cards";
import { audienceCounts } from "./memberCounts";
import { memberOptions } from "./memberOptions";
import { gatheringStatus, memberType } from "./schema";
import { cardTokenPattern } from "../src/lib/member-card";
import { maxHelpers, normalizeGathering, validateGathering, type GatheringValues } from "../src/lib/gathering";
import { fromJakartaInput, type AudienceGroup } from "../src/lib/assignment";
import { pageSlice } from "../src/lib/member-table";

// Gatherings and check-in by member card (E10, #117). Staff manage gatherings; door helpers check people in at the
// gatherings they help with, by scanning a card (`/k/<token>`) or from the list of who has not come yet.

const gatheringInput = v.object({ title: v.string(), startsAt: v.string(), endsAt: v.string(), venue: v.string(), audience: v.array(memberType) });

function notFound(): never { throw new ConvexError({ code: "NOT_FOUND", message: "Kegiatan tidak ditemukan." }); }

function clean(values: GatheringValues) {
  const normal = normalizeGathering(values);
  const errors = validateGathering(normal);
  if (Object.keys(errors).length) throw new ConvexError({ code: "VALIDATION", message: "Lengkapi isian yang ditandai.", fields: errors });
  return { title: normal.title, venue: normal.venue, audience: normal.audience, startsAt: fromJakartaInput(normal.startsAt), endsAt: fromJakartaInput(normal.endsAt) };
}

async function gatheringFor(ctx: QueryCtx | MutationCtx, id: Id<"gatherings">) {
  const gathering = await ctx.db.get(id);
  if (!gathering) notFound();
  return gathering;
}

/**
 * A holder of `gatherings.manage`, or a door helper of this gathering. Helpers only check people in; `staff` also manage
 * the gathering.
 */
async function requireDoor(ctx: QueryCtx | MutationCtx, gathering: Doc<"gatherings">) {
  const access = await requireMemberPermissions(ctx);
  const staff = can(access, "gatherings.manage");
  if (!staff && !gathering.helpers.includes(access.user._id)) {
    throw new ConvexError({ code: "FORBIDDEN", message: "Akses ini hanya untuk pengelola kegiatan dan penjaga pintu kegiatan ini." });
  }
  return { ...access, staff };
}

const inAudience = (gathering: Pick<Doc<"gatherings">, "audience">, profile: Pick<Doc<"memberProfiles">, "memberType">) =>
  Boolean(profile.memberType && gathering.audience.includes(profile.memberType));

/**
 * How many active, onboarded members each community tag holds: the stored counts, or, before a rebuild has stored them,
 * a count of every profile.
 */
async function audienceSizes(ctx: QueryCtx): Promise<Record<AudienceGroup, number>> {
  const stored = await audienceCounts(ctx);
  if (stored) return stored;
  const sizes = { member: 0, core: 0, bod: 0 };
  for await (const profile of ctx.db.query("memberProfiles").withIndex("by_completed", (q) => q.gt("completedAt", 0))) {
    if (profile.memberType && !profile.deactivatedAt) sizes[profile.memberType] += 1;
  }
  return sizes;
}
const audienceSize = (gathering: Doc<"gatherings">, sizes: Record<AudienceGroup, number>) => gathering.audience.reduce((sum, group) => sum + sizes[group], 0);

const checkInsOf = (ctx: QueryCtx, id: Id<"gatherings">) => ctx.db.query("checkIns").withIndex("by_gathering_owner", (q) => q.eq("gatheringId", id)).collect();

async function namesOf(ctx: QueryCtx, ids: string[]) {
  const names = new Map<string, string | null>();
  for (const id of new Set(ids)) names.set(id, (await profileOf(ctx, id))?.fullName || (await authComponent.getAnyUserById(ctx, id))?.name || null);
  return names;
}

/** A check-in with its member's name and community tag, and who recorded it. */
const checkInRow = (row: Doc<"checkIns">, profile: Doc<"memberProfiles"> | null, names: Map<string, string | null>) => ({
  _id: row._id, ownerId: row.ownerId, name: profile?.fullName ?? "Anggota yang akunnya sudah dihapus",
  memberType: profile?.memberType ?? null, division: profile?.division ?? null,
  checkedInAt: row.checkedInAt, method: row.method, by: names.get(row.checkedInBy) ?? null, outsideAudience: row.outsideAudience,
});

/** Profiles whose name matches a search, by the search index; as many as a page of results could need. */
const searchProfiles = (ctx: QueryCtx, term: string, limit: number) =>
  ctx.db.query("memberProfiles").withSearchIndex("search_name", (q) => q.search("fullName", term)).take(limit);

/**
 * One page of gatherings, newest first, with how many came out of how many in the audience. `gatherings.manage` sees
 * all; helpers their own. The search reads names and venues; `counts` holds each status's share of it.
 */
export const list = query({
  args: { search: v.string(), status: v.union(v.literal("all"), gatheringStatus), page: v.number(), pageSize: v.number() },
  handler: async (ctx, { search, status, page, pageSize }) => {
    const access = await requireMemberPermissions(ctx);
    const staff = can(access, "gatherings.manage");
    // A few gatherings a month, so all of them are one short read; check-ins are counted for the page only.
    const all = await ctx.db.query("gatherings").withIndex("by_starts").order("desc").collect();
    const visible = staff ? all : all.filter((gathering) => gathering.helpers.includes(access.user._id));
    if (!staff && !visible.length) throw new ConvexError({ code: "FORBIDDEN", message: "Akses ini hanya untuk pengelola kegiatan dan penjaga pintu kegiatan." });
    const term = search.trim().toLowerCase().slice(0, 80);
    const found = term ? visible.filter((gathering) => `${gathering.title}\n${gathering.venue}`.toLowerCase().includes(term)) : visible;
    const counts = { all: found.length, draft: 0, open: 0, closed: 0 };
    for (const gathering of found) counts[gathering.status] += 1;
    const matching = status === "all" ? found : found.filter((gathering) => gathering.status === status);
    const slice = pageSlice(matching.length, page, pageSize);
    const sizes = await audienceSizes(ctx);
    const rows = await Promise.all(matching.slice(slice.start, slice.end).map(async (gathering) => ({
      _id: gathering._id, title: gathering.title, startsAt: gathering.startsAt, endsAt: gathering.endsAt, venue: gathering.venue,
      audience: gathering.audience, status: gathering.status,
      checkIns: (await checkInsOf(ctx, gathering._id)).length, audienceSize: audienceSize(gathering, sizes),
    })));
    return { rows, counts, total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount };
  },
});

/**
 * One gathering for its door: how many came and how many in the audience have not, and a page of who came, newest
 * first, searchable by name. Helpers' names are for staff. Who has not come is found by name with `absent`.
 */
export const get = query({
  // A string, so a mistyped link reads as "not found" instead of failing validation.
  args: { id: v.string(), search: v.string(), page: v.number(), pageSize: v.number() },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("gatherings", args.id);
    const gathering = id && await ctx.db.get(id);
    if (!id || !gathering) { await requirePermission(ctx, "gatherings.manage"); return null; }
    const { staff } = await requireDoor(ctx, gathering);
    const all = (await checkInsOf(ctx, id)).sort((a, b) => b.checkedInAt - a.checkedInAt);
    const term = args.search.trim().slice(0, 80);
    const named = term ? new Set((await searchProfiles(ctx, term, 256)).map((profile) => profile.ownerId)) : null;
    const matching = named ? all.filter((row) => named.has(row.ownerId)) : all;
    const slice = pageSlice(matching.length, args.page, args.pageSize);
    const shown = matching.slice(slice.start, slice.end);
    const names = await namesOf(ctx, [...shown.map((row) => row.checkedInBy), ...(staff ? gathering.helpers : [])]);
    const inside = all.filter((row) => !row.outsideAudience).length;
    return {
      _id: gathering._id, title: gathering.title, startsAt: gathering.startsAt, endsAt: gathering.endsAt, venue: gathering.venue,
      audience: gathering.audience, status: gathering.status, staff,
      helpers: staff ? gathering.helpers.map((ownerId) => ({ ownerId, name: names.get(ownerId) ?? "Anggota" })) : [],
      // Counted from the check-ins as marked when they were made, so a member deactivated since can make it one off.
      came: all.length, absent: Math.max(0, audienceSize(gathering, await audienceSizes(ctx)) - inside),
      checkIns: {
        rows: await Promise.all(shown.map(async (row) => checkInRow(row, await profileOf(ctx, row.ownerId), names))),
        total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
      },
    };
  },
});

const absentShown = 20;

/**
 * Active members of the audience who have not come yet and whose name matches the search, for the door to check in by
 * hand: up to 20, and `more` when a fuller name would find others.
 */
export const absent = query({
  args: { id: v.id("gatherings"), search: v.string() },
  handler: async (ctx, { id, search }) => {
    const gathering = await gatheringFor(ctx, id);
    await requireDoor(ctx, gathering);
    const term = search.trim().slice(0, 80);
    if (term.length < 2) return { rows: [], more: false };
    const [profiles, came] = await Promise.all([searchProfiles(ctx, term, 128), checkInsOf(ctx, id)]);
    const cameIds = new Set(came.map((row) => row.ownerId));
    const matching = profiles.filter((profile) => profile.completedAt && !profile.deactivatedAt && inAudience(gathering, profile) && !cameIds.has(profile.ownerId));
    return {
      rows: matching.slice(0, absentShown).map((profile) => ({ ownerId: profile.ownerId, name: profile.fullName, campus: profile.campus, memberType: profile.memberType ?? null, division: profile.division ?? null })),
      more: matching.length > absentShown || profiles.length === 128,
    };
  },
});

/** Every check-in of a gathering, oldest first, for the staff CSV. */
export const exportCheckIns = query({
  args: { id: v.id("gatherings") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "gatherings.manage");
    const rows = (await checkInsOf(ctx, id)).sort((a, b) => a.checkedInAt - b.checkedInAt);
    const names = await namesOf(ctx, rows.map((row) => row.checkedInBy));
    return Promise.all(rows.map(async (row) => {
      const profile = await profileOf(ctx, row.ownerId);
      return { ...checkInRow(row, profile, names), campus: profile?.campus ?? "", studyProgram: profile?.studyProgram ?? "" };
    }));
  },
});

export const create = mutation({
  args: { values: gatheringInput },
  handler: async (ctx, { values }) => {
    const { user } = await requirePermission(ctx, "gatherings.manage");
    const now = Date.now();
    return ctx.db.insert("gatherings", { ...clean(values), status: "draft", helpers: [], createdBy: user._id, createdAt: now, updatedAt: now });
  },
});

export const update = mutation({
  args: { id: v.id("gatherings"), values: gatheringInput },
  handler: async (ctx, { id, values }) => {
    await requirePermission(ctx, "gatherings.manage");
    await gatheringFor(ctx, id);
    await ctx.db.patch(id, { ...clean(values), updatedAt: Date.now() });
  },
});

/** Draft, open for check-in, or closed. Closing freezes the list; a gathering with check-ins cannot go back to draft. */
export const setStatus = mutation({
  args: { id: v.id("gatherings"), status: gatheringStatus },
  handler: async (ctx, { id, status }) => {
    await requirePermission(ctx, "gatherings.manage");
    const gathering = await gatheringFor(ctx, id);
    if (gathering.status === status) return;
    if (status === "draft" && await ctx.db.query("checkIns").withIndex("by_gathering_owner", (q) => q.eq("gatheringId", id)).first()) {
      throw new ConvexError("Kegiatan yang sudah punya kehadiran tidak bisa kembali ke draft.");
    }
    await ctx.db.patch(id, { status, updatedAt: Date.now() });
  },
});

/** Deletes a draft that nobody has checked in to. */
export const remove = mutation({
  args: { id: v.id("gatherings") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "gatherings.manage");
    const gathering = await gatheringFor(ctx, id);
    if (gathering.status !== "draft") throw new ConvexError("Hanya draft yang bisa dihapus. Tutup kegiatan ini jika sudah selesai.");
    await ctx.db.delete(id);
  },
});

/** Holders of `gatherings.manage` add or remove a door helper: an active, onboarded member without that key by role. Logged like assignment reviewers. */
export const setHelper = mutation({
  args: { id: v.id("gatherings"), ownerId: v.string(), helper: v.boolean() },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "gatherings.manage");
    const gathering = await gatheringFor(ctx, args.id);
    const log = (from: string, to: string) => logAccess(ctx, { actorId: actor.user._id, targetId: args.ownerId, change: "gatheringHelper", from, to, gatheringId: gathering._id });
    if (!args.helper) {
      if (!gathering.helpers.includes(args.ownerId)) return;
      await ctx.db.patch(gathering._id, { helpers: gathering.helpers.filter((id) => id !== args.ownerId), updatedAt: Date.now() });
      await log("on", "off");
      return;
    }
    if (gathering.helpers.includes(args.ownerId)) return;
    const profile = await profileOf(ctx, args.ownerId);
    if (!profile?.completedAt) throw new ConvexError({ code: "NOT_FOUND", message: "Member tidak ditemukan." });
    if (profile.deactivatedAt) throw new ConvexError("Aktifkan kembali akun ini sebelum menjadikannya penjaga pintu.");
    const account = await authComponent.getAnyUserById(ctx, args.ownerId);
    if (isOwner(account?.email ?? "", Boolean(account?.emailVerified)) || await holdsByRole(ctx, args.ownerId, profile, "gatherings.manage")) {
      throw new ConvexError("Anggota ini sudah bisa mencatat kehadiran di semua kegiatan lewat perannya.");
    }
    if (gathering.helpers.length >= maxHelpers) throw new ConvexError(`Maksimal ${maxHelpers} penjaga pintu per kegiatan.`);
    await ctx.db.patch(gathering._id, { helpers: [...gathering.helpers, args.ownerId], updatedAt: Date.now() });
    await log("off", "on");
  },
});

/**
 * The members whose name matches `search` that `setHelper` would add to this gathering (#683): active, not an owner, not
 * holding `gatherings.manage` by a role, and not one of its door helpers already.
 */
export const helperOptions = query({
  args: { id: v.id("gatherings"), search: v.string() },
  handler: async (ctx, { id, search }) => {
    const viewer = await requirePermission(ctx, "gatherings.manage");
    const gathering = await gatheringFor(ctx, id);
    const picked = new Set(gathering.helpers);
    return memberOptions(ctx, viewer, search, { holds: "gatherings.manage", skip: (profile) => picked.has(profile.ownerId) });
  },
});

/**
 * Checks a member in while the gathering is open: by a scanned card's token, or by account from the door's list.
 * A second check-in reports the first one's time. Someone outside the audience is checked in only with `allowOutside`,
 * after the door has seen the warning, and is marked as such.
 */
export const checkIn = mutation({
  args: { id: v.id("gatherings"), token: v.optional(v.string()), ownerId: v.optional(v.string()), allowOutside: v.optional(v.boolean()) },
  handler: async (ctx, { id, token, ownerId, allowOutside }) => {
    const gathering = await gatheringFor(ctx, id);
    const door = await requireDoor(ctx, gathering);
    if (gathering.status !== "open") throw new ConvexError("Check-in kegiatan ini belum dibuka atau sudah ditutup.");
    let holderId: string, method: "scan" | "manual";
    if (token !== undefined) {
      const card = cardTokenPattern.test(token) ? await ctx.db.query("memberCards").withIndex("by_token", (q) => q.eq("token", token)).first() : null;
      const holder = card ? { profile: await profileOf(ctx, card.ownerId), user: await authComponent.getAnyUserById(ctx, card.ownerId) } : { profile: null, user: null };
      if (!card || cardStatus(card, holder, Date.now()) !== "valid") throw new ConvexError("Kartu ini tidak berlaku, jadi kehadirannya tidak bisa dicatat.");
      holderId = card.ownerId; method = "scan";
    } else if (ownerId !== undefined) {
      holderId = ownerId; method = "manual";
    } else throw new ConvexError("Pindai kartu atau pilih anggota yang hadir.");
    const profile = await profileOf(ctx, holderId);
    const user = profile && await authComponent.getAnyUserById(ctx, holderId);
    if (!profile?.completedAt || !isActive(roleOf(user?.email ?? "", Boolean(user?.emailVerified)), profile)) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Anggota ini tidak aktif." });
    }
    const existing = await ctx.db.query("checkIns").withIndex("by_gathering_owner", (q) => q.eq("gatheringId", id).eq("ownerId", holderId)).unique();
    if (existing) return { result: "already" as const, name: profile.fullName, checkedInAt: existing.checkedInAt };
    const outsideAudience = !inAudience(gathering, profile);
    if (outsideAudience && !allowOutside) return { result: "outside" as const, name: profile.fullName, memberType: profile.memberType ?? null, division: profile.division ?? null };
    const checkedInAt = Date.now();
    await ctx.db.insert("checkIns", { gatheringId: id, ownerId: holderId, checkedInAt, checkedInBy: door.user._id, method, outsideAudience });
    return { result: "checkedIn" as const, name: profile.fullName, checkedInAt };
  },
});

/** Staff undo a mistaken check-in while the gathering is still open. */
export const removeCheckIn = mutation({
  args: { id: v.id("checkIns") },
  handler: async (ctx, { id }) => {
    await requirePermission(ctx, "gatherings.manage");
    const row = await ctx.db.get(id);
    if (!row) return;
    const gathering = await gatheringFor(ctx, row.gatheringId);
    if (gathering.status !== "open") throw new ConvexError("Daftar hadir kegiatan yang sudah ditutup tidak bisa diubah.");
    await ctx.db.delete(id);
  },
});

/**
 * One page of the caller's own check-ins (#787), newest first, for their card page: one `by_owner` range, with each
 * gathering read for the page's rows only. It used to stop at the newest 50.
 */
export const mine = pagedQuery({
  args: { page: v.number(), pageSize: v.number() },
  load: async (ctx) => {
    const { user } = await requireMember(ctx);
    return ctx.db.query("checkIns").withIndex("by_owner", (q) => q.eq("ownerId", user._id)).order("desc");
  },
  legacy: async (ctx, history) => checkInRows(ctx, await history.take(50)),
  page: async (ctx, history, { page, pageSize }) => {
    const checkIns = await history.collect();
    const slice = pageSlice(checkIns.length, page, pageSize);
    const rows = await checkInRows(ctx, checkIns.slice(slice.start, slice.end));
    return { rows, total: checkIns.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount };
  },
});

async function checkInRows(ctx: QueryCtx, rows: Doc<"checkIns">[]) {
  return (await Promise.all(rows.map(async (row) => {
    const gathering = await ctx.db.get(row.gatheringId);
    return gathering && { _id: row._id, title: gathering.title, venue: gathering.venue, startsAt: gathering.startsAt, endsAt: gathering.endsAt, checkedInAt: row.checkedInAt };
  }))).filter((row) => row !== null);
}
