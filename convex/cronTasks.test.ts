/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { cronJobs, getFunctionName, type FunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { components, internal } from "./_generated/api";
import schema from "./schema";
import crons from "./crons";
import { reconcilePage, reconcileSpacingMs } from "./discordRoles";
import { requestBoardRebuild } from "./flags";
import { pendingFileLifetime } from "../src/lib/assignment";

const modules = import.meta.glob("./**/*.ts");
function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return t; }
type Test = TestConvex<typeof schema>;
const pending = (t: Test) => t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((job) => job.state.kind === "pending"));
const runs = (t: Test) => t.run((ctx) => ctx.db.query("gameRuns").collect());
const links = (t: Test) => t.run((ctx) => ctx.db.query("discordLinks").collect());
const drain = (t: Test) => t.finishAllScheduledFunctions(vi.runAllTimers);
const pause = () => vi.stubEnv("CRONS_PAUSED", "true");

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 1) });
  vi.stubEnv("CRONS_PAUSED", undefined);
  vi.stubEnv("VOYAGE_API_KEY", undefined);
  vi.stubEnv("NGONLENIN_API_KEY", "ngk_test");
  vi.stubEnv("NGONLENIN_API_URL", "https://ngonlenin.test/api/v1");
  for (const name of ["DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET", "DISCORD_BOT_TOKEN"]) vi.stubEnv(name, "test");
  vi.stubEnv("DISCORD_GUILD_ID", "900000000000000001");
  vi.stubEnv("DISCORD_ROLE_IDS", "member=1570000000000000001");
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ roles: [] })));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

async function oldRuns(t: Test, count = 1) {
  await t.run(async (ctx) => {
    for (let i = 0; i < count; i++) await ctx.db.insert("gameRuns", { ownerId: "old", nonce: `n${i}`, seed: i, issuedAt: 0, endTick: 400, score: 50, week: "2026-09-28", submittedAt: 1 });
  });
}

async function discord(t: Test, count = 1) {
  await t.run((ctx) => ctx.db.insert("discordRoleRemovals", { discordId: "999", requestedAt: 1, attempts: 0 }));
  for (let i = 0; i < count; i++) {
    const user = await t.mutation(components.betterAuth.adapter.create, {
      input: { model: "user", data: { name: "Member", email: `member${i}@example.com`, emailVerified: true, createdAt: 1, updatedAt: 1 } },
    });
    await t.run((ctx) => ctx.db.insert("discordLinks", { ownerId: user._id, discordId: String(1000 + i), linkedAt: 1, joinStatus: "joined", attempts: 0 }));
  }
}

type Seed = (t: Test) => Promise<() => Promise<boolean>>;
function mutation(cron: FunctionReference<"mutation", "internal">, manual: FunctionReference<"mutation", "internal">, seed: Seed) {
  return { name: getFunctionName(cron), run: (t: Test, byHand = false) => t.mutation(byHand ? manual : cron, {}), seed };
}
function action(cron: FunctionReference<"action", "internal">, manual: FunctionReference<"action", "internal">, seed: Seed) {
  return { name: getFunctionName(cron), run: (t: Test, byHand = false) => t.action(byHand ? manual : cron, {}), seed };
}

// Each fixture reports the observable effect of one run. A paused run alone would also pass for a broken fixture.
const cases = [
  mutation(internal.assignments.scheduledCleanupUploads, internal.assignments.cleanupUploads, async (t) => {
    const id = await t.run((ctx) => ctx.storage.store(new Blob(["stray"])));
    vi.setSystemTime(Date.now() + pendingFileLifetime + 1);
    return async () => !(await t.run((ctx) => ctx.db.system.get("_storage", id)));
  }),
  action(internal.flags.scheduledRebuildBoard, internal.flags.rebuildBoard, async (t) =>
    async () => Boolean(await t.run((ctx) => ctx.db.query("flagBoard").first()))),
  mutation(internal.bogorRun.scheduledPruneRuns, internal.bogorRun.pruneRuns, async (t) => {
    await oldRuns(t);
    return async () => (await runs(t)).length === 0;
  }),
  mutation(internal.gogo.scheduledPurge, internal.gogo.purge, async (t) => {
    const id = await t.run((ctx) => ctx.db.insert("gogoAudit", { at: 1, via: "gogo", action: "factDeleted", target: "old" }));
    return async () => !(await t.run((ctx) => ctx.db.get(id)));
  }),
  action(internal.gogoMemory.scheduledDaily, internal.gogoMemory.daily, async (t) => {
    const id = await t.run(async (ctx) => {
      const factId = await ctx.db.insert("gogoFacts", { kind: "fact", text: "", topic: "", source: "member", triggers: [], pinned: false, createdAt: 1, lastUsedAt: 1, version: 1, deletedAt: 2 });
      return ctx.db.insert("gogoFactVectors", { factId, text: "old", embedding: [1] });
    });
    return async () => !(await t.run((ctx) => ctx.db.get(id)));
  }),
  mutation(internal.discordRoles.scheduledReconcile, internal.discordRoles.reconcile, async (t) => {
    await discord(t);
    return async () => (await pending(t)).length === 2;
  }),
  mutation(internal.memberCounts.scheduledRebuild, internal.memberCounts.rebuild, async (t) =>
    async () => Boolean(await t.run((ctx) => ctx.db.query("memberStats").first()))),
  action(internal.ngonlenin.scheduledPoll, internal.ngonlenin.poll, async (t) => {
    await t.run(async (ctx) => {
      const teamId = await ctx.db.insert("leagueTeams", { name: "Team", track: "software", season: "2026", code: "test", inviteToken: "test", createdBy: "member", createdAt: 1, updatedAt: 1 });
      await ctx.db.insert("leaguePayments", { teamId, season: "2026", reference: "test", status: "pending", method: "qris", amount: 1000, wave: "early", paymentTransactionId: "test", expiresAt: Date.now() + 60000, startedBy: "member", createdAt: 1, updatedAt: 1 });
    });
    return async () => vi.mocked(fetch).mock.calls.length === 1;
  }),
];

