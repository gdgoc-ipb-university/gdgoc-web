/**
 * The Peran page (#701, ADR 0023): roles as sets of catalog keys, and who holds them. Every function needs `roles.manage`,
 * and none gives or takes a key its caller does not hold (`requireHolds`): adding or removing a key, giving or taking a
 * role, and setting or clearing a tag rule (which gives the role to everyone with that tag) all count.
 *
 * No change here can leave the chapter without anyone able to manage roles. Owners always can, from the server
 * configuration, and a caller who is not an owner holds `roles.manage` and may not end their own (`requireKeepsManaging`),
 * so whoever made a change can still manage roles after it.
 */
import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { authComponent, isOwner } from "./auth";
import { combinePermissions, requireHolds, requirePermission, roleOf, rolesOf, tagDivisionOf } from "./access";
import { logAccess } from "./accessLog";
import { patchProfile } from "./memberCounts";
import { isPermission, normalizePermissions, roleLimits } from "../src/lib/permissions";
import { divisions, memberTagLabel, type MemberType } from "../src/lib/onboarding";

type Actor = Awaited<ReturnType<typeof requirePermission>>;

const notFound = () => new ConvexError({ code: "NOT_FOUND", message: "Peran ini tidak ditemukan. Mungkin baru saja dihapus." });
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "id");
/** Names compare without case or repeated spaces, so "Humas" and " humas " are one name. */
const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase("id-ID");

/** Active, onboarded members holding a division's tag roles: a staff-confirmed Core Team or BoD tag in it. */
async function tagHolders(ctx: QueryCtx | MutationCtx, division: string) {
  const profiles = await ctx.db.query("memberProfiles").withIndex("by_division", (q) => q.eq("division", division)).collect();
  return profiles.filter((profile) => profile.completedAt && !profile.deactivatedAt && tagDivisionOf(profile) === division);
}

/** A role as the page shows it. Keys that left the catalog grant nothing, so they are not shown. */
function roleView(role: Doc<"roles">) {
  return {
    id: role._id, name: role.name, description: role.description, permissions: role.permissions.filter(isPermission),
    tagDivision: role.tagDivision ?? null, system: Boolean(role.system), updatedAt: role.updatedAt,
  };
}

/** Every role (at most 50) by name, each with how many members hold it: given by hand, or by tag for a tag role. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "roles.manage");
    const roles = await ctx.db.query("roles").collect();
    const counts = await Promise.all(roles.map(async (role) => role.tagDivision
      ? (await tagHolders(ctx, role.tagDivision)).length
      : (await ctx.db.query("roleAssignments").withIndex("by_role", (q) => q.eq("roleId", role._id)).collect()).length));
    return roles.map((role, index) => ({ ...roleView(role), members: counts[index] })).sort(byName);
  },
});

/** One role with its members: those given it by hand, and apart, those who hold it by tag. Names only, by name. */
export const get = query({
  // Any string, as the page passes its URL segment: one that is no role's ID finds nothing.
  args: { id: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "roles.manage");
    const id = ctx.db.normalizeId("roles", args.id);
    const role = id && await ctx.db.get(id);
    if (!id || !role) return null;
    const rows = await ctx.db.query("roleAssignments").withIndex("by_role", (q) => q.eq("roleId", id)).collect();
    const members = await Promise.all(rows.map(async (row) => {
      const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", row.ownerId)).unique();
      return { ownerId: row.ownerId, name: profile?.fullName ?? "", active: Boolean(profile?.completedAt && !profile.deactivatedAt), since: row.assignedAt };
    }));
    const byTag = role.tagDivision ? (await tagHolders(ctx, role.tagDivision)).map((profile) => ({ ownerId: profile.ownerId, name: profile.fullName })) : [];
    return { ...roleView(role), members: members.sort(byName), byTag: byTag.sort(byName) };
  },
});

/**
 * Members a role can be given to, found by name for the picker on its page: active and onboarded, not owners, and not
 * holding it yet; at most 10. One search index read of 25 at most. Names and community tags only, as `get` shows.
 */
