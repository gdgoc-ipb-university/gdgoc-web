import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireMember } from "./access";
import { logAccess } from "./accessLog";
import { authComponent, isOwner } from "./auth";
import { leagueTeamsOpenEarly } from "./league";
import { admission, closedMessage, normalizeOprecMessage, oprecClosed, oprecMessageProblem, type JoinPath } from "../src/lib/member-oprec";

// The member oprec (#464, docs/decisions/0018-member-oprec-owners-switch.md): one row that owners change from Anggota.
// While it is closed, nobody new can finish the kenalan, except on Tech League's path during its team registration.

/** The setting as anyone may read it. With no row, as on a fresh deployment, the oprec is closed. */
export async function readOprec(ctx: QueryCtx | MutationCtx) {
  const row = await ctx.db.query("memberOprec").first();
  return { open: row?.open ?? false, message: row?.message ?? null, updatedAt: row?.updatedAt ?? null, updatedBy: row?.updatedBy ?? null };
}

/**
 * Public, for onboarding and the pages: whether the oprec is open and its message. `leagueOpenEarly` tells onboarding
 * that this deployment opens Tech League's team registration early (staging only), as `league.mine` tells Daftar.
 */
export const status = query({
  args: {},
  handler: async (ctx) => {
    const { open, message } = await readOprec(ctx);
    return { open, message, leagueOpenEarly: leagueTeamsOpenEarly() };
  },
});

/** For the owners' switch on Anggota: the setting and the name of whoever changed it last. */
export const panel = query({
  args: {},
  handler: async (ctx) => {
    const actor = await requireMember(ctx);
    if (actor.role !== "owner") throw new ConvexError({ code: "FORBIDDEN", message: "Hanya pemilik yang bisa mengatur oprec member." });
    const { updatedBy, ...oprec } = await readOprec(ctx);
    const profile = updatedBy ? await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", updatedBy)).unique() : null;
    const account = updatedBy && !profile ? await authComponent.getAnyUserById(ctx, updatedBy) : null;
    return { ...oprec, updatedBy: updatedBy ? profile?.fullName || account?.name || "Pemilik" : null };
  },
});

const state = (open: boolean) => (open ? "open" : "closed");

/**
 * Opens or closes the oprec and sets its message, owners only. A save that changes nothing writes nothing; otherwise
 * the state and the message are logged as separate access changes, like other staff changes.
 */
export const set = mutation({
  args: { open: v.boolean(), message: v.string() },
  handler: async (ctx, args) => {
    const actor = await requireMember(ctx);
    if (actor.role !== "owner") throw new ConvexError({ code: "FORBIDDEN", message: "Hanya pemilik yang bisa membuka atau menutup oprec member." });
    const message = normalizeOprecMessage(args.message);
    const problem = oprecMessageProblem(message);
    if (problem) throw new ConvexError({ code: "VALIDATION", message: problem, fields: { message: problem } });
    const row = await ctx.db.query("memberOprec").first();
    const was = { open: row?.open ?? false, message: row?.message ?? "" };
    if (was.open === args.open && was.message === message) return;
    const doc = { open: args.open, ...(message ? { message } : {}), updatedBy: actor.user._id, updatedAt: Date.now() };
    if (row) await ctx.db.replace(row._id, doc);
    else await ctx.db.insert("memberOprec", doc);
    const entry = { actorId: actor.user._id, targetId: "" };
    if (was.open !== args.open) await logAccess(ctx, { ...entry, change: "memberOprec", from: state(was.open), to: state(args.open) });
    if (was.message !== message) await logAccess(ctx, { ...entry, change: "memberOprecMessage", from: was.message, to: message });
  },
});

/**
 * The gate on the save that first completes a kenalan (`members.saveStep`): returns the fields the completed profile
 * takes, or refuses with OPREC_CLOSED. Owners are always let in, so they can't lock themselves out of the dashboard
 * where the switch is. Completed profiles never get here, so existing members are never affected.
 */
export async function admitCompletion(ctx: MutationCtx, user: { email: string; emailVerified: boolean }, via: JoinPath | undefined) {
  const oprec = await readOprec(ctx);
  const admitted = admission({ open: oprec.open, via, now: Date.now(), leagueEarly: leagueTeamsOpenEarly() });
  if (admitted === "league") return { joinedVia: "league" as const };
  if (admitted === "open" || isOwner(user.email, user.emailVerified)) return {};
  throw new ConvexError({ code: "OPREC_CLOSED", message: `${oprecClosed.title}, jadi perkenalan belum bisa diselesaikan. ${closedMessage(oprec.message)}` });
}
