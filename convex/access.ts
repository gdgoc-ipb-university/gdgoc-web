import { ConvexError, v } from "convex/values";
import { internalAction, internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { authComponent, confirmedInDivision, isOwner, isReviewer } from "./auth";
import { leagueSeason } from "../src/lib/league-team";
import {
  adminPermissions, isPermission, permissionCatalog, permissions as everyPermission, protectedPermissions, systemRoles, type Permission,
  type SystemRole,
} from "../src/lib/permissions";

export type DashboardRole = "owner" | "admin" | "member";

/** Owners are the configured allowlist; admins are promoted in the dashboard. Apresiasi review is a separate permission (auth.isReviewer). */
export function roleOf(email: string, verified: boolean, profile: Doc<"memberProfiles"> | null): DashboardRole {
  if (isOwner(email, verified)) return "owner";
  return profile?.role === "admin" ? "admin" : "member";
}

export function isActive(role: DashboardRole, profile: Doc<"memberProfiles"> | null) {
  return role === "owner" || !profile?.deactivatedAt;
}

export async function dashboardAccess(ctx: QueryCtx | MutationCtx) {
  const user = await authComponent.safeGetAuthUser(ctx);
  if (!user?.emailVerified) return null;
  const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", user._id)).unique();
  const role = roleOf(user.email, user.emailVerified, profile);
  return { user, profile, role, active: isActive(role, profile) };
}

const unauthenticated = () => new ConvexError({ code: "UNAUTHENTICATED", message: "Masuk kembali dengan akun Google untuk melanjutkan." });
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
 * staff functions keep `requireStaff`.
 */
export async function requireParticipant(ctx: QueryCtx | MutationCtx) {
  const access = await requireLeagueAccount(ctx);
  if (!access.participant) throw new ConvexError({ code: "PROFILE", message: "Lengkapi profil peserta Tech League terlebih dahulu." });
  return { ...access, participant: access.participant };
}

export async function requireStaff(ctx: QueryCtx | MutationCtx) {
  const access = await requireMember(ctx);
  if (access.role === "member") throw new ConvexError({ code: "FORBIDDEN", message: "Akses ini hanya untuk admin GDGoC IPB." });
  return access;
}

/** The division that supplies Tech Support's mentors; its Core Team and BoD handle the queue by tag, as Media & Creative review Apresiasi. */
export const TECH_SUPPORT_DIVISION = "Technical";

/** A Technical Core Team or BoD tag that staff set or confirmed. Self-declared tags never count. */
export function handlesTechSupportByTag(profile: Doc<"memberProfiles"> | null) {
  return confirmedInDivision(profile, TECH_SUPPORT_DIVISION);
}

/**
 * The Tech Support queue (#92): owners, and active accounts that are admins, hold a confirmed Technical Core Team or BoD
 * tag, or were granted `techSupportHandler` by an owner (anyone else, such as Community & External staff). Leaving
 * Technical or being deactivated ends it. The one check the queue, the viewer and the sidebar use.
 */
export function handlesTechSupport(role: DashboardRole, profile: Doc<"memberProfiles"> | null) {
  if (role === "owner") return true;
  if (!profile || profile.deactivatedAt) return false;
  return role === "admin" || Boolean(profile.techSupportHandler) || handlesTechSupportByTag(profile);
}

export async function requireTechSupportHandler(ctx: QueryCtx | MutationCtx) {
  const access = await requireMember(ctx);
  if (!handlesTechSupport(access.role, access.profile)) throw new ConvexError({ code: "FORBIDDEN", message: "Akses ini hanya untuk pengelola Tech Support." });
  return access;
}

/**
 * Review of Tech League registration documents (#520): owners, and active accounts that are admins or were granted
 * `leagueDocumentReviewer` by an owner. The one check the queue, the viewer and the sidebar use.
 */
export function handlesLeagueDocuments(role: DashboardRole, profile: Doc<"memberProfiles"> | null) {
  if (role === "owner") return true;
  if (!profile || profile.deactivatedAt) return false;
  return role === "admin" || Boolean(profile.leagueDocumentReviewer);
}

export async function requireLeagueDocumentReviewer(ctx: QueryCtx | MutationCtx) {
  const access = await requireMember(ctx);
  if (!handlesLeagueDocuments(access.role, access.profile)) throw new ConvexError({ code: "FORBIDDEN", message: "Akses ini hanya untuk pemeriksa dokumen Tech League." });
  return access;
}

/**
 * The Gogo page (#405, #673): owners, and active accounts that are admins or were granted `gogoModerator` (Moderator
 * Discord) by an owner. The grant opens this page and nothing else; every other staff check stays `requireStaff`.
 */
export function managesGogo(role: DashboardRole, profile: Doc<"memberProfiles"> | null) {
  if (role === "owner") return true;
  if (!profile || profile.deactivatedAt) return false;
  return role === "admin" || Boolean(profile.gogoModerator);
}

/** Gogo's trusted teachers: owners and active moderators. Admins see the list without the grant. */
export function managesGogoTeachers(role: DashboardRole, profile: Doc<"memberProfiles"> | null) {
  if (role === "owner") return true;
  return Boolean(profile?.gogoModerator) && !profile?.deactivatedAt;
}

export async function requireGogoManager(ctx: QueryCtx | MutationCtx) {
  const access = await requireMember(ctx);
  if (!managesGogo(access.role, access.profile)) throw new ConvexError({ code: "FORBIDDEN", message: "Akses ini hanya untuk pengurus dan moderator Discord." });
  return access;
}

export async function requireGogoTeacherManager(ctx: QueryCtx | MutationCtx) {
  const access = await requireGogoManager(ctx);
  if (!managesGogoTeachers(access.role, access.profile)) throw new ConvexError({ code: "FORBIDDEN", message: "Hanya pemilik dan moderator Discord yang bisa mengubah pengajar Gogo." });
  return access;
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

/** An account's permissions. Owners, and accounts that hold nothing anyway, read no roles. */
export async function permissionsOf(ctx: QueryCtx | MutationCtx, access: Holder & { user: { _id: string } }) {
  if (access.role === "owner" || !access.active || !access.profile?.completedAt) return combinePermissions(access, []);
  return combinePermissions(access, await rolesOf(ctx, access.user._id, access.profile));
}

const forbidden = (permission: Permission) =>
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

// ── Moving from the old grants (#698); this section goes in #702 ───────────────────────────────────────────────────────

/** Each old grant and the system role that reproduces it. */
const grantRoles = {
  admin: (profile) => profile.role === "admin",
  appreciationReviewer: (profile) => Boolean(profile.appreciationReviewer),
  techSupportHandler: (profile) => Boolean(profile.techSupportHandler),
  leagueDocumentReviewer: (profile) => Boolean(profile.leagueDocumentReviewer),
  gogoModerator: (profile) => Boolean(profile.gogoModerator),
} satisfies Partial<Record<SystemRole, (profile: Doc<"memberProfiles">) => boolean>>;

/**
 * Access as the rules before roles gave it, from the same helpers the checks use today: the oracle `previewRoles` and
 * the parity tests compare `permissionsOf` against.
 */
export function legacyPermissions(role: DashboardRole, profile: Doc<"memberProfiles"> | null): Set<Permission> {
  if (role === "owner") return new Set(everyPermission);
  if (!profile?.completedAt || !isActive(role, profile)) return new Set();
  const held: Permission[] = role === "admin" ? [...adminPermissions] : [];
  // isReviewer with an email that is no owner's: the rule for every verified account that is not an owner.
  if (isReviewer("", true, profile)) held.push("appreciations.review");
  if (handlesTechSupport(role, profile)) held.push("techSupport.handle");
  if (handlesLeagueDocuments(role, profile)) held.push("league.documents.review");
  if (managesGogo(role, profile)) held.push("gogo.manage");
  if (managesGogoTeachers(role, profile)) held.push("gogo.teachers.manage");
  return new Set(held);
}

/** The keys the system role of an old grant carries now, or as seeded when it isn't yet: what giving the grant gives. */
export async function grantPermissions(ctx: QueryCtx | MutationCtx, system: keyof typeof grantRoles) {
  const role = await ctx.db.query("roles").withIndex("by_system", (q) => q.eq("system", system)).unique();
  return role?.permissions ?? [...systemRoles.find((row) => row.system === system)!.permissions];
}

/**
 * Keeps the system role's assignment in step with the old grant it reproduces, once `seedRoles` created that role. The
 * old setters call it, so the preview stays clean between seeding and switching the checks.
 */
export async function mirrorGrant(ctx: MutationCtx, ownerId: string, system: keyof typeof grantRoles, held: boolean, actorId: string) {
  const role = await ctx.db.query("roles").withIndex("by_system", (q) => q.eq("system", system)).unique();
  if (!role) return;
  const rows = await ctx.db.query("roleAssignments").withIndex("by_owner", (q) => q.eq("ownerId", ownerId).eq("roleId", role._id)).collect();
  if (held && !rows.length) await ctx.db.insert("roleAssignments", { ownerId, roleId: role._id, assignedBy: actorId, assignedAt: Date.now() });
  if (!held) for (const row of rows) await ctx.db.delete(row._id);
}

/**
 * Creates the system roles that are missing, and makes the assignments of the grant roles match the old grants exactly:
 * every profile with the grant holds the role once, and nobody else. Safe to run again. Changes no one's access, so it
 * writes no log lines; the grants it maps are in the log already.
 * `npx convex run access:seedRoles`
 */
export const seedRoles = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now(), created: string[] = [], ids = new Map<string, Id<"roles">>();
    for (const role of systemRoles) {
      const existing = await ctx.db.query("roles").withIndex("by_system", (q) => q.eq("system", role.system)).unique();
      if (existing) { ids.set(role.system, existing._id); continue; }
      const { system, name, description, permissions } = role;
      ids.set(system, await ctx.db.insert("roles", {
        name, description, permissions: [...permissions], ...("tagDivision" in role ? { tagDivision: role.tagDivision } : {}), system, updatedAt: now, updatedBy: "",
      }));
      created.push(system);
    }
    const profiles = await ctx.db.query("memberProfiles").collect();
    let added = 0, removed = 0;
    for (const [system, holds] of Object.entries(grantRoles)) {
      const roleId = ids.get(system)!;
      const wanted = new Set(profiles.filter(holds).map((profile) => profile.ownerId));
      for (const row of await ctx.db.query("roleAssignments").withIndex("by_role", (q) => q.eq("roleId", roleId)).collect()) {
        // Kept once for each holder; a second row for the same member, or a row for someone without the grant, goes.
        if (wanted.delete(row.ownerId)) continue;
        await ctx.db.delete(row._id); removed++;
      }
      for (const ownerId of wanted) { await ctx.db.insert("roleAssignments", { ownerId, roleId, assignedBy: "", assignedAt: now }); added++; }
    }
    return { created, added, removed };
  },
});

