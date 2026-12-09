import { ConvexError } from "convex/values";
import { internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { components } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { authComponent, isOwner } from "./auth";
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

/** The signed-in account itself, never the one a "Lihat sebagai" view shows: what starting and ending a view check. */
export async function realAccess(ctx: QueryCtx | MutationCtx) {
  const user = await authComponent.safeGetAuthUser(ctx);
  if (!user?.emailVerified) return null;
  const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", user._id)).unique();
  const role = roleOf(user.email, user.emailVerified);
  return { user, profile, role, active: isActive(role, profile) };
}

/**
 * The account the caller's requests act as, and every access helper builds on (`requireMember`, `requirePermission`,
 * `participantAccess`, `requireLeagueAccount`, `requireParticipant`): the signed-in one, or, while its session views as
 * someone (ADR 0024), the account or role the view shows, with the real actor in `viewAs`. Viewing as a role keeps the
 * actor's own account and profile, as a member holding only that role. Null when signed out or the email is unverified.
 * `opening` is for the `access` mutations of the downloads in `fileOpens` alone (#810): they may run during a view.
 */
export async function dashboardAccess(ctx: QueryCtx | MutationCtx, { opening = false }: { opening?: boolean } = {}) {
  const real = await authComponent.safeGetAuthUser(ctx);
  if (!real) return null;
  const { user, viewAs } = await shownAccount(ctx, real, opening);
  if (!user.emailVerified) return null;
  const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", user._id)).unique();
  const role = viewAs ? "member" : roleOf(user.email, user.emailVerified);
  return { user, profile, role, active: isActive(role, profile), viewAs };
}

/** The account a request acts as, verified or not, for the few functions that read it before `dashboardAccess`. */
export async function sessionUser(ctx: QueryCtx | MutationCtx) {
  const real = await authComponent.safeGetAuthUser(ctx);
  return real ? (await shownAccount(ctx, real)).user : null;
}

// ── Lihat sebagai (#801, ADR 0024) ─────────────────────────────────────────────────────────────────────────────────────

/** The Better Auth session behind the caller's Convex token. One login covers both hosts, so it is the same on each. */
export async function sessionIdOf(ctx: { auth: QueryCtx["auth"] }) {
  const identity = await ctx.auth.getUserIdentity();
  return typeof identity?.sessionId === "string" ? identity.sessionId : null;
}

export const readOnlyMessage = "Hanya baca: kamu sedang melihat situs sebagai orang lain. Tekan “Selesai” di atas untuk kembali ke akunmu.";
export const readOnly = () => new ConvexError({ code: "VIEW_AS_READ_ONLY", message: readOnlyMessage });

/** A mutation's database can write; a query's can only read. */
const writes = (ctx: QueryCtx | MutationCtx): ctx is MutationCtx => "insert" in ctx.db;

/** The view the caller's session is running, if any: one indexed read. A row past its end counts as ended. */
export async function viewOf(ctx: QueryCtx | MutationCtx) {
  const sessionId = await sessionIdOf(ctx);
  if (!sessionId) return null;
  const view = await ctx.db.query("viewAs").withIndex("by_session", (q) => q.eq("sessionId", sessionId)).unique();
  return view && view.expiresAt > Date.now() ? view : null;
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

/** The roles behind an account's keys: a role view's one role, or the account's own (none for owners or inactive accounts). */
export async function heldRoles(ctx: QueryCtx | MutationCtx, access: Holder & { user: { _id: string }; viewAs?: ViewAs | null }) {
  if (access.role === "owner" || !access.active || !access.profile?.completedAt) return [];
  return access.viewAs?.mode === "role" ? access.viewAs.roles : rolesOf(ctx, access.user._id, access.profile);
}

/** An account's permissions. Owners, and accounts that hold nothing anyway, read no roles; a role view holds that role's. */
export async function permissionsOf(ctx: QueryCtx | MutationCtx, access: Holder & { user: { _id: string }; viewAs?: ViewAs | null }) {
  if (access.viewAs?.mode === "role") return combinePermissions(access, access.viewAs.roles);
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

type AuthUser = NonNullable<Awaited<ReturnType<typeof authComponent.safeGetAuthUser>>>;
/**
 * A running view as the access helpers carry it: who really asks, and for a role, the role it holds (none for "Member
 * tanpa peran"); with the row's id, the member (empty for a role) and its `detail`, for the log of a file opened during it.
 */
export type ViewAs = { actorId: string; mode: "user" | "role"; roles: Doc<"roles">[]; id: Doc<"viewAs">["_id"]; targetId: string; detail: string };

/**
 * Applies the session's view, if any, to the signed-in account `real` (ADR 0024). Inside a mutation a running view
 * refuses: this covers internal mutations an action calls with the caller's identity, beside the builders in
 * `functions.ts`, except for `opening` a file (#810). Checked on every call: an actor who lost `impersonate.view`, a member who became an owner or gained a
 * key the actor lacks, or a role or account that is gone, shows the actor's own account again. Owners hold every key,
 * so their check reads nothing more.
 */
export async function shownAccount(ctx: QueryCtx | MutationCtx, real: AuthUser, opening = false): Promise<{ user: AuthUser; viewAs: ViewAs | null }> {
  const view = await viewOf(ctx);
  if (!view) return { user: real, viewAs: null };
  if (writes(ctx) && !opening) throw readOnly();
  const shown = await viewed(ctx, real, view);
  // A file opens during a view only as the account or role it shows (#810); a view that shows the actor's own again opens nothing.
  if (opening && !shown.viewAs) throw readOnly();
  return shown;
}

/** What a running view shows the signed-in account `real`: the member, the role, or `real` itself when it no longer may. */
async function viewed(ctx: QueryCtx | MutationCtx, real: AuthUser, view: Doc<"viewAs">): Promise<{ user: AuthUser; viewAs: ViewAs | null }> {
  const own = { user: real, viewAs: null };
  if (view.actorId !== real._id) return own;
  const realRole = roleOf(real.email, real.emailVerified);
  const actorKeys = realRole === "owner" ? null : await (async () => {
    const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", real._id)).unique();
    return permissionsOf(ctx, { user: real, profile, role: realRole, active: isActive(realRole, profile) });
  })();
  if (actorKeys && !actorKeys.has("impersonate.view")) return own;
  const within = (keys: Iterable<string>) => !actorKeys || [...keys].filter(isPermission).every((key) => actorKeys.has(key));
  if (view.mode === "role") {
    const role = view.roleId ? await ctx.db.get(view.roleId) : null;
    if ((view.roleId && !role) || !within(role?.permissions ?? [])) return own;
    return { user: real, viewAs: { actorId: real._id, mode: "role", roles: role ? [role] : [], id: view._id, targetId: "", detail: view.detail } };
  }
  const target = view.targetId && view.targetId !== real._id ? await authComponent.getAnyUserById(ctx, view.targetId) : null;
  if (!target || isOwner(target.email, target.emailVerified)) return own;
  if (actorKeys) {
    const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", target._id)).unique();
    if (!within(await permissionsOf(ctx, { user: target, profile, role: "member", active: isActive("member", profile) }))) return own;
  }
  return { user: target, viewAs: { actorId: real._id, mode: "user", roles: [], id: view._id, targetId: target._id, detail: view.detail } };
}

/**
 * Who opened a file, for the owners' log (#810): the signed-in account, or during a view the real staff account, never
 * the one the view shows, with the view it happened in.
 */
export function openedBy(caller: { user: { _id: string }; viewAs: ViewAs | null }) {
  const view = caller.viewAs;
  return view ? { actorId: view.actorId, viewAs: { id: view.id, targetId: view.targetId, detail: view.detail } } : { actorId: caller.user._id };
}

/** Keys in words for a refusal: "Lihat anggota" or "Lihat anggota, Kelola anggota". */
export const labelsOf = (keys: readonly Permission[]) => keys.map((key) => `“${permissionCatalog[key].label}”`).join(", ");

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

// ── System roles (#698) ────────────────────────────────────────────────────────────────────────────────────────────────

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
