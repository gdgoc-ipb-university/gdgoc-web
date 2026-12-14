import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { endViewMutation, mutation } from "./functions";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { authComponent } from "./auth";
import { isActive, labelsOf, permissionsOf, realAccess, requirePermission, roleOf, sessionIdOf, unauthenticated, viewOf } from "./access";
import { logAccess } from "./accessLog";
import { leagueSeason } from "../src/lib/league-team";
import { isPermission, type Permission } from "../src/lib/permissions";
import { cleanReason, defaultViewAsLength, reasonProblem, viewAsLengths } from "../src/lib/view-as";

// "Lihat sebagai" (#801, ADR 0024): a holder of `impersonate.view` sees the site as a member, a Tech League participant
// or a role, to settle an incident. One row per Better Auth session (`viewAs`), so the view covers www and the league,
// which share the session, and not the viewer's other devices. While it runs, every public write is refused.

/** Whom a view shows: a member (any account, member or participant), a role, or `null` for a member without a role. */
export const viewTarget = v.union(
  v.object({ kind: v.literal("user"), ownerId: v.string() }),
  v.object({ kind: v.literal("role"), roleId: v.union(v.id("roles"), v.null()) }),
);

type Ctx = QueryCtx | MutationCtx;
type AuthUser = NonNullable<Awaited<ReturnType<typeof authComponent.getAnyUserById>>>;
export type Subject =
  | { mode: "user"; ownerId: string; user: AuthUser; profile: Doc<"memberProfiles"> | null; participant: Doc<"leagueParticipants"> | null; owner: boolean; keys: Set<Permission>; name: string }
  | { mode: "role"; role: Doc<"roles"> | null; keys: Set<Permission>; name: string };

/** An account as a view would show it, with the keys it holds now; null when the account is gone. */
export async function userSubject(ctx: Ctx, ownerId: string): Promise<Subject | null> {
  const [user, profile, participant] = await Promise.all([
    authComponent.getAnyUserById(ctx, ownerId),
    ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique(),
    ctx.db.query("leagueParticipants").withIndex("by_owner", (q) => q.eq("ownerId", ownerId).eq("season", leagueSeason)).unique(),
  ]);
  if (!user) return null;
  const role = roleOf(user.email, user.emailVerified);
  const keys = await permissionsOf(ctx, { user, profile, role, active: isActive(role, profile) });
  return { mode: "user", ownerId, user, profile, participant, owner: role === "owner", keys, name: profile?.fullName || participant?.fullName || user.name };
}

/** A role as a view holds it: its catalog keys, or none for a member without a role. */
const asRole = (role: Doc<"roles"> | null): Subject => (role
  ? { mode: "role", role, keys: new Set(role.permissions.filter(isPermission)), name: role.name }
  : { mode: "role", role: null, keys: new Set(), name: "Member tanpa peran" });

/** A role as a view would hold it; null when it was deleted. */
export async function roleSubject(ctx: Ctx, roleId: Id<"roles"> | null): Promise<Subject | null> {
  if (!roleId) return asRole(null);
  const role = await ctx.db.get(roleId);
  return role && asRole(role);
}

/**
 * Why `actor` may not view as `subject`, or null (ADR 0024): never yourself or an owner, and never someone or a role
 * holding a key the actor doesn't, so a view shows nothing the actor couldn't open as themselves.
 */
export function refusalOf(actor: { user: { _id: string }; permissions: ReadonlySet<Permission> }, subject: Subject) {
  if (subject.mode === "user" && subject.ownerId === actor.user._id) return "Kamu tidak bisa melihat sebagai dirimu sendiri.";
  if (subject.mode === "user" && subject.owner) return "Tampilan pemilik tidak bisa dibuka: pemilik memegang semua izin.";
  const missing = [...subject.keys].filter((key) => !actor.permissions.has(key));
  if (!missing.length) return null;
  const who = subject.mode === "user" ? `${subject.name}: ia memegang` : `peran “${subject.name}”: peran ini membawa`;
  return `Kamu tidak bisa melihat sebagai ${who} izin yang tidak kamu pegang: ${labelsOf(missing)}.`;
}

/** How a view shows an account: a member, a Tech League participant who isn't one, or an account with neither profile. */
const kindOf = (subject: Extract<Subject, { mode: "user" }>) => (subject.profile?.completedAt ? "member" as const : subject.participant ? "participant" as const : "account" as const);

