import { ConvexError, v, type Infer } from "convex/values";
import { internalAction, internalMutation, internalQuery, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { mutation } from "./functions";
import { skipCron } from "./cronTasks";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { authComponent } from "./auth";
import { isActive, requirePermission, roleOf } from "./access";
import { isRetryable, memberRoles, retryAfter, setMemberRole, type DiscordFailure } from "./discordApi";
import { linkOf, scheduleRoleRemoval } from "./discordLinks";
import { discordSettings, type DiscordEnv } from "../src/lib/discord";
import {
  discordRoleKeys, discordRoleLabels, discordRoleMap, managedRoleKeys, roleChanges, wantedRoleKeys, type DiscordRoleFacts, type DiscordRoleKey, type DiscordRoleMap,
} from "../src/lib/discord-roles";
import { leagueSeason } from "../src/lib/league-team";

/**
 * The role sync (#243): the site gives each linked member the Discord roles their account calls for (src/lib/discord-roles.ts)
 * and takes away the managed roles it doesn't, through Discord's REST API with the bot's token (discordApi.ts). Changes on
 * the site ask for a sync of that member; every run reads the member as they are when it starts, so runs never overlap
 * and a change during a run gets one more run after it. A link that goes takes its roles with it (`removeRoles`), and a
 * daily reconcile heals whatever a missed call or a hand in Discord changed.
 */

// Only the daily reconcile marks its work. Unmarked requests from the site or a manual reconcile take precedence.
const cronOrigin = v.optional(v.literal(true));
type SyncOptions = { delayMs?: number; now?: boolean; fromCron?: true };
type PendingArgs = { attempt?: number; fromCron?: true };

/** Discord's settings and a usable role map, or null: then nothing here calls Discord. */
export function roleSettings(env: DiscordEnv) {
  const discord = discordSettings(env);
  const { map } = discordRoleMap(env);
  return discord && map ? { guildId: discord.guildId, botToken: discord.botToken, map } : null;
}
type RoleSettings = { guildId: string; botToken: string; map: DiscordRoleMap };

/** For staff views: whether the role sync is on, and why not when `DISCORD_ROLE_IDS` is malformed. */
export function roleSetup(env: DiscordEnv) {
  const { map, problem } = discordRoleMap(env);
  return { configured: Boolean(discordSettings(env) && map), problem };
}

/**
 * Asks for one sync of a member's roles, `delayMs` from now. Nothing until DISCORD_ROLE_IDS is set, or for a link that
 * isn't in the server yet: the join asks once it succeeds. A run already waiting will read the member when it starts, so
 * it stays, unless this one is due sooner and the waiting one isn't a retry Discord asked for (`now`, from an owner, moves
 * even that). A run in progress is marked to run once more when it ends. Returns whether it scheduled a new run.
 */
export async function requestRoleSync(ctx: MutationCtx, link: Doc<"discordLinks">, { delayMs = 0, now = false, fromCron }: SyncOptions = {}) {
  if (link.joinStatus !== "joined" || !roleSettings(process.env)) return false;
  const job = link.roleJobId ? await ctx.db.system.get(link.roleJobId) : null;
  if (job?.state.kind === "inProgress") {
    if (!fromCron && !link.roleRerun) await ctx.db.patch(link._id, { roleRerun: true });
    return false;
  }
  let attempt = 0;
  if (job?.state.kind === "pending") {
    const pending = job.args[0] as PendingArgs;
    if ((pending.attempt && !now) || job.scheduledTime <= Date.now() + delayMs) {
      if (!pending.fromCron || fromCron) return false;
      // Promote a cron job rather than losing a manual request on pause. Keep Discord's retry deadline.
      delayMs = Math.max(0, job.scheduledTime - Date.now());
      attempt = pending.attempt ?? 0;
    }
    if (!pending.fromCron) fromCron = undefined;
    await ctx.scheduler.cancel(job._id);
  }
  const roleJobId = await ctx.scheduler.runAfter(delayMs, internal.discordRoles.sync, { linkId: link._id, attempt, fromCron });
  await ctx.db.patch(link._id, { roleJobId, roleRerun: undefined });
  return true;
}

/** After a change to a member's account: a sync of their roles, if they linked Discord. */
export async function syncRolesOf(ctx: MutationCtx, ownerId: string) {
  const link = await linkOf(ctx, ownerId);
  if (link) await requestRoleSync(ctx, link);
}

/** After a change to a Tech League team (#630): a sync of every member's roles, for those who linked Discord. */
export async function syncTeamRoles(ctx: MutationCtx, teamId: Id<"leagueTeams">) {
  for (const row of await ctx.db.query("leagueTeamMembers").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect()) await syncRolesOf(ctx, row.ownerId);
}

/** The track of an account's team this season, or null when it has none or the team withdrew (#589). */
export async function leagueTrackOf(ctx: QueryCtx, ownerId: string) {
  const row = await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", ownerId).eq("season", leagueSeason)).first();
  const team = row && await ctx.db.get(row.teamId);
  return team && !team.withdrawnAt ? team.track : null;
}

/**
 * What decides an account's roles, which the bot API's status reads too (#630): null for an account that is gone or
 * not verified. An account without a member profile is active unless it is a member account staff deactivated.
 */
export async function roleFactsOf(ctx: QueryCtx, ownerId: string): Promise<DiscordRoleFacts | null> {
  const [user, profile] = await Promise.all([
    authComponent.getAnyUserById(ctx, ownerId),
    ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique(),
  ]);
  if (!user?.emailVerified) return null;
  return {
    onboarded: Boolean(profile?.completedAt), active: isActive(roleOf(user.email, user.emailVerified), profile),
    memberType: profile?.memberType, division: profile?.division, tagConfirmed: Boolean(profile?.tagConfirmedAt),
    leagueTrack: await leagueTrackOf(ctx, ownerId),
  };
}

/** The managed roles an account should hold now: none for an account that is gone or not verified. */
async function wantedFor(ctx: QueryCtx, ownerId: string) {
  const facts = await roleFactsOf(ctx, ownerId);
  return facts ? wantedRoleKeys(facts) : [];
}

export const syncTarget = internalQuery({
  args: { linkId: v.id("discordLinks") },
  handler: async (ctx, { linkId }) => {
    const link = await ctx.db.get(linkId);
    return link ? { discordId: link.discordId, wanted: await wantedFor(ctx, link.ownerId) } : null;
  },
});

const notInServer = "Akun Discord ini tidak ada di server, jadi perannya tidak bisa diatur.";

/** A short reason for staff, in Indonesian, naming the role when one call failed. */
export function roleFailure(failure: DiscordFailure, key?: DiscordRoleKey) {
  const role = key ? ` ${discordRoleLabels[key]}` : "";
  if (isRetryable(failure)) return "Discord sedang bermasalah. Peran dicoba lagi pada sinkronisasi berikutnya.";
  if (failure.code === 10007) return notInServer;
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
  args: { linkId: v.id("discordLinks"), discordId: v.string(), attempt: v.number(), outcome, fromCron: cronOrigin },
  handler: async (ctx, { linkId, discordId, attempt, outcome, fromCron }) => {
    const link = await ctx.db.get(linkId);
    if (!link) {
      // Unlinked while this run gave roles, perhaps after the unlink's removal ran: take them off again.
      if ("roles" in outcome && outcome.roles?.length) await scheduleRoleRemoval(ctx, discordId);
      return;
    }
    const roles = "roles" in outcome && outcome.roles ? { roles: outcome.roles } : {};
    if (outcome.kind === "retry") {
      const roleJobId = await ctx.scheduler.runAfter(outcome.delayMs, internal.discordRoles.sync, { linkId, attempt: attempt + 1, fromCron: link.roleRerun ? undefined : fromCron });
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
  args: { linkId: v.id("discordLinks"), attempt: v.number(), fromCron: cronOrigin },
  handler: async (ctx, { linkId, attempt, fromCron }): Promise<void> => {
    if (fromCron && skipCron()) return;
    const target = await ctx.runQuery(internal.discordRoles.syncTarget, { linkId });
    if (!target) return;
    const settings = roleSettings(process.env);
    const result: Outcome = settings ? await applyRoles(settings, target.discordId, target.wanted, attempt) : { kind: "off" };
    await ctx.runMutation(internal.discordRoles.recordSync, { linkId, discordId: target.discordId, attempt, outcome: result, fromCron });
  },
});

export const removalTarget = internalQuery({
  args: { removalId: v.id("discordRoleRemovals"), requestedAt: v.number() },
  handler: async (ctx, { removalId, requestedAt }) => {
    const removal = await ctx.db.get(removalId);
    if (removal?.requestedAt !== requestedAt) return null;
    // Linked again and in the server: the new link's sync decides. A new link not in the server yet still has the old roles taken off.
    const link = await ctx.db.query("discordLinks").withIndex("by_discord", (q) => q.eq("discordId", removal.discordId)).unique();
    return { discordId: removal.discordId, relinked: link?.joinStatus === "joined" };
  },
});

/**
 * Records one removal run. Only the newest request records. A Discord account linked again and in the server meanwhile
 * gets a sync of the new link instead, which gives back what it should hold; otherwise the row goes once the roles are
 * off, or keeps the failure for staff and the reconcile. While `DISCORD_ROLE_IDS` is malformed it waits for the fix; once
 * the variable is unset, the site manages no roles and the row goes.
 */
export const recordRemoval = internalMutation({
  args: { removalId: v.id("discordRoleRemovals"), requestedAt: v.number(), attempt: v.number(), outcome, fromCron: cronOrigin },
  handler: async (ctx, { removalId, requestedAt, attempt, outcome, fromCron }) => {
    const removal = await ctx.db.get(removalId);
    if (removal?.requestedAt !== requestedAt) return;
    const link = await ctx.db.query("discordLinks").withIndex("by_discord", (q) => q.eq("discordId", removal.discordId)).unique();
    const relinked = link?.joinStatus === "joined" ? link : null;
    if (relinked || outcome.kind === "synced" || (outcome.kind === "failed" && outcome.error === notInServer)) {
      await ctx.db.delete(removalId);
      if (relinked) await requestRoleSync(ctx, relinked, { fromCron });
      return;
    }
    if (outcome.kind === "off") {
      const { problem } = discordRoleMap(process.env);
      if (problem) await ctx.db.patch(removalId, { lastError: problem, jobId: undefined });
      else await ctx.db.delete(removalId);
      return;
    }
    const jobId = outcome.kind === "retry" ? await ctx.scheduler.runAfter(outcome.delayMs, internal.discordRoles.removeRoles, { removalId, requestedAt, attempt: attempt + 1, fromCron }) : undefined;
    await ctx.db.patch(removalId, { attempts: removal.attempts + 1, lastError: outcome.error, jobId });
  },
});

/**
 * Takes every managed role off a Discord account whose link is gone, leaving the rest. A member no longer in the server
 * has nothing to take off. Scheduled by `discordLinks.scheduleRoleRemoval` and the reconcile, and by itself to retry.
 */
export const removeRoles = internalAction({
  args: { removalId: v.id("discordRoleRemovals"), requestedAt: v.number(), attempt: v.number(), fromCron: cronOrigin },
  handler: async (ctx, { removalId, requestedAt, attempt, fromCron }): Promise<void> => {
    if (fromCron && skipCron()) return;
    const target = await ctx.runQuery(internal.discordRoles.removalTarget, { removalId, requestedAt });
    if (!target) return;
    const settings = roleSettings(process.env);
    const result: Outcome = target.relinked ? { kind: "synced", roles: [] } : settings ? await applyRoles(settings, target.discordId, [], attempt) : { kind: "off" };
    await ctx.runMutation(internal.discordRoles.recordRemoval, { removalId, requestedAt, attempt, outcome: result, fromCron });
  },
});

/** The reconcile's spacing between runs, so a day's sync of every member stays far below Discord's rate limits. */
export const reconcileSpacingMs = 1_000;
/**
 * Links one reconcile page asks to sync (#667). Each costs the page's mutation a read, a scheduled run and a patch, and a
 * mutation has 1 second: 100 sat right at that limit on production, so a later page timed out and ended the chain.
 */
export const reconcilePage = 20;
/** Removals one reconcile retries, so a pile of them can't push the run past Convex's limit on scheduled calls. */
const reconcileRemovals = 200;

/**
 * The daily reconcile: another try at every removal still pending, then a sync of every member in the server, one a
 * second, so a missed call or a managed role changed by hand in Discord heals on its own. It pages through the links,
 * scheduling itself for the next page when this page's runs are due.
 */
async function reconcileFrom(ctx: MutationCtx, cursor: string | null, fromCron?: true): Promise<void> {
  if (!roleSettings(process.env)) return;
  let delayMs = 0;
  if (cursor === null) for (const removal of await ctx.db.query("discordRoleRemovals").collect()) {
    if (delayMs >= reconcileRemovals * reconcileSpacingMs) break;
    const job = removal.jobId ? await ctx.db.system.get(removal.jobId) : null;
    if (job?.state.kind === "inProgress") continue;
    let delay = delayMs, attempt = 0;
    if (job?.state.kind === "pending") {
      const pending = job.args[0] as PendingArgs;
      if (fromCron || !pending.fromCron) continue;
      await ctx.scheduler.cancel(job._id);
      delay = Math.max(0, job.scheduledTime - Date.now());
      attempt = pending.attempt ?? 0;
    }
    const jobId = await ctx.scheduler.runAfter(delay, internal.discordRoles.removeRoles, { removalId: removal._id, requestedAt: removal.requestedAt, attempt, fromCron });
    await ctx.db.patch(removal._id, { jobId });
    delayMs += reconcileSpacingMs;
  }
  const page = await ctx.db.query("discordLinks").paginate({ numItems: reconcilePage, cursor });
  for (const link of page.page) if (await requestRoleSync(ctx, link, { delayMs, fromCron })) delayMs += reconcileSpacingMs;
  if (!page.isDone) await ctx.scheduler.runAfter(delayMs, fromCron ? internal.discordRoles.scheduledReconcile : internal.discordRoles.reconcile, { cursor: page.continueCursor });
}

const reconcileArgs = { cursor: v.optional(v.union(v.string(), v.null())) };
export const reconcile = internalMutation({ args: reconcileArgs, handler: (ctx, { cursor = null }) => reconcileFrom(ctx, cursor) });
export const scheduledReconcile = internalMutation({
  args: reconcileArgs,
  handler: async (ctx, { cursor = null }) => {
    if (!skipCron()) await reconcileFrom(ctx, cursor, true);
  },
});

export const previewPage = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("discordLinks").paginate({ numItems: reconcilePage, cursor });
    const links = await Promise.all(page.page.filter((link) => link.joinStatus === "joined").map(async (link) => ({
      discordId: link.discordId, username: link.username ?? null, wanted: await wantedFor(ctx, link.ownerId),
    })));
    return { links, cursor: page.isDone ? null : page.continueCursor };
  },
});