function checkCoverage(registry: typeof crons.crons) {
  const jobs = Object.values(registry);
  const tested = cases.map(({ name }) => name);
  for (const job of jobs) {
    expect(tested, `missing pause case for ${job.name}`).toContain(job.name);
    expect(job.args).toEqual([{}]);
  }
  expect(jobs.map((job) => job.name).sort()).toEqual(tested.sort());
}

it("exercises every registered cron with its actual arguments", () => checkCoverage(crons.crons));
it("rejects a new cron without a pause case", () => {
  const extra = cronJobs();
  extra.hourly("unguarded", { minuteUTC: 0 }, internal.memberCounts.rebuild);
  expect(() => checkCoverage({ ...crons.crons, ...extra.crons })).toThrow(/memberCounts:rebuild/);
});

describe.each(cases)("$name", ({ seed, run }) => {
  it("skips while paused and runs after the switch is removed", async () => {
    const t = setup(), changed = await seed(t);
    pause();
    await run(t);
    expect(await changed()).toBe(false);
    expect(await pending(t)).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
    vi.stubEnv("CRONS_PAUSED", undefined);
    await run(t);
    expect(await changed()).toBe(true);
  });
  it("still runs by hand while paused", async () => {
    const t = setup(), changed = await seed(t);
    pause();
    await run(t, true);
    expect(await changed()).toBe(true);
  });
});

it.each(["false", "1", "TRUE", "true ", ""])("does not pause for %j", async (value) => {
  const t = setup();
  vi.stubEnv("CRONS_PAUSED", value);
  await t.mutation(internal.memberCounts.scheduledRebuild, {});
  expect(await t.run((ctx) => ctx.db.query("memberStats").first())).not.toBeNull();
});

it("keeps site-triggered Challenge rebuilds running", async () => {
  const t = setup();
  pause();
  await t.run(requestBoardRebuild);
  await drain(t);
  expect(await t.run((ctx) => ctx.db.query("flagBoard").first())).toMatchObject({ players: 0, solves: 0 });
});

it.each([true, false])("checks the next prune batch only for cron origin: %s", async (scheduled) => {
  const t = setup();
  await oldRuns(t, 1001);
  if (!scheduled) pause();
  await t.mutation(scheduled ? internal.bogorRun.scheduledPruneRuns : internal.bogorRun.pruneRuns, {});
  expect(await runs(t)).toHaveLength(1);
  expect(await pending(t)).toHaveLength(1);
  pause();
  await drain(t);
  expect(await runs(t)).toHaveLength(scheduled ? 1 : 0);
});

it.each([true, false])("checks queued Discord pages, syncs and removals only for cron origin: %s", async (scheduled) => {
  const t = setup();
  await discord(t, reconcilePage + 1);
  if (!scheduled) pause();
  await t.mutation(scheduled ? internal.discordRoles.scheduledReconcile : internal.discordRoles.reconcile, {});
  expect((await links(t)).filter((link) => link.roleJobId)).toHaveLength(20);
  pause();
  await drain(t);
  expect(fetch).toHaveBeenCalledTimes(scheduled ? 0 : reconcilePage + 2);
  expect((await links(t)).filter((link) => link.roleJobId || link.rolesSyncedAt)).toHaveLength(scheduled ? reconcilePage : reconcilePage + 1);
  expect(await t.run((ctx) => ctx.db.query("discordRoleRemovals").collect())).toHaveLength(scheduled ? 1 : 0);
});

it.each([true, false])("pauses Discord retries unless also requested manually: %s", async (manual) => {
  const t = setup();
  await discord(t);
  vi.mocked(fetch).mockImplementationOnce(async () => new Response(null, { status: 503 })).mockImplementationOnce(async () => new Response(null, { status: 503 }));
  await t.mutation(internal.discordRoles.scheduledReconcile, {});
  vi.advanceTimersByTime(reconcileSpacingMs);
  await t.finishInProgressScheduledFunctions();
  expect(await pending(t)).toHaveLength(2);
  pause();
  if (manual) await t.mutation(internal.discordRoles.reconcile, {});
  await drain(t);
  expect(fetch).toHaveBeenCalledTimes(manual ? 4 : 2);
});