const notFound = () => new ConvexError({ code: "NOT_FOUND", message: "Akun atau peran ini tidak ditemukan." });

/** Ends a view: deletes its row and logs how ("stopped", "expired" or "revoked"). */
async function endView(ctx: MutationCtx, view: Doc<"viewAs">, how: "stopped" | "expired" | "revoked") {
  await ctx.db.delete(view._id);
  await logAccess(ctx, { actorId: view.actorId, targetId: view.targetId ?? "", change: "viewAsEnded", from: "", to: how, detail: view.detail, ...(view.roleId ? { roleId: view.roleId } : {}), viewAs: { id: view._id, targetId: view.targetId ?? "", detail: view.detail } });
}

/** Whether the actor of a running view may still see it: the key, and every key the member or role holds now. */
async function stillAllowed(ctx: Ctx, view: Doc<"viewAs">) {
  const actor = await realAccess(ctx);
  if (!actor || actor.user._id !== view.actorId) return false;
  const permissions = await permissionsOf(ctx, actor);
  const subject = view.mode === "user" ? await userSubject(ctx, view.targetId ?? "") : await roleSubject(ctx, view.roleId ?? null);
  return permissions.has("impersonate.view") && subject !== null && refusalOf({ user: actor.user, permissions }, subject) === null;
}

/**
 * Starts viewing as a member or a role for 15, 30 or 60 minutes (30 unless asked), with a reason for the log. Like
 * every write, refused while a view runs (`functions.ts`), so a view can't start another. Returns where to go: the
 * dashboard, or Dashboard Peserta for a participant who isn't a member.
 */
export const start = mutation({
  args: { target: viewTarget, reason: v.string(), minutes: v.optional(v.union(...viewAsLengths.map((length) => v.literal(length)))) },
  handler: async (ctx, { target, reason, minutes = defaultViewAsLength }) => {
    const actor = await requirePermission(ctx, "impersonate.view");
    // Drain before handing off to a frontend without the view banner. Stop and expiry stay available.
    if (process.env.VIEW_AS_STARTS_PAUSED === "true") throw new ConvexError({ code: "PAUSED", message: "Lihat sebagai sedang dijeda. Coba lagi nanti." });
    const sessionId = await sessionIdOf(ctx);
    if (!sessionId) throw unauthenticated();
    const problem = reasonProblem(reason);
    if (problem) throw new ConvexError({ code: "VALIDATION", message: problem });
    const subject = target.kind === "user" ? await userSubject(ctx, target.ownerId) : await roleSubject(ctx, target.roleId);
    if (!subject) throw notFound();
    const refusal = refusalOf(actor, subject);
    if (refusal) throw new ConvexError({ code: "FORBIDDEN", message: refusal });
    // The builder refused a running view; a row left past its end, before its scheduled end ran, ends here.
    const leftover = await ctx.db.query("viewAs").withIndex("by_session", (q) => q.eq("sessionId", sessionId)).unique();
    if (leftover) await endView(ctx, leftover, "expired");

    const startedAt = Date.now(), expiresAt = startedAt + minutes * 60_000;
    const who: { targetId?: string; roleId?: Id<"roles">; detail: string } = subject.mode === "user"
      ? { targetId: subject.ownerId, detail: "user" }
      : { ...(subject.role ? { roleId: subject.role._id } : {}), detail: `role:${subject.role?.name ?? ""}` };
    const id = await ctx.db.insert("viewAs", { sessionId, actorId: actor.user._id, mode: subject.mode, ...who, reason: cleanReason(reason), startedAt, expiresAt });
    await ctx.scheduler.runAt(expiresAt, internal.viewAs.expire, { id });
    await logAccess(ctx, { actorId: actor.user._id, targetId: who.targetId ?? "", change: "viewAsStarted", from: String(minutes), to: cleanReason(reason), detail: who.detail, ...(who.roleId ? { roleId: who.roleId } : {}), viewAs: { id, targetId: who.targetId ?? "", detail: who.detail } });
    const league = subject.mode === "user" && !subject.profile?.completedAt && subject.participant !== null;
    return { expiresAt, home: league ? "league" as const : "dashboard" as const };
  },
});

/**
 * Ends the caller's own view, if one runs. Logged as "revoked" when the actor could no longer have started it. The one
 * write allowed during a view, so it is built from Convex's own builder (`functions.ts`).
 */