/**
 * Before a key goes into `DISCORD_ROLE_IDS` (#630): the linked accounts in the server that hold `roleId` in Discord but
 * that the site would take it from, by Discord ID and username, read with Get Guild Member and changing nothing. Only
 * linked accounts count, since the sync never touches anyone else. Run it on a deployment with the Discord settings,
 * for example `convex run discordRoles:preview '{"key":"league","roleId":"…"}'`; it works with `DISCORD_ROLE_IDS` unset.
 */
export const preview = internalAction({
  args: { key: v.string(), roleId: v.string() },
  handler: async (ctx, { key, roleId }) => {
    const settings = discordSettings(process.env);
    if (!settings) throw new ConvexError("Discord belum disiapkan di deployment ini.");
    if (!(discordRoleKeys as readonly string[]).includes(key)) throw new ConvexError(`Peran "${key}" tidak dikenal. Pilihannya: ${discordRoleKeys.join(", ")}.`);
    if (!/^\d{17,20}$/.test(roleId)) throw new ConvexError("roleId bukan ID Discord.");
    const wouldLose: { discordId: string; username: string | null }[] = [];
    const unread: { discordId: string; error: string }[] = [];
    let checked = 0;
    let cursor: string | null = null;
    do {
      const page: { links: { discordId: string; username: string | null; wanted: DiscordRoleKey[] }[]; cursor: string | null } = await ctx.runQuery(internal.discordRoles.previewPage, { cursor });
      for (const link of page.links.filter((item) => !item.wanted.includes(key as DiscordRoleKey))) {
        checked++;
        let held = await memberRoles({ guildId: settings.guildId, userId: link.discordId, botToken: settings.botToken });
        // Only a rate limit is worth waiting for here; anything else is reported.
        for (let attempt = 0; !held.ok && held.status === 429 && attempt < 3; attempt++) {
          const waitMs = Math.max(held.retryAfterMs ?? 0, 1_000);
          await new Promise((resolve) => setTimeout(resolve, waitMs));
          held = await memberRoles({ guildId: settings.guildId, userId: link.discordId, botToken: settings.botToken });
        }
        if (!held.ok) { if (held.code !== 10007) unread.push({ discordId: link.discordId, error: roleFailure(held) }); continue; }
        if (held.data.includes(roleId)) wouldLose.push({ discordId: link.discordId, username: link.username });
      }
      cursor = page.cursor;
    } while (cursor !== null);
    return { key, checked, wouldLose, unread };
  },
});