export const candidates = query({
  args: { roleId: v.id("roles"), search: v.string() },
  handler: async (ctx, { roleId, search }) => {
    await requirePermission(ctx, "roles.manage");
    const term = search.trim();
    if (term.length < 2) return [];
    const found = await ctx.db.query("memberProfiles").withSearchIndex("search_name", (q) => q.search("fullName", term)).take(25);
    const picked: { ownerId: string; name: string; tag: string }[] = [];
    for (const profile of found) {
      if (!profile.completedAt || profile.deactivatedAt) continue;
      if (await ctx.db.query("roleAssignments").withIndex("by_owner", (q) => q.eq("ownerId", profile.ownerId).eq("roleId", roleId)).first()) continue;
      const user = await authComponent.getAnyUserById(ctx, profile.ownerId);
      if (!user || isOwner(user.email, user.emailVerified)) continue;
      picked.push({ ownerId: profile.ownerId, name: profile.fullName, tag: memberTagLabel(profile.memberType as MemberType, profile.division) });
      if (picked.length === 10) break;
    }
    return picked;
  },
});

/**
 * One member's roles, for the Peran section of their page: every role (at most 50) with whether they hold it by hand,
 * since when, or by their confirmed tag. `null` for an account that is not an onboarded member.
 */
export const memberRoles = query({
  args: { ownerId: v.string() },
  handler: async (ctx, { ownerId }) => {
    await requirePermission(ctx, "roles.manage");
    const [profile, user] = await Promise.all([
      ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique(), authComponent.getAnyUserById(ctx, ownerId),
    ]);
    if (!profile?.completedAt || !user) return null;
    const [roles, rows] = await Promise.all([
      ctx.db.query("roles").collect(), ctx.db.query("roleAssignments").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect(),
    ]);
    const given = new Map(rows.map((row) => [row.roleId, row.assignedAt]));
    const division = tagDivisionOf(profile);
    return {
      owner: isOwner(user.email, user.emailVerified), active: !profile.deactivatedAt,
      roles: roles.map((role) => ({
        ...roleView(role), since: given.get(role._id) ?? null,
        held: given.has(role._id) ? "hand" as const : role.tagDivision && role.tagDivision === division ? "tag" as const : null,
      })).sort(byName),
    };
  },
});

const roleFields = { name: v.string(), description: v.string(), permissions: v.array(v.string()), tagDivision: v.union(v.string(), v.null()) };

/** A role's fields as stored: trimmed, within `roleLimits`, keys normalised, and a tag rule naming a known division. */
function cleanRole(args: { name: string; description: string; permissions: string[]; tagDivision: string | null }) {
  const name = args.name.trim().replace(/\s+/g, " "), description = args.description.trim();
  if (!name) throw new ConvexError("Isi nama peran.");
  if (name.length > roleLimits.name) throw new ConvexError(`Nama peran paling panjang ${roleLimits.name} karakter.`);
  if (nameKey(name) === "pemilik") throw new ConvexError("“Pemilik” sudah dipakai untuk pemilik dari konfigurasi server. Pilih nama lain.");
  if (description.length > roleLimits.description) throw new ConvexError(`Deskripsi peran paling panjang ${roleLimits.description} karakter.`);
  if (args.tagDivision !== null && !divisions.some((division) => division === args.tagDivision)) throw new ConvexError("Pilih divisi yang tersedia untuk peran otomatis.");
  return { name, description, permissions: normalizePermissions(args.permissions), tagDivision: args.tagDivision ?? undefined };
}

/** Refuses a name another role already has; returns every role, which callers count. */
async function requireFreeName(ctx: MutationCtx, name: string, except?: Id<"roles">) {
  const roles = await ctx.db.query("roles").collect();
  if (roles.some((role) => role._id !== except && nameKey(role.name) === nameKey(name))) throw new ConvexError(`Sudah ada peran bernama “${name}”.`);
  return roles;
}

/**
 * Refuses a change that would end the caller's own `roles.manage`: `next` is the role as the change leaves it (null once
 * deleted), and `unassigned` says the change takes it from the caller. Owners hold every key whatever their roles.
 */