export const stop = endViewMutation({
  args: {},
  handler: async (ctx) => {
    const sessionId = await sessionIdOf(ctx);
    const view = sessionId && await ctx.db.query("viewAs").withIndex("by_session", (q) => q.eq("sessionId", sessionId)).unique();
    if (!view) return null;
    await endView(ctx, view, view.expiresAt <= Date.now() ? "expired" : (await stillAllowed(ctx, view)) ? "stopped" : "revoked");
    return null;
  },
});

/** Whether the caller's session views as someone, for the action builder in `functions.ts`. */
export const running = internalQuery({ args: {}, handler: async (ctx) => (await viewOf(ctx)) !== null });

/** The end `start` schedules at the chosen length; nothing when the view already ended. */
export const expire = internalMutation({
  args: { id: v.id("viewAs") },
  handler: async (ctx, { id }) => {
    const view = await ctx.db.get(id);
    if (view) await endView(ctx, view, "expired");
  },
});

/**
 * The caller's own view for the banner: whom, the reason and when it ends; null when none runs. `allowed` is false once
 * the actor lost the key or the member gained one the actor lacks: the pages then show the actor's own view again.
 */
export const current = query({
  args: {},
  handler: async (ctx) => {
    const view = await viewOf(ctx);
    if (!view) return null;
    const subject = view.mode === "user" ? await userSubject(ctx, view.targetId ?? "") : await roleSubject(ctx, view.roleId ?? null);
    const kind = subject?.mode === "user" ? kindOf(subject) : "role";
    return {
      mode: view.mode, kind, name: subject?.name ?? (view.mode === "role" ? view.detail.slice(5) : "Akun yang sudah dihapus"),
      reason: view.reason, startedAt: view.startedAt, expiresAt: view.expiresAt, allowed: await stillAllowed(ctx, view),
    };
  },
});

type Actor = Parameters<typeof refusalOf>[0];

/** One account as the picker lists it: who, how a view would show it, and why the caller can't view as it, if so. */
async function pickable(ctx: QueryCtx, actor: Actor, ownerId: string) {
  const subject = await userSubject(ctx, ownerId);
  if (subject?.mode !== "user") return null;
  return { ownerId, name: subject.name, email: subject.user.email, kind: kindOf(subject), refusal: refusalOf(actor, subject) };
}

/**
 * Accounts to view as (#805): up to eight members and this season's Tech League participants whose name matches, or,
 * for a whole email address, its one account, which also finds accounts stuck before onboarding.
 */
export const targets = query({
  args: { search: v.string() },
  handler: async (ctx, { search }) => {
    const actor = await requirePermission(ctx, "impersonate.view");
    const term = search.trim().slice(0, 100);
    if (term.length < 2) return [];
    let ids: string[];
    if (term.includes("@")) {
      const user: { _id: string } | null = await ctx.runQuery(components.betterAuth.adapter.findOne, { model: "user", where: [{ field: "email", operator: "eq", value: term.toLowerCase() }] });
      ids = user ? [user._id] : [];
    } else {
      const [members, participants] = await Promise.all([
        ctx.db.query("memberProfiles").withSearchIndex("search_name", (q) => q.search("fullName", term)).take(8),
        ctx.db.query("leagueParticipants").withSearchIndex("search_name", (q) => q.search("fullName", term).eq("season", leagueSeason)).take(8),
      ]);
      ids = [...new Set([...members, ...participants].map((row) => row.ownerId))].slice(0, 8);
    }
    return (await Promise.all(ids.map((id) => pickable(ctx, actor, id)))).filter((row) => row !== null);
  },
});

/** One account by ID, for "Lihat sebagai" on a member's page; null when it is gone. */
export const target = query({
  args: { ownerId: v.string() },
  handler: async (ctx, { ownerId }) => pickable(ctx, await requirePermission(ctx, "impersonate.view"), ownerId),
});

/** The roles to view as (#805), by name, after "Member tanpa peran"; each with its key count and why not, if so. */
export const roles = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requirePermission(ctx, "impersonate.view");
    const roles = (await ctx.db.query("roles").collect()).sort((a, b) => a.name.localeCompare(b.name, "id"));
    return [null, ...roles].map((role) => {
      const subject = asRole(role);
      return { roleId: role?._id ?? null, name: subject.name, keys: subject.keys.size, refusal: refusalOf(actor, subject) };
    });
  },
});
