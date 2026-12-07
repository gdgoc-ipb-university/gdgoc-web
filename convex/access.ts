import { ConvexError } from "convex/values";
import { internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { components } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { authComponent, isOwner } from "./auth";
import { patchProfile } from "./memberCounts";
import { leagueSeason } from "../src/lib/league-team";
import { isPermission, permissionCatalog, permissions as everyPermission, protectedPermissions, systemRoles, type Permission } from "../src/lib/permissions";

export type DashboardRole = "owner" | "member";

/** Owners are the configured allowlist and hold every key; everyone else is a member whose roles give their keys (ADR 0023). */
export function roleOf(email: string, verified: boolean): DashboardRole {
  return isOwner(email, verified) ? "owner" : "member";
}

export function isActive(role: DashboardRole, profile: Doc<"memberProfiles"> | null) {
  return role === "owner" || !profile?.deactivatedAt;
}

export async function dashboardAccess(ctx: QueryCtx | MutationCtx) {
  const user = await authComponent.safeGetAuthUser(ctx);
  if (!user?.emailVerified) return null;
  const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", user._id)).unique();
  const role = roleOf(user.email, user.emailVerified);
  return { user, profile, role, active: isActive(role, profile) };
}

export const unauthenticated = () => new ConvexError({ code: "UNAUTHENTICATED", message: "Masuk kembali dengan akun Google untuk melanjutkan." });
const deactivated = () => new ConvexError({ code: "DEACTIVATED", message: "Akun ini sedang dinonaktifkan. Hubungi admin GDGoC IPB." });

export async function requireMember(ctx: QueryCtx | MutationCtx) {
  const access = await dashboardAccess(ctx);
  if (!access) throw unauthenticated();
  if (!access.profile?.completedAt) throw new ConvexError({ code: "ONBOARDING", message: "Selesaikan perkenalan terlebih dahulu." });
  if (!access.active) throw deactivated();
  return { ...access, profile: access.profile };
}

/**
 * The caller's Tech League standing (#458): `dashboardAccess` (a member profile is not needed) plus their participant
 * profile this season, or null when signed out or the email is not verified.
 */
export async function participantAccess(ctx: QueryCtx | MutationCtx) {
  const access = await dashboardAccess(ctx);
  if (!access) return null;
  const participant = await ctx.db.query("leagueParticipants").withIndex("by_owner", (q) => q.eq("ownerId", access.user._id).eq("season", leagueSeason)).unique();
  return { ...access, participant };
}

/** Signed in and not a member account that staff deactivated: what saving a participant profile needs. */
export async function requireLeagueAccount(ctx: QueryCtx | MutationCtx) {
  const access = await participantAccess(ctx);
  if (!access) throw unauthenticated();
  if (!access.active) throw deactivated();
  return access;
}

/**
 * Every Tech League function's check in place of `requireMember` (#458, PRD 8.2, D19): signed in with a verified email,
 * not a member account that staff deactivated, and a participant profile this season. Members and non-members alike;
 * staff functions check a permission (`requirePermission`).
 */
export async function requireParticipant(ctx: QueryCtx | MutationCtx) {
  const access = await requireLeagueAccount(ctx);
  if (!access.participant) throw new ConvexError({ code: "PROFILE", message: "Lengkapi profil peserta Tech League terlebih dahulu." });
  return { ...access, participant: access.participant };
}

/** Who can ask for a Tech Support mentor: any active, onboarded member, with no community tag required (#92). Narrow it here. */
export async function requireTechSupportRequester(ctx: QueryCtx | MutationCtx) {
  return requireMember(ctx);
}

/**
 * Account IDs of the owners, from the APPRECIATION_ADMIN_EMAILS allowlist (one or two addresses), so a check over many
 * profiles does not look up every member's sign-in account.
 */
export async function ownerIds(ctx: QueryCtx) {
  // Better Auth stores emails lowercased.
  const emails = (process.env.APPRECIATION_ADMIN_EMAILS ?? "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean);
  const users = await Promise.all(emails.map((email) => ctx.runQuery(components.betterAuth.adapter.findOne, { model: "user", where: [{ field: "email", operator: "eq", value: email }] })));
  return new Set(users.filter((user) => user && isOwner(String(user.email), Boolean(user.emailVerified))).map((user) => String(user!._id)));
}

// ── Permissions from roles (#696, ADR 0023) ────────────────────────────────────────────────────────────────────────────

type Holder = { role: DashboardRole; active: boolean; profile: Doc<"memberProfiles"> | null };

/** The division whose tag roles an account holds: that of a Core Team or BoD tag staff set or confirmed, else none. */
export function tagDivisionOf(profile: Doc<"memberProfiles"> | null) {
  const tagged = profile?.tagConfirmedAt && (profile.memberType === "core" || profile.memberType === "bod");
  return tagged && profile.division ? profile.division : null;
}

/**
 * What an account's roles add up to. Owners hold every key; an account that is deactivated or not onboarded holds none,
 * whatever roles it keeps. Keys a role still stores after leaving the catalog count for nothing.
 */
export function combinePermissions(holder: Holder, roles: readonly (Doc<"roles"> | null)[]): Set<Permission> {
  if (holder.role === "owner") return new Set(everyPermission);
  if (!holder.active || !holder.profile?.completedAt) return new Set();
  return new Set(roles.flatMap((role) => role?.permissions ?? []).filter(isPermission));
}

/**
 * The roles an account holds: its assignments, and the tag roles of its confirmed division. By index only: the member's
 * few assignments, a `get` per role, and that division's tag roles only when the tag is a confirmed Core Team or BoD.
 */
export async function rolesOf(ctx: QueryCtx | MutationCtx, ownerId: string, profile: Doc<"memberProfiles"> | null) {
  const division = tagDivisionOf(profile);
  const [assignments, tagged] = await Promise.all([
    ctx.db.query("roleAssignments").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect(),
    division ? ctx.db.query("roles").withIndex("by_tag_division", (q) => q.eq("tagDivision", division)).collect() : [],
  ]);
  const assigned = await Promise.all(assignments.map((assignment) => ctx.db.get(assignment.roleId)));
  return [...new Map([...assigned, ...tagged].filter((role) => role !== null).map((role) => [role._id, role])).values()];
}

/**
 * The roles of many accounts, for a list (#702): the roles table (at most 50 rows) read once, then one index read of each
 * account's assignments. Tag roles come from the table already read, where `rolesOf` would read them again per row.
 */
export async function roleBook(ctx: QueryCtx | MutationCtx) {
  const roles = await ctx.db.query("roles").collect();
  const byId = new Map(roles.map((role) => [role._id as string, role]));
  return async (ownerId: string, profile: Doc<"memberProfiles"> | null) => {
    const rows = await ctx.db.query("roleAssignments").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect();
    const division = tagDivisionOf(profile);
    const byHand = [...new Set(rows.map((row) => row.roleId as string))].map((id) => byId.get(id)).filter((role) => role !== undefined);
    return { byHand, byTag: division ? roles.filter((role) => role.tagDivision === division) : [] };
  };
}

/** An account's permissions. Owners, and accounts that hold nothing anyway, read no roles. */
export async function permissionsOf(ctx: QueryCtx | MutationCtx, access: Holder & { user: { _id: string } }) {
  if (access.role === "owner" || !access.active || !access.profile?.completedAt) return combinePermissions(access, []);
  return combinePermissions(access, await rolesOf(ctx, access.user._id, access.profile));
}

export const forbidden = (permission: Permission) =>
  new ConvexError({ code: "FORBIDDEN", message: `Akses ini hanya untuk pemegang izin “${permissionCatalog[permission].label}”.`, permission });

/** An active, onboarded member with their permissions, for pages that show staff more (`can`) without needing a key. */
export async function requireMemberPermissions(ctx: QueryCtx | MutationCtx) {
  const access = await requireMember(ctx);
  return { ...access, permissions: await permissionsOf(ctx, access) };
}

/** Every staff function's check: an active, onboarded member holding `permission`, or an owner. Denied by default. */
export async function requirePermission(ctx: QueryCtx | MutationCtx, permission: Permission) {
  const access = await requireMemberPermissions(ctx);
  if (!access.permissions.has(permission)) throw forbidden(permission);
  return access;
}

export function can(access: { permissions: ReadonlySet<Permission> }, permission: Permission) {
  return access.permissions.has(permission);
}

/** Keys in words for a refusal: "Lihat anggota" or "Lihat anggota, Kelola anggota". */
const labelsOf = (keys: readonly Permission[]) => keys.map((key) => `“${permissionCatalog[key].label}”`).join(", ");

/**
 * Refuses giving or taking access the actor does not hold (ADR 0023): every key in `keys` must be the actor's own. Owners
 * hold every key. Unknown keys are ignored, as they grant nothing.
 */
export function requireHolds(actor: { permissions: ReadonlySet<Permission> }, keys: Iterable<string>) {
  const missing = [...new Set(keys)].filter(isPermission).filter((key) => !actor.permissions.has(key));
  if (missing.length) throw new ConvexError({ code: "FORBIDDEN", message: `Kamu tidak bisa memberi atau mencabut izin yang tidak kamu pegang: ${labelsOf(missing)}.` });
}

/** The tag roles of a division, for checks that a tag change brings or ends. */
export async function tagRolesOf(ctx: QueryCtx | MutationCtx, division: string | null) {
  return division ? await ctx.db.query("roles").withIndex("by_tag_division", (q) => q.eq("tagDivision", division)).collect() : [];
}

/**
 * Whose roles carry any of `keys`, active or not, by assignment or by tag, as a test for many accounts at once. Reads the
 * roles table (at most 50 rows) and the holders of the few roles carrying such a key, so a list costs no read per row.
 */
export async function holdersOf(ctx: QueryCtx | MutationCtx, keys: readonly Permission[]) {
  const roles = (await ctx.db.query("roles").collect()).filter((role) => role.permissions.some((key) => (keys as readonly string[]).includes(key)));
  const holders = await Promise.all(roles.map((role) => ctx.db.query("roleAssignments").withIndex("by_role", (q) => q.eq("roleId", role._id)).collect()));
  const owners = new Set(holders.flat().map((row) => row.ownerId));
  const divisions = new Set(roles.flatMap((role) => (role.tagDivision ? [role.tagDivision] : [])));
  return (ownerId: string, profile: Doc<"memberProfiles"> | null) => owners.has(ownerId) || divisions.has(tagDivisionOf(profile) ?? "");
}

/**
 * Who changes other people's access: accounts whose roles carry a key in `protectedPermissions`. Only owners deactivate,
 * correct, block, clear or delete them, as only owners managed admins before roles.
 */
export async function protectedAccounts(ctx: QueryCtx | MutationCtx) {
  return holdersOf(ctx, protectedPermissions);
}

export const protectedRefusal = "Hanya pemilik yang bisa mengelola akun yang mengatur akses anggota lain.";

/** Refuses an actor who is not an owner managing an account that changes other people's access. */
export async function requireNotProtected(ctx: QueryCtx | MutationCtx, actor: { role: DashboardRole }, ownerId: string, profile: Doc<"memberProfiles"> | null) {
  if (actor.role !== "owner" && (await protectedAccounts(ctx))(ownerId, profile)) throw new ConvexError({ code: "FORBIDDEN", message: protectedRefusal });
}

/** Whether a member's roles, active or not, carry `permission`; for refusing a per-object grant they already hold by role. */
export async function holdsByRole(ctx: QueryCtx | MutationCtx, ownerId: string, profile: Doc<"memberProfiles"> | null, permission: Permission) {
  return (await rolesOf(ctx, ownerId, profile)).some((role) => role.permissions.includes(permission));
}

// ── System roles and the old grants (#698, #702) ───────────────────────────────────────────────────────────────────

/**
 * Creates the system roles that are missing: Admin, Peninjau Apresiasi, Pengelola Tech Support, Peninjau Dokumen Tech
 * League, Moderator Discord, and the Media & Creative and Technical tag roles. A role edited since keeps its edits, and
 * none is ever deleted. Safe to run again.
 * `npx convex run access:seedRoles`
 */
export const seedRoles = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now(), created: string[] = [];
    for (const role of systemRoles) {
      if (await ctx.db.query("roles").withIndex("by_system", (q) => q.eq("system", role.system)).unique()) continue;
      const { system, name, description, permissions } = role;
      await ctx.db.insert("roles", {
        name, description, permissions: [...permissions], ...("tagDivision" in role ? { tagDivision: role.tagDivision } : {}), system, updatedAt: now, updatedBy: "",
      });
      created.push(system);
    }
    return { created };
  },
});

/** Where a profile kept the old grants before roles (#702). Nothing reads them; `unsetOldGrants` clears them. */
const oldGrantFields = ["role", "appreciationReviewer", "techSupportHandler", "leagueDocumentReviewer", "gogoModerator"] as const;

/**
 * Clears the old grant fields from every profile that still has one (#702), so the schema can drop them. Changes no
 * one's access: roles have given it since #699. Returns how many profiles it read and cleared; once it clears none, the
 * schema change can deploy. Safe to run again.
 * `npx convex run access:unsetOldGrants`
 */
export const unsetOldGrants = internalMutation({
  args: {},
  handler: async (ctx) => {
    const profiles = await ctx.db.query("memberProfiles").collect();
    const holding = profiles.filter((profile) => oldGrantFields.some((field) => profile[field] !== undefined));
    for (const profile of holding) await patchProfile(ctx, profile._id, Object.fromEntries(oldGrantFields.map((field) => [field, undefined])));
    return { checked: profiles.length, cleared: holding.length };
  },
});