async function requireKeepsManaging(ctx: MutationCtx, actor: Actor, roleId: Id<"roles">, next: Doc<"roles"> | null, unassigned = false) {
  if (actor.role === "owner") return;
  const others = (await rolesOf(ctx, actor.user._id, actor.profile)).filter((role) => role._id !== roleId);
  const assigned = !unassigned && (await ctx.db.query("roleAssignments").withIndex("by_owner", (q) => q.eq("ownerId", actor.user._id).eq("roleId", roleId)).first()) !== null;
  const holds = next !== null && (assigned || (next.tagDivision !== undefined && next.tagDivision === tagDivisionOf(actor.profile)));
  if (!combinePermissions(actor, holds ? [...others, next] : others).has("roles.manage")) {
    throw new ConvexError({ code: "FORBIDDEN", message: "Kamu tidak bisa mencabut izin “Kelola peran” dari dirimu sendiri. Minta pemilik atau pengelola peran lain melakukannya." });
  }
}

export const create = mutation({
  args: roleFields,
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "roles.manage");
    const role = cleanRole(args);
    requireHolds(actor, role.permissions);
    const roles = await requireFreeName(ctx, role.name);
    if (roles.length >= roleLimits.roles) throw new ConvexError(`Paling banyak ${roleLimits.roles} peran. Hapus peran yang tidak dipakai lagi dulu.`);
    const id = await ctx.db.insert("roles", { ...role, updatedAt: Date.now(), updatedBy: actor.user._id });
    await logAccess(ctx, { actorId: actor.user._id, targetId: "", change: "roleCreated", from: "", to: role.name, roleId: id });
    return id;
  },
});

/**
 * Saves a role. Each key added or removed must be the caller's; a new, changed or cleared tag rule gives or takes the
 * role from a whole tag, so it needs every key the role had and will have. A role is given by tag or by hand, not both.
 */
export const update = mutation({
  args: { id: v.id("roles"), ...roleFields },
  handler: async (ctx, { id, ...args }) => {
    const actor = await requirePermission(ctx, "roles.manage");
    const role = await ctx.db.get(id);
    if (!role) throw notFound();
    const next = cleanRole(args);
    const added = next.permissions.filter((key) => !role.permissions.includes(key));
    const removed = role.permissions.filter(isPermission).filter((key) => !(next.permissions as string[]).includes(key));
    const retagged = (role.tagDivision ?? null) !== (next.tagDivision ?? null);
    requireHolds(actor, retagged ? [...role.permissions, ...next.permissions] : [...added, ...removed]);
    if (retagged && next.tagDivision && await ctx.db.query("roleAssignments").withIndex("by_role", (q) => q.eq("roleId", id)).first()) {
      throw new ConvexError("Peran ini sudah diberikan langsung ke anggota. Cabut dulu dari mereka, atau buat peran baru untuk tag.");
    }
    await requireFreeName(ctx, next.name, id);
    await requireKeepsManaging(ctx, actor, id, { ...role, ...next });
    const detail = [
      ...added.map((key) => `+${key}`), ...removed.map((key) => `-${key}`),
      ...(next.description !== role.description ? ["description"] : []), ...(retagged ? [`tag:${next.tagDivision ?? ""}`] : []),
    ].join(",");
    await ctx.db.patch(id, { ...next, updatedAt: Date.now(), updatedBy: actor.user._id });
    await logAccess(ctx, { actorId: actor.user._id, targetId: "", change: "roleUpdated", from: role.name, to: next.name, roleId: id, detail });
  },
});

/** Deletes a custom role; its members lose it. Taking it from them needs every key it carries. */
export const remove = mutation({
  args: { id: v.id("roles") },
  handler: async (ctx, { id }) => {
    const actor = await requirePermission(ctx, "roles.manage");
    const role = await ctx.db.get(id);
    if (!role) throw notFound();
    if (role.system) throw new ConvexError("Peran bawaan tidak bisa dihapus. Ubah izinnya jika perlu.");
    requireHolds(actor, role.permissions);
    await requireKeepsManaging(ctx, actor, id, null);
    const rows = await ctx.db.query("roleAssignments").withIndex("by_role", (q) => q.eq("roleId", id)).collect();
    for (const row of rows) await ctx.db.delete(row._id);
    await ctx.db.delete(id);
    await logAccess(ctx, { actorId: actor.user._id, targetId: "", change: "roleDeleted", from: role.name, to: String(rows.length), roleId: id });
  },
});

