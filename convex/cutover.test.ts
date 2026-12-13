/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, expect, it, vi } from "vitest";
import * as checks from "./cutoverChecks";
import { internal } from "./_generated/api";
import { deployment, jobsClear, paymentsClear } from "./cutoverChecks";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("cannot qualify an ordinary checkout for cutover with deployment variables", () => {
  vi.stubEnv("CRONS_PAUSED", "true");
  vi.stubEnv("CONVEX_CLOUD_URL", "https://proficient-bandicoot-256.convex.cloud");
  expect(deployment).toThrow(/Unreviewed/);
});

it("requires ordered server clocks, an idle queue, bound evidence and a paused freeze", async () => {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  const state: checks.Deployment = {
    target: "staging", revision: "a".repeat(40), cycle: "b".repeat(64), mode: "holding",
    cronGuard: true, cronsPaused: false, paymentHeld: false,
  };
  vi.spyOn(checks, "deployment").mockReturnValue(state);
  const ctl = internal.cutover;
  const proof = { cycle: state.cycle, evidence: "c".repeat(64) };
  const certify = () => t.mutation(ctl.certify, proof);
  const status = () => t.query(ctl.status, {});
  await expect(t.mutation(ctl.hold, {})).rejects.toThrow(/state/);
  state.paymentHeld = true;
  await t.mutation(ctl.hold, {});
  await expect(t.mutation(ctl.hold, {})).rejects.toThrow(/already/);
  state.mode = "preparing";
  vi.advanceTimersByTime(65 * 60000 - 1);
  await expect(t.mutation(ctl.begin, {})).rejects.toThrow(/held/);
  vi.advanceTimersByTime(1);
  await t.mutation(ctl.begin, {});
  vi.advanceTimersByTime(40 * 60000 - 1);
  await expect(certify()).rejects.toThrow(/Drain/);
  vi.advanceTimersByTime(1);
  await expect(t.mutation(ctl.certify, { ...proof, cycle: "d".repeat(64) })).rejects.toThrow(/Drain/);
  await expect(t.mutation(ctl.certify, { ...proof, evidence: "yes" })).rejects.toThrow(/Drain/);
  await t.run((ctx) => ctx.scheduler.runAfter(5000, internal.memberCounts.rebuild, {}));
  await expect(certify()).rejects.toThrow(/Drain/);
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  await certify();
  expect(await status()).toMatchObject({ drained: true, authFrozen: false, ...proof });
  state.mode = "frozen";
  expect(await status()).toMatchObject({ drained: false, storageFrozen: false });
  state.cronsPaused = true;
  expect(await status()).toMatchObject({ drained: true, storageFrozen: true, authFrozen: true, legacyFrozen: true });
  state.cycle = "f".repeat(64);
  expect(await status()).toMatchObject({ drained: false, evidence: null, heldAt: null });
});

it("waits for future one-offs and replacements, not superseded canceled jobs", async () => {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  const job = await t.run((ctx) => ctx.scheduler.runAfter(86400000, internal.memberCounts.rebuild, {}));
  expect(await t.run(jobsClear)).toBe(false);
  await t.run(async (ctx) => {
    await ctx.scheduler.cancel(job);
    await ctx.scheduler.runAfter(60000, internal.memberCounts.rebuild, {});
  });
  expect(await t.run(jobsClear)).toBe(false);
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await t.run((ctx) => ctx.db.query("memberStats").first())).not.toBeNull();
  expect(await t.run(jobsClear)).toBe(true);
});

it("refuses to remove polling or the webhook with unresolved payments, even past expiry", async () => {
  const t = convexTest(schema, modules);
  const id = await t.run(async (ctx) => {
    const teamId = await ctx.db.insert("leagueTeams", { name: "test", track: "software", season: "2026", code: "test", inviteToken: "test", createdBy: "test", createdAt: 1, updatedAt: 1 });
    return ctx.db.insert("leaguePayments", { teamId, season: "2026", reference: "test", status: "claimed", method: "qris", amount: 1, wave: "early", startedBy: "test", createdAt: 1, updatedAt: 1 });
  });
  expect(await t.run(paymentsClear)).toBe(false);
  await t.run((ctx) => ctx.db.patch(id, { status: "pending", expiresAt: 1 }));
  expect(await t.run(paymentsClear)).toBe(false);
  await t.run((ctx) => ctx.db.patch(id, { status: "paid" }));
  expect(await t.run(paymentsClear)).toBe(true);
  await t.run((ctx) => ctx.db.insert("leaguePaymentEvents", { outcome: "received", paymentTransactionId: "test", receivedAt: 1 }));
  expect(await t.run(paymentsClear)).toBe(false);
});