/** One page of the preview: each profile's permissions under the old rules and from roles, for `previewRoles`. */
export const previewPage = internalQuery({
  args: { cursor: v.union(v.string(), v.null()), numItems: v.number() },
  handler: async (ctx, { cursor, numItems }) => {
    const [owners, roles, assignments] = await Promise.all([
      ownerIds(ctx), ctx.db.query("roles").collect(), ctx.db.query("roleAssignments").collect(),
    ]);
    const byId = new Map(roles.map((role) => [role._id as string, role]));
    const held = new Map<string, Doc<"roles">[]>();
    for (const row of assignments) held.set(row.ownerId, [...held.get(row.ownerId) ?? [], ...[byId.get(row.roleId)].filter((role) => role !== undefined)]);
    const result = await ctx.db.query("memberProfiles").paginate({ cursor, numItems });
    return {
      isDone: result.isDone, continueCursor: result.continueCursor,
      seeded: systemRoles.filter((role) => roles.some((row) => row.system === role.system)).map((role) => role.system),
      accounts: result.page.map((profile) => {
        const role: DashboardRole = owners.has(profile.ownerId) ? "owner" : profile.role === "admin" ? "admin" : "member";
        const division = tagDivisionOf(profile);
        const tagged = division ? roles.filter((row) => row.tagDivision === division) : [];
        return {
          ownerId: profile.ownerId, owner: role === "owner",
          before: [...legacyPermissions(role, profile)],
          after: [...combinePermissions({ role, active: isActive(role, profile), profile }, [...held.get(profile.ownerId) ?? [], ...tagged])],
        };
      }),
    };
  },
});