/**
 * Until #702 removes the old grants, the field each system grant role reproduces. Giving or taking one writes it too, as
 * the old setters write the role, so the member list, its filters and the parity preview stay right.
 */
const grantFields: Record<string, (held: boolean) => Partial<Doc<"memberProfiles">>> = {
  admin: (held) => ({ role: held ? "admin" : undefined }),
  appreciationReviewer: (held) => ({ appreciationReviewer: held ? true : undefined }),
  techSupportHandler: (held) => ({ techSupportHandler: held ? true : undefined }),
  leagueDocumentReviewer: (held) => ({ leagueDocumentReviewer: held ? true : undefined }),
  gogoModerator: (held) => ({ gogoModerator: held ? true : undefined }),
};

async function mirrorOldGrant(ctx: MutationCtx, profile: Doc<"memberProfiles"> | null, role: Doc<"roles">, held: boolean, actorId: string) {
  const field = role.system ? grantFields[role.system] : undefined;
  if (field && profile) await patchProfile(ctx, profile._id, { ...field(held), accessUpdatedBy: actorId });
}

/** Gives a role to an active, onboarded member who is not an owner. Tag roles come with the tag, never by hand. */
export const assign = mutation({
  args: { roleId: v.id("roles"), ownerId: v.string() },
  handler: async (ctx, { roleId, ownerId }) => {
    const actor = await requirePermission(ctx, "roles.manage");
    const role = await ctx.db.get(roleId);
    if (!role) throw notFound();
    if (role.tagDivision) throw new ConvexError(`Peran ini otomatis untuk Core Team dan BoD ${role.tagDivision} yang tagnya terkonfirmasi, jadi tidak diberikan langsung.`);
    requireHolds(actor, role.permissions);
    const [profile, user] = await Promise.all([
      ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique(), authComponent.getAnyUserById(ctx, ownerId),
    ]);
    if (!profile?.completedAt || !user) throw new ConvexError({ code: "NOT_FOUND", message: "Member tidak ditemukan." });
    if (roleOf(user.email, user.emailVerified, profile) === "owner") throw new ConvexError("Pemilik sudah memegang semua izin lewat konfigurasi server.");
    if (profile.deactivatedAt) throw new ConvexError("Aktifkan kembali akun ini sebelum memberinya peran.");
    if (await ctx.db.query("roleAssignments").withIndex("by_owner", (q) => q.eq("ownerId", ownerId).eq("roleId", roleId)).first()) return;
    await ctx.db.insert("roleAssignments", { ownerId, roleId, assignedBy: actor.user._id, assignedAt: Date.now() });
    await mirrorOldGrant(ctx, profile, role, true, actor.user._id);
    await logAccess(ctx, { actorId: actor.user._id, targetId: ownerId, change: "roleAssigned", from: "", to: role.name, roleId });
  },
});

/** Takes a role from a member, active or not. Taking it needs every key it carries, and nobody ends their own `roles.manage`. */
export const unassign = mutation({
  args: { roleId: v.id("roles"), ownerId: v.string() },
  handler: async (ctx, { roleId, ownerId }) => {
    const actor = await requirePermission(ctx, "roles.manage");
    const role = await ctx.db.get(roleId);
    if (!role) throw notFound();
    const rows = await ctx.db.query("roleAssignments").withIndex("by_owner", (q) => q.eq("ownerId", ownerId).eq("roleId", roleId)).collect();
    if (!rows.length) return;
    requireHolds(actor, role.permissions);
    if (ownerId === actor.user._id) await requireKeepsManaging(ctx, actor, roleId, role, true);
    for (const row of rows) await ctx.db.delete(row._id);
    const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique();
    await mirrorOldGrant(ctx, profile, role, false, actor.user._id);
    await logAccess(ctx, { actorId: actor.user._id, targetId: ownerId, change: "roleRemoved", from: role.name, to: "", roleId });
  },
});