/**
 * "Sinkronkan ulang" on a member's page: a holder of `discord.resync` (owners) runs that member's role sync now, even while a retry waits. Returns a
 * message for the page; a member who can't be synced yet is told apart from an error.
 */
export const resync = mutation({
  args: { ownerId: v.string() },
  handler: async (ctx, { ownerId }) => {
    await requirePermission(ctx, "discord.resync");
    const setup = roleSetup(process.env);
    if (!setup.configured) return { started: false, message: setup.problem ?? "Sinkronisasi peran Discord belum disiapkan." };
    const link = await linkOf(ctx, ownerId);
    if (!link) return { started: false, message: "Anggota ini belum menghubungkan Discord." };
    if (link.joinStatus !== "joined") return { started: false, message: "Anggota ini belum masuk server Discord, jadi perannya belum bisa diatur." };
    await requestRoleSync(ctx, link, { now: true });
    return { started: true, message: "Sinkronisasi dimulai. Hasilnya muncul di sini dalam beberapa detik." };
  },
});

/**
 * For the members list: whether the role sync is on, the members whose last sync failed or is being retried (the first
 * five by name, and how many), and removals Discord keeps refusing, with the latest reason. For `members.view`.
 */
export const health = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "members.view");
    const setup = roleSetup(process.env);
    if (!setup.configured) return { ...setup, failing: 0, failingMembers: [], removals: 0, removalError: null };
    const [failing, removals] = await Promise.all([
      ctx.db.query("discordLinks").collect().then((links) => links.filter((link) => link.roleError)),
      ctx.db.query("discordRoleRemovals").collect().then((rows) => rows.filter((row) => row.lastError).sort((a, b) => a.requestedAt - b.requestedAt)),
    ]);
    const members = await Promise.all(failing.map(async (link) => ({
      ownerId: link.ownerId,
      // A Tech League participant who isn't a member goes by their participant profile's name (#630).
      name: (await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", link.ownerId)).unique())?.fullName
        ?? (await ctx.db.query("leagueParticipants").withIndex("by_owner", (q) => q.eq("ownerId", link.ownerId).eq("season", leagueSeason)).unique())?.fullName ?? "Member",
    })));
    return {
      ...setup, failing: failing.length, failingMembers: members.sort((a, b) => a.name.localeCompare(b.name, "id")).slice(0, 5),
      removals: removals.length, removalError: removals.at(-1)?.lastError ?? null,
    };
  },
});
