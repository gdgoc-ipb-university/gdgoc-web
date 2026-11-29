import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { discordSettings } from "../src/lib/discord";
import { discordRoleMap } from "../src/lib/discord-roles";

/**
 * The site's record of a member's Discord account (#242), kept in step with Better Auth's `discord` account row: the
 * account triggers in auth.ts call `recordLink` and `removeLink` in the same transaction as Better Auth's write, and the
 * unlink and account deletion paths, which delete the row themselves, call `removeLink` too.
 */

export function linkOf(ctx: QueryCtx | MutationCtx, ownerId: string) {
  return ctx.db.query("discordLinks").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique();
}

/**
 * Records a new Discord account and starts the server join. One Discord account per member and one member per Discord
 * account: Better Auth already refuses a Discord account linked to someone else, and `/link-social` refuses a member
 * who has one (discordAuth.ts), so throwing here, which undoes Better Auth's insert, only settles a race.
 */
export async function recordLink(ctx: MutationCtx, account: { userId: string; accountId: string }) {
  const [mine, holder] = await Promise.all([
    linkOf(ctx, account.userId),
    ctx.db.query("discordLinks").withIndex("by_discord", (q) => q.eq("discordId", account.accountId)).unique(),
  ]);
  if (holder && holder.ownerId !== account.userId) throw new ConvexError({ code: "DISCORD_TAKEN", message: "Akun Discord ini sudah terhubung ke akun member lain." });
  if (mine) {
    if (mine.discordId === account.accountId) return mine._id;
    throw new ConvexError({ code: "DISCORD_LINKED", message: "Akunmu sudah terhubung ke akun Discord lain. Putuskan dulu, lalu hubungkan lagi." });
  }
  const linkId = await ctx.db.insert("discordLinks", { ownerId: account.userId, discordId: account.accountId, linkedAt: Date.now(), joinStatus: "pending", attempts: 0 });
  await ctx.scheduler.runAfter(0, internal.discord.join, { linkId, attempt: 0 });
  return linkId;
}

/**
 * Removes a member's link, if any, and returns how many rows went, on every path that removes one: unlink, account
 * deletion and Better Auth's own unlink. A join or role sync still scheduled finds no link and stops. The member stays
 * in the server, but the roles the site manages come off (#243).
 */
export async function removeLink(ctx: MutationCtx, ownerId: string) {
  const link = await linkOf(ctx, ownerId);
  if (!link) return 0;
  await ctx.db.delete(link._id);
  await scheduleRoleRemoval(ctx, link.discordId);
  return 1;
}

/**
 * Takes the managed roles off a Discord account whose link is gone (discordRoles.removeRoles), by its ID alone, which a
 * `discordRoleRemovals` row keeps until they are off. A new request replaces a run still waiting; one already running
 * finishes, but only the newest records. Nothing while the site manages no roles; while `DISCORD_ROLE_IDS` is malformed,
 * the row waits with the reason, and the reconcile does it once the value is fixed.
 */
export async function scheduleRoleRemoval(ctx: MutationCtx, discordId: string) {
  const { map, problem } = discordRoleMap(process.env);
  if (!discordSettings(process.env) || (!map && !problem)) return;
  const requestedAt = Date.now();
  const pending = await ctx.db.query("discordRoleRemovals").withIndex("by_discord", (q) => q.eq("discordId", discordId)).unique();
  const removalId = pending?._id ?? await ctx.db.insert("discordRoleRemovals", { discordId, requestedAt, attempts: 0 });
  const job = pending?.jobId ? await ctx.db.system.get(pending.jobId) : null;
  if (job?.state.kind === "pending") await ctx.scheduler.cancel(job._id);
  const jobId = map ? await ctx.scheduler.runAfter(0, internal.discordRoles.removeRoles, { removalId, requestedAt, attempt: 0 }) : undefined;
  await ctx.db.patch(removalId, { requestedAt, jobId, ...(problem ? { lastError: problem } : {}) });
}
