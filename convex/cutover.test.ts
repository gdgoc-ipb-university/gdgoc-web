/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import { deployment, idle, paymentsClear } from "./cutoverChecks";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

it("cannot qualify an ordinary checkout for cutover with deployment variables", () => {
  vi.stubEnv("CRONS_PAUSED", "true");
  vi.stubEnv("CONVEX_CLOUD_URL", "https://proficient-bandicoot-256.convex.cloud");
  expect(deployment).toThrow(/Unreviewed/);
});

it("waits for future one-offs and replacements, not superseded canceled jobs", async () => {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  const job = await t.run((ctx) => ctx.scheduler.runAfter(86400000, internal.memberCounts.rebuild, {}));
  expect(await t.run(idle)).toBe(false);
  await t.run(async (ctx) => {
    await ctx.scheduler.cancel(job);
    await ctx.scheduler.runAfter(60000, internal.memberCounts.rebuild, {});
  });
  expect(await t.run(idle)).toBe(false);
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await t.run((ctx) => ctx.db.query("memberStats").first())).not.toBeNull();
  expect(await t.run(idle)).toBe(true);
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
  expect(await t.run(idle)).toBe(false);
});
