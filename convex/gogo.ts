import { ConvexError, v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { internalMutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { mutation, pagedQuery } from "./functions";
import { scheduled } from "./cronTasks";
import type { Doc, Id } from "./_generated/dataModel";
import { can, requirePermission } from "./access";
import { linkOf } from "./discordLinks";
import { gogoKind, gogoLiveliness } from "./schema";
import { accountNames, audit, deleteFact, discordNames, gogoState, insertFact, knownNames, liveFacts, nextVersion, patchState, updateFact } from "./gogoStore";
import { wibDay } from "../src/lib/gathering";
import { ACTIVITY_MS, AUDIT_MS, auditAreaActions, auditAreas, channelFilters, checkFact, FACT_LIMIT, factFilters, inChannelFilter, inFactFilter, isSnowflake, matchesFact, recentDays, refusalLabels, TOMBSTONE_MS, validPauseEnd, type ChannelFilter, type FactFilter, type FactInput } from "../src/lib/gogo";
import { matchesSearch } from "../src/lib/list-params";
import { pageSlice } from "../src/lib/member-table";

// Gogo's staff page (#401, docs/GOGO.md): staff (owners and active admins) and Moderator Discord (#673) manage the memory
// and the channels and see the activity; owners and moderators change the trusted teachers. Members' /memori notes are
// never here.

/** When Gogo last synced, the size of its memory, and what the viewer may change. */
export const overview = query({
  args: {},
  handler: async (ctx) => {
    const access = await requirePermission(ctx, "gogo.manage");
    const [state, requests, facts] = await Promise.all([gogoState(ctx), ctx.db.query("gogoRequests").first(), liveFacts(ctx)]);
    return {
      lastSeenAt: requests?.lastSeenAt ?? null, importedAt: state.importedAt ?? null, channelsConfigured: state.channelsConfigured,
      facts: facts.filter((fact) => fact.kind === "fact").length, rules: facts.filter((fact) => fact.kind === "rule").length, limit: FACT_LIMIT,
      canManageTeachers: can(access, "gogo.teachers.manage"),
    };
  },
});

/**
 * One page of the live facts and rules (#685), pinned first, then the most recently used, with who taught or added each.
 * The search covers the text, topic and triggers; `counts` gives each tab after the search, and `stored` the memory's
 * size against FACT_LIMIT. There are at most FACT_LIMIT live facts, so they are filtered here; names are read for the
 * page's rows only.
 */
export const facts = query({
  args: { search: v.string(), filter: v.union(...factFilters.map((value) => v.literal(value))), page: v.number(), pageSize: v.number() },
  handler: async (ctx, { search, filter, page, pageSize }) => {
    await requirePermission(ctx, "gogo.manage");
    const live = (await liveFacts(ctx)).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.lastUsedAt - a.lastUsedAt);
    const found = live.filter((fact) => matchesFact(fact, search.slice(0, 80)));
    const counts = Object.fromEntries(factFilters.map((value) => [value, found.filter((fact) => inFactFilter(fact, value)).length])) as Record<FactFilter, number>;
    const matching = found.filter((fact) => inFactFilter(fact, filter));
    const slice = pageSlice(matching.length, page, pageSize);
    const discordName = discordNames(ctx), accountName = accountNames(ctx);
    const rows = await Promise.all(matching.slice(slice.start, slice.end).map(async (fact) => ({
      id: fact._id, kind: fact.kind, text: fact.text, topic: fact.topic, source: fact.source, triggers: fact.triggers, pinned: fact.pinned,
      createdAt: fact.createdAt, lastUsedAt: fact.lastUsedAt, version: fact.version,
      teacher: fact.teacherId ? { discordId: fact.teacherId, name: await discordName(fact.teacherId) } : null,
      addedBy: fact.addedBy ? await accountName(fact.addedBy) : null,
    })));
    const rules = live.filter((fact) => fact.kind === "rule").length;
    return { rows, total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount, counts, stored: { facts: live.length - rules, rules } };
  },
});

const invalid = (message: string) => new ConvexError({ code: "INVALID", message });

/** Checks a fact typed on the page; a rule's triggers are also checked against the names the site knows. */
async function checked(ctx: MutationCtx, input: FactInput) {
  const result = checkFact(input, { names: input.kind === "rule" ? await knownNames(ctx) : [] });
  if (!result.ok) throw invalid(refusalLabels[result.why]);
  return result.fact;
}

async function liveFact(ctx: MutationCtx, id: Id<"gogoFacts">) {
  const row = await ctx.db.get(id);
  if (!row || row.deletedAt !== undefined) throw new ConvexError({ code: "NOT_FOUND", message: "Ingatan ini sudah tidak ada." });
  return row;
}

const factFields = { kind: gogoKind, text: v.string(), topic: v.string(), triggers: v.array(v.string()) };

/** Adds a fact or a rule as staff's word. */
export const addFact = mutation({
  args: { ...factFields, pinned: v.boolean() },
  handler: async (ctx, { kind, text, topic, triggers, pinned }) => {
    const actor = await requirePermission(ctx, "gogo.manage");
    const fact = await checked(ctx, { kind, text, topic, triggers, source: "staff", teacherId: null });
    if ((await liveFacts(ctx)).length >= FACT_LIMIT) throw invalid(refusalLabels.full);
    const now = Date.now();
    const { id } = await insertFact(ctx, fact, { pinned, createdAt: now, lastUsedAt: now, addedBy: actor.user._id });
    await audit(ctx, { via: "dashboard", actorId: actor.user._id, action: "factAdded", target: id, detail: pinned ? `${kind},pinned` : kind });
    return id;
  },
});

/**
 * Edits a fact's kind, text, topic and triggers, from the `version` the form opened with: a change made since, here or by
 * Gogo, is refused rather than overwritten. Staff vouch for what they edit, so it becomes staff's word; a taught rule
 * keeps its teacher while it stays a rule. Nothing is logged when nothing changed.
 */
export const editFact = mutation({
  args: { id: v.id("gogoFacts"), version: v.number(), ...factFields },
  handler: async (ctx, { id, version, kind, text, topic, triggers }) => {
    const actor = await requirePermission(ctx, "gogo.manage");
    const row = await liveFact(ctx, id);
    if (row.version !== version) throw new ConvexError({ code: "CHANGED", message: "Ingatan ini berubah sejak dibuka. Tutup, lalu buka lagi untuk melihat isinya sekarang." });
    // A rule keeps who taught it; one edited into a plain fact has no teacher, as the bot keeps it.
    const fact = await checked(ctx, { kind, text, topic, triggers, source: "staff", teacherId: kind === "rule" ? row.teacherId ?? null : null });
    const result = await updateFact(ctx, row, fact, row.pinned);
    if (result) await audit(ctx, { via: "dashboard", actorId: actor.user._id, action: "factEdited", target: id, detail: result.changed });
  },
});

/** Pins a fact, so it never expires, or unpins it. */
export const pinFact = mutation({
  args: { id: v.id("gogoFacts"), pinned: v.boolean() },
  handler: async (ctx, { id, pinned }) => {
    const actor = await requirePermission(ctx, "gogo.manage");
    const row = await liveFact(ctx, id);
    const { kind, text, topic, source, triggers } = row;
    if (!(await updateFact(ctx, row, { kind, text, topic, source, triggers, teacherId: row.teacherId ?? null }, pinned))) return;
    await audit(ctx, { via: "dashboard", actorId: actor.user._id, action: pinned ? "factPinned" : "factUnpinned", target: id });
  },
});

/** Deletes a fact; Gogo forgets it on its next pull. */
export const removeFact = mutation({
  args: { id: v.id("gogoFacts") },
  handler: async (ctx, { id }) => {
    const actor = await requirePermission(ctx, "gogo.manage");
    await deleteFact(ctx, await liveFact(ctx, id), Date.now());
    await audit(ctx, { via: "dashboard", actorId: actor.user._id, action: "factDeleted", target: id });
  },
});

/**
 * The audit trail, newest first, with names looked up as it is read. A fact's current text is shown while it exists;
 * the log itself never kept it. `area` keeps the changes to one part of Gogo (#685); without it, every change. The log
 * keeps a year, and a page that has to read far for a rare area is split by Convex and continued by the page.
 */
export const auditLog = query({
  args: { paginationOpts: paginationOptsValidator, area: v.optional(v.union(...auditAreas.map((value) => v.literal(value)))) },
  handler: async (ctx, { paginationOpts, area = "all" }) => {
    await requirePermission(ctx, "gogo.manage");
    const discordName = discordNames(ctx), accountName = accountNames(ctx);
    const rows = ctx.db.query("gogoAudit").withIndex("by_at").order("desc");
    const actions = area === "all" ? null : auditAreaActions[area];
    const result = await (actions ? rows.filter((q) => q.or(...actions.map((action) => q.eq(q.field("action"), action)))) : rows).paginate(paginationOpts);
    return {
      ...result,
      page: await Promise.all(result.page.map(async (row) => {
        let subject: string | null = null;
        if (row.action.startsWith("fact")) {
          const factId = ctx.db.normalizeId("gogoFacts", row.target);
          const fact = factId && await ctx.db.get(factId);
          subject = fact && fact.deletedAt === undefined ? fact.text : null;
        } else if (row.action.startsWith("teacher")) subject = await discordName(row.target);
        else if (row.action === "channelChanged") subject = (await ctx.db.query("gogoChannels").withIndex("by_channel", (q) => q.eq("channelId", row.target)).first())?.name ?? null;
        return {
          _id: row._id, at: row.at, via: row.via, action: row.action, target: row.target, detail: row.detail ?? null, subject,
          actor: row.actorId ? await accountName(row.actorId) : null,
          discord: row.discordId ? { id: row.discordId, name: await discordName(row.discordId) } : null,
        };
      })),
    };
  },
});

/**
 * One page of the trusted teachers (#787), newest first, with who allowed each (an account on the page, or an
 * Administrator in Discord). The teachers are one `by_removed` range. A search matches the name the bot saw and the
 * Discord ID, plus the members found by name through the search index who linked that Discord account; names are read
 * for the page's rows only. `all` is how many teachers there are before the search.
 */
export const teachers = pagedQuery({
  args: { search: v.string(), page: v.number(), pageSize: v.number() },
  load: async (ctx) => {
    await requirePermission(ctx, "gogo.manage");
    return (await ctx.db.query("gogoTeachers").withIndex("by_removed", (q) => q.eq("removedAt", undefined)).collect()).sort((a, b) => b.allowedAt - a.allowedAt);
  },
  legacy: async (ctx, all) => ({ teachers: await teacherRows(ctx, all) }),
  page: async (ctx, all, { search, page, pageSize }) => {
    const term = search.trim().slice(0, 80);
    const members = term.length >= 2 ? await ctx.db.query("memberProfiles").withSearchIndex("search_name", (q) => q.search("fullName", term)).take(50) : [];
    const linked = new Set((await Promise.all(members.map((profile) => linkOf(ctx, profile.ownerId)))).flatMap((link) => (link ? [link.discordId] : [])));
    const found = term ? all.filter((row) => linked.has(row.discordId) || matchesSearch(term, row.name, row.discordId)) : all;
    const slice = pageSlice(found.length, page, pageSize);
    const rows = await teacherRows(ctx, found.slice(slice.start, slice.end));
    return { rows, all: all.length, total: found.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount };
  },
});

function teacherRows(ctx: QueryCtx, teachers: Doc<"gogoTeachers">[]) {
  const discordName = discordNames(ctx), accountName = accountNames(ctx);
  return Promise.all(teachers.map(async (row) => {
    const admin = row.allowedBy.startsWith("discord:") ? row.allowedBy.slice("discord:".length) : null;
    return {
      discordId: row.discordId, name: await discordName(row.discordId), allowedAt: row.allowedAt,
      // An import may not know who allowed a teacher: "discord:" without an id.
      allowedBy: admin !== null ? { via: "discord" as const, name: admin ? (await discordName(admin)) ?? admin : null } : { via: "dashboard" as const, name: await accountName(row.allowedBy) },
    };
  }));
}

/**
 * Owners and moderators: members found by their name or their Discord username (#673) who linked Discord, joined the
 * server and aren't teachers yet, at most 10, for the allow form. Two search index reads of 25 at most, name matches
 * first, rather than every Discord link.
 */
export const teacherCandidates = query({
  args: { search: v.string() },
  handler: async (ctx, { search }) => {
    await requirePermission(ctx, "gogo.teachers.manage");
    const term = search.trim();
    if (term.length < 2) return [];
    const [byName, byUsername] = await Promise.all([
      ctx.db.query("memberProfiles").withSearchIndex("search_name", (q) => q.search("fullName", term)).take(25),
      ctx.db.query("discordLinks").withSearchIndex("search_username", (q) => q.search("username", term)).take(25),
    ]);
    const pairs: { profile: Doc<"memberProfiles"> | null; link: Doc<"discordLinks"> | null }[] = [
      ...await Promise.all(byName.map(async (profile) => ({ profile, link: await linkOf(ctx, profile.ownerId) }))),
      ...await Promise.all(byUsername.map(async (link) => ({ link, profile: await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", link.ownerId)).unique() }))),
    ];
    const found = new Map<string, { discordId: string; name: string; username: string | null }>();
    for (const { profile, link } of pairs) {
      if (!profile || !link || link.joinStatus !== "joined" || found.has(link.discordId)) continue;
      const teacher = await ctx.db.query("gogoTeachers").withIndex("by_discord", (q) => q.eq("discordId", link.discordId)).first();
      if (teacher && teacher.removedAt === undefined) continue;
      found.set(link.discordId, { discordId: link.discordId, name: profile.fullName, username: link.username ?? null });
      if (found.size === 10) break;
    }
    return [...found.values()];
  },
});

/** Lets a Discord member teach Gogo rules: owners and moderators here, as a server Administrator can in Discord. */
export const allowTeacher = mutation({
  args: { discordId: v.string() },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "gogo.teachers.manage");
    const discordId = args.discordId.trim();
    if (!isSnowflake(discordId)) throw invalid("Itu bukan ID Discord: 17 sampai 20 angka.");
    const row = await ctx.db.query("gogoTeachers").withIndex("by_discord", (q) => q.eq("discordId", discordId)).first();
    if (row && row.removedAt === undefined) return;
    const version = await nextVersion(ctx), now = Date.now();
    if (row) await ctx.db.patch(row._id, { removedAt: undefined, allowedAt: now, allowedBy: actor.user._id, version });
    else await ctx.db.insert("gogoTeachers", { discordId, allowedAt: now, allowedBy: actor.user._id, version });
    await audit(ctx, { via: "dashboard", actorId: actor.user._id, action: "teacherAllowed", target: discordId });
  },
});

/** Stops a teacher from teaching; the rules they taught stay until staff delete them. Owners and moderators. */
export const removeTeacher = mutation({
  args: { discordId: v.string() },
  handler: async (ctx, { discordId }) => {
    const actor = await requirePermission(ctx, "gogo.teachers.manage");
    const row = await ctx.db.query("gogoTeachers").withIndex("by_discord", (q) => q.eq("discordId", discordId)).first();
    if (!row || row.removedAt !== undefined) throw new ConvexError({ code: "NOT_FOUND", message: "Pengajar ini sudah tidak ada." });
    await ctx.db.patch(row._id, { removedAt: Date.now(), version: await nextVersion(ctx) });
    await audit(ctx, { via: "dashboard", actorId: actor.user._id, action: "teacherRemoved", target: discordId });
  },
});

/**
 * One page of the public channels Gogo last reported (#787), by category and position, with their settings, and whether
 * those decide. The channels are one read of the table (a Discord server's channels, plus those gone for under 90 days).
 * A search matches the name or category; `show` picks a tab, and `counts` gives each tab after the search. `keep` holds
 * the channels changed while a tab or search is on, which stay on it so the rows don't shift under the pointer. `now`
 * comes from the page, rounded to its minute, so a pause that ends moves its channel off Dijeda while the page is open.
 */
export const channels = pagedQuery({
  args: {
    search: v.string(), show: v.union(...channelFilters.map((value) => v.literal(value))), keep: v.array(v.string()), now: v.number(),
    page: v.number(), pageSize: v.number(),
  },
  load: async (ctx) => {
    await requirePermission(ctx, "gogo.manage");
    const state = await gogoState(ctx);
    const all = (await ctx.db.query("gogoChannels").collect()).filter((row) => !row.gone)
      .sort((a, b) => (a.category ?? "").localeCompare(b.category ?? "", "id") || a.position - b.position);
    return { configured: state.channelsConfigured, all };
  },
  legacy: async (_, { configured, all }) => ({ configured, channels: all.map(channelView) }),
  page: async (_, { configured, all }, { search, show, keep, now, page, pageSize }) => {
    const term = search.trim().slice(0, 80).replace(/^#/, "");
    const found = all.filter((row) => matchesSearch(term, row.name, row.category));
    const counts = Object.fromEntries(channelFilters.map((value) => [value, found.filter((row) => inChannelFilter(row, value, now)).length])) as Record<ChannelFilter, number>;
    const kept = new Set(keep.slice(0, 200));
    const matching = found.filter((row) => inChannelFilter(row, show, now) || kept.has(row.channelId));
    const slice = pageSlice(matching.length, page, pageSize);
    return {
      configured, all: all.length, counts, rows: matching.slice(slice.start, slice.end).map(channelView),
      total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
    };
  },
});

function channelView(row: Doc<"gogoChannels">) {
  return {
    channelId: row.channelId, name: row.name, category: row.category ?? null, envChat: row.envChat,
    reads: row.reads, chimes: row.chimes, liveliness: row.liveliness, paused: row.paused, pausedUntil: row.pausedUntil ?? null,
  };
}

const onOff = (value: boolean) => (value ? "on" : "off");

/**
 * Saves one channel's settings. The first save makes the site's settings decide where Gogo reads, over CHAT_CHANNEL_IDS,
 * so every channel takes a new version and the bot gets the whole set.
 */
export const saveChannel = mutation({
  args: { channelId: v.string(), reads: v.boolean(), chimes: v.boolean(), liveliness: gogoLiveliness, paused: v.boolean(), pausedUntil: v.union(v.number(), v.null()) },
  handler: async (ctx, { channelId, reads, chimes, liveliness, paused, pausedUntil }) => {
    const actor = await requirePermission(ctx, "gogo.manage");
    const row = await ctx.db.query("gogoChannels").withIndex("by_channel", (q) => q.eq("channelId", channelId)).first();
    if (!row || row.gone) throw new ConvexError({ code: "NOT_FOUND", message: "Channel ini belum dilaporkan Gogo." });
    const now = Date.now(), until = paused ? pausedUntil : null;
    if (paused && !validPauseEnd(until, now)) throw invalid("Jeda berakhir dalam setahun ke depan, atau sampai dilanjutkan.");
    const changes = [
      row.reads !== reads && `reads=${onOff(reads)}`, row.chimes !== chimes && `chimes=${onOff(chimes)}`,
      row.liveliness !== liveliness && `liveliness=${liveliness}`,
      (row.paused !== paused || (row.pausedUntil ?? null) !== until) && `paused=${paused ? until ?? "on" : "off"}`,
    ].filter((change): change is string => Boolean(change));
    const configured = (await gogoState(ctx)).channelsConfigured;
    if (!changes.length && configured) return;
    if (!configured) {
      await patchState(ctx, { channelsConfigured: true });
      for (const other of await ctx.db.query("gogoChannels").collect()) if (other._id !== row._id) await ctx.db.patch(other._id, { version: await nextVersion(ctx) });
    }
    await ctx.db.patch(row._id, { reads, chimes, liveliness, paused, pausedUntil: until ?? undefined, version: await nextVersion(ctx), updatedAt: now });
    await audit(ctx, { via: "dashboard", actorId: actor.user._id, action: "channelChanged", target: channelId, detail: [...(configured ? [] : ["configured"]), ...changes].join(",") });
  },
});

/** Hands the choice of channels back to CHAT_CHANNEL_IDS, and sets every channel back to it. */
export const resetChannels = mutation({
  args: {},
  handler: async (ctx) => {
    const actor = await requirePermission(ctx, "gogo.manage");
    if (!(await gogoState(ctx)).channelsConfigured) return;
    await patchState(ctx, { channelsConfigured: false });
    for (const row of await ctx.db.query("gogoChannels").collect()) {
      await ctx.db.patch(row._id, { reads: row.envChat, chimes: true, liveliness: "normal", paused: false, pausedUntil: undefined, updatedAt: Date.now() });
    }
    await audit(ctx, { via: "dashboard", actorId: actor.user._id, action: "channelsReset", target: "all" });
  },
});

/** The last 7, 14 or 30 WIB days: each day's counts per channel and its limit use, with the channels' names. */
export const activity = query({
  args: { days: v.union(v.literal(7), v.literal(14), v.literal(30)) },
  handler: async (ctx, { days }) => {
    await requirePermission(ctx, "gogo.manage");
    const list = recentDays(Date.now(), days);
    const [rows, limits] = await Promise.all([
      Promise.all(list.map((day) => ctx.db.query("gogoActivity").withIndex("by_day", (q) => q.eq("day", day)).collect())),
      Promise.all(list.map((day) => ctx.db.query("gogoDays").withIndex("by_day", (q) => q.eq("day", day)).first())),
    ]);
    const names = new Map((await ctx.db.query("gogoChannels").collect()).map((row) => [row.channelId, row.name]));
    const ids = [...new Set(rows.flat().map((row) => row.channelId))];
    return {
      days: list.map((day, index) => ({
        day, limits: limits[index]?.limits ?? null,
        channels: rows[index].map(({ channelId, answers, chimeIns, reactions, requests, limited, learned, costMicroUsd }) => ({ channelId, answers, chimeIns, reactions, requests, limited, learned, costMicroUsd })),
      })),
      channels: ids.map((channelId) => ({ channelId, name: channelId === "dm" ? null : names.get(channelId) ?? null })),
    };
  },
});

/**
 * Daily: drops tombstones older than 30 days, raising the floor below which a pull starts over; audit rows older than a
 * year; and daily counts, limit use and channels gone from the server for more than 90 days. A few hundred at a time; the
 * next run takes the rest.
 */
const maintenance = {
  args: {},
  handler: async (ctx: MutationCtx) => {
    const now = Date.now(), cutoff = now - TOMBSTONE_MS;
    let floor = (await gogoState(ctx)).floor;
    for (const row of await ctx.db.query("gogoFacts").withIndex("by_deleted", (q) => q.gte("deletedAt", 0).lt("deletedAt", cutoff)).take(500)) {
      floor = Math.max(floor, row.version);
      await ctx.db.delete(row._id);
    }
    for (const row of await ctx.db.query("gogoTeachers").withIndex("by_removed", (q) => q.gte("removedAt", 0).lt("removedAt", cutoff)).take(500)) {
      floor = Math.max(floor, row.version);
      await ctx.db.delete(row._id);
    }
    if (floor !== (await gogoState(ctx)).floor) await patchState(ctx, { floor });
    for (const row of await ctx.db.query("gogoAudit").withIndex("by_at", (q) => q.lt("at", now - AUDIT_MS)).take(500)) await ctx.db.delete(row._id);
    const oldDay = wibDay(now - ACTIVITY_MS);
    for (const row of await ctx.db.query("gogoActivity").withIndex("by_day", (q) => q.lt("day", oldDay)).take(500)) await ctx.db.delete(row._id);
    for (const row of await ctx.db.query("gogoDays").withIndex("by_day", (q) => q.lt("day", oldDay)).take(500)) await ctx.db.delete(row._id);
    for (const row of await ctx.db.query("gogoChannels").collect()) if (row.gone && row.goneAt !== undefined && row.goneAt < now - ACTIVITY_MS) await ctx.db.delete(row._id);
  },
};
export const purge = internalMutation(maintenance);
export const scheduledPurge = internalMutation({ args: {}, handler: scheduled(maintenance.handler) });
