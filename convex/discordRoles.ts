import { v, type Infer } from "convex/values";
import { internalAction, internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { authComponent } from "./auth";
import { isActive, roleOf } from "./access";
import { isRetryable, memberRoles, retryAfter, setMemberRole, type DiscordFailure } from "./discordApi";
import { linkOf } from "./discordLinks";
import { discordSettings, type DiscordEnv } from "../src/lib/discord";
import { discordRoleKeys, discordRoleLabels, discordRoleMap, managedRoleKeys, roleChanges, wantedRoleKeys, type DiscordRoleKey, type DiscordRoleMap } from "../src/lib/discord-roles";

/**
 * The role sync (#243): the site gives each linked member the Discord roles their account calls for (src/lib/discord-roles.ts)
 * and takes away the managed roles it doesn't, through Discord's REST API with the bot's token (discordApi.ts). Changes on
 * the site ask for a sync of that member; every run reads the member as they are when it starts, so runs never overlap
 * and a change during a run gets one more run after it.
 */

/** Discord's settings and a usable role map, or null: then nothing here calls Discord. */
export function roleSettings(env: DiscordEnv) {
  const discord = discordSettings(env);
  const { map } = discordRoleMap(env);
  return discord && map ? { guildId: discord.guildId, botToken: discord.botToken, map } : null;
}
type RoleSettings = { guildId: string; botToken: string; map: DiscordRoleMap };

/**
 * Asks for one sync of a member's roles, `delayMs` from now. Nothing until DISCORD_ROLE_IDS is set, or for a link that
 * isn't in the server yet: the join asks once it succeeds. A run already waiting will read the member when it starts, so
 * it stays, unless this one is due sooner and the waiting one isn't a retry Discord asked for (`now`, from an owner, moves
 * even that). A run in progress is marked to run once more when it ends. Returns whether it scheduled a new run.
 */
export async function requestRoleSync(ctx: MutationCtx, link: Doc<"discordLinks">, { delayMs = 0, now = false } = {}) {
  if (link.joinStatus !== "joined" || !roleSettings(process.env)) return false;
  const job = link.roleJobId ? await ctx.db.system.get(link.roleJobId) : null;
  if (job?.state.kind === "inProgress") {
    if (!link.roleRerun) await ctx.db.patch(link._id, { roleRerun: true });
    return false;
  }
  if (job?.state.kind === "pending") {
    const retry = Boolean((job.args[0] as { attempt?: number } | undefined)?.attempt);
    if ((retry && !now) || job.scheduledTime <= Date.now() + delayMs) return false;
    await ctx.scheduler.cancel(job._id);
  }
  const roleJobId = await ctx.scheduler.runAfter(delayMs, internal.discordRoles.sync, { linkId: link._id, attempt: 0 });
  await ctx.db.patch(link._id, { roleJobId, roleRerun: undefined });
  return true;
}

/** After a change to a member's account: a sync of their roles, if they linked Discord. */
export async function syncRolesOf(ctx: MutationCtx, ownerId: string) {
  const link = await linkOf(ctx, ownerId);
  if (link) await requestRoleSync(ctx, link);
}

/** The managed roles an account should hold now: none for an account that is gone or not verified. */
async function wantedFor(ctx: QueryCtx, ownerId: string) {
  const [user, profile] = await Promise.all([
    authComponent.getAnyUserById(ctx, ownerId),
    ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique(),
  ]);
  if (!user?.emailVerified || !profile) return [];
  return wantedRoleKeys({
    onboarded: Boolean(profile.completedAt), active: isActive(roleOf(user.email, user.emailVerified, profile), profile),
    memberType: profile.memberType, division: profile.division, tagConfirmed: Boolean(profile.tagConfirmedAt),
  });
}

export const syncTarget = internalQuery({
  args: { linkId: v.id("discordLinks") },
  handler: async (ctx, { linkId }) => {
    const link = await ctx.db.get(linkId);
    return link ? { discordId: link.discordId, wanted: await wantedFor(ctx, link.ownerId) } : null;
  },
});

/** A short reason for staff, in Indonesian, naming the role when one call failed. */
export function roleFailure(failure: DiscordFailure, key?: DiscordRoleKey) {
  const role = key ? ` ${discordRoleLabels[key]}` : "";
  if (isRetryable(failure)) return "Discord sedang bermasalah. Peran dicoba lagi pada sinkronisasi berikutnya.";
  if (failure.code === 10007) return "Akun Discord ini tidak ada di server, jadi perannya tidak bisa diatur.";
  if (failure.code === 10011) return `Peran${role} tidak ada di server Discord. Periksa DISCORD_ROLE_IDS.`;
  if (failure.code === 10004) return "Server Discord tidak ditemukan. Periksa DISCORD_GUILD_ID.";
  if (failure.status === 401) return "Token bot Discord tidak berlaku. Periksa DISCORD_BOT_TOKEN.";
  if (failure.status === 403) return `Bot belum boleh mengatur peran${role}. Beri bot izin Manage Roles, dan letakkan perannya di atas peran yang dikelola website.`;
  return `Discord menolak permintaan (${failure.status}${failure.code ? `, kode ${failure.code}` : ""}).`;
}

const busy = "Discord sedang sibuk. Sinkronisasi dicoba lagi otomatis.";
const outcome = v.union(
  v.object({ kind: v.literal("synced"), roles: v.array(v.string()) }),
  v.object({ kind: v.literal("retry"), delayMs: v.number(), error: v.string(), roles: v.optional(v.array(v.string())) }),
  v.object({ kind: v.literal("failed"), error: v.string(), roles: v.optional(v.array(v.string())) }),
  // DISCORD_ROLE_IDS was taken away or broken since the run was asked for.
  v.object({ kind: v.literal("off") }),
);
type Outcome = Infer<typeof outcome>;

/**
 * Reads a member's roles and gives or takes away the managed ones that differ from `wanted`, removals first, one call
 * each, so a role outside the map is never touched. A failure Discord may get over (a 429, its own errors, the network)
 * stops the run to try again later; any other is kept and the rest still run. `roles` is what the member then holds.
 */
async function applyRoles(settings: RoleSettings, userId: string, wanted: DiscordRoleKey[], attempt: number): Promise<Exclude<Outcome, { kind: "off" }>> {
  const { guildId, botToken, map } = settings;
  const current = await memberRoles({ guildId, userId, botToken });
  if (!current.ok) {
    const delayMs = retryAfter(current, attempt);
    return delayMs === null ? { kind: "failed", error: roleFailure(current) } : { kind: "retry", delayMs, error: busy };
  }
  const held = new Set(managedRoleKeys(map, current.data));
  const roles = () => discordRoleKeys.filter((key) => held.has(key));
  const { add, remove } = roleChanges(map, wanted, current.data);
  let error: string | null = null;
  for (const [key, give] of [...remove.map((key) => [key, false] as const), ...add.map((key) => [key, true] as const)]) {
    const result = await setMemberRole({ guildId, userId, roleId: map[key]!, botToken, give });
    if (result.ok) { if (give) held.add(key); else held.delete(key); continue; }
    if (isRetryable(result)) {
      // Discord is limiting us or failing: no more calls this run, whether it tries again later or has run out of tries.
      const delayMs = retryAfter(result, attempt);
      return delayMs === null ? { kind: "failed", error: roleFailure(result), roles: roles() } : { kind: "retry", delayMs, error: busy, roles: roles() };
    }
    error ??= roleFailure(result, key);
  }
  return error ? { kind: "failed", error, roles: roles() } : { kind: "synced", roles: roles() };
}

/** Records one run on the link and schedules what follows it: a retry Discord asked for, or the rerun a change asked for. */
export const recordSync = internalMutation({
  args: { linkId: v.id("discordLinks"), attempt: v.number(), outcome },
  handler: async (ctx, { linkId, attempt, outcome }) => {
    const link = await ctx.db.get(linkId);
    if (!link) return;
    const roles = "roles" in outcome && outcome.roles ? { roles: outcome.roles } : {};
    if (outcome.kind === "retry") {
      const roleJobId = await ctx.scheduler.runAfter(outcome.delayMs, internal.discordRoles.sync, { linkId, attempt: attempt + 1 });
      await ctx.db.patch(linkId, { ...roles, roleError: outcome.error, roleJobId, roleRerun: undefined });
      return;
    }
    const now = Date.now();
    const result = outcome.kind === "synced" ? { roles: outcome.roles, rolesSyncedAt: now, lastSyncedAt: now, roleError: undefined }
      : outcome.kind === "failed" ? { ...roles, rolesSyncedAt: now, roleError: outcome.error } : {};
    // With no run left, the next change schedules one (requestRoleSync), so nothing can slip between the two.
    const roleJobId = link.roleRerun && outcome.kind !== "off" ? await ctx.scheduler.runAfter(0, internal.discordRoles.sync, { linkId, attempt: 0 }) : undefined;
    await ctx.db.patch(linkId, { ...result, roleJobId, roleRerun: undefined });
  },
});

/** One sync of a linked member's roles. Scheduled by `requestRoleSync`, and by itself to retry or rerun. */
export const sync = internalAction({
  args: { linkId: v.id("discordLinks"), attempt: v.number() },
  handler: async (ctx, { linkId, attempt }): Promise<void> => {
    const target = await ctx.runQuery(internal.discordRoles.syncTarget, { linkId });
    if (!target) return;
    const settings = roleSettings(process.env);
    const result: Outcome = settings ? await applyRoles(settings, target.discordId, target.wanted, attempt) : { kind: "off" };
    await ctx.runMutation(internal.discordRoles.recordSync, { linkId, attempt, outcome: result });
  },
});