/**
 * The read-only preview before the checks switch (#698): for every profile, owners included, today's permissions
 * against those its roles give. Reports how many accounts hold each key both ways and, per difference, the account ID
 * and the keys lost or gained, without names. It must report no differences.
 * `npx convex run access:previewRoles`
 */
export const previewRoles = internalAction({
  args: { pageSize: v.optional(v.number()) },
  handler: async (ctx, { pageSize }) => {
    const keys = Object.fromEntries(everyPermission.map((key) => [key, { before: 0, after: 0 }]));
    const differences: { ownerId: string; lost: string[]; gained: string[] }[] = [];
    let cursor: string | null = null, accounts = 0, owners = 0, seeded: string[] = [];
    for (;;) {
      const page: { isDone: boolean; continueCursor: string; seeded: string[]; accounts: { ownerId: string; owner: boolean; before: string[]; after: string[] }[] } =
        await ctx.runQuery(internal.access.previewPage, { cursor, numItems: pageSize ?? 500 });
      seeded = page.seeded;
      for (const account of page.accounts) {
        accounts++; if (account.owner) owners++;
        for (const key of account.before) keys[key].before++;
        for (const key of account.after) keys[key].after++;
        const lost = account.before.filter((key) => !account.after.includes(key)), gained = account.after.filter((key) => !account.before.includes(key));
        if (lost.length || gained.length) differences.push({ ownerId: account.ownerId, lost, gained });
      }
      if (page.isDone) break;
      cursor = page.continueCursor;
    }
    const missing = systemRoles.map((role) => role.system).filter((system) => !seeded.includes(system));
    return { accounts, owners, missingSystemRoles: missing, differences: differences.length, keys, accountsWithDifferences: differences };
  },
});
