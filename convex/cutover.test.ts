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

const ctl = internal.cutover;
const cycle = "b".repeat(64);
const other = "d".repeat(64);
const proof = { cycle, evidence: "c".repeat(64) };
const ingress = { cycle, nonce: "first", ingress: true, upload: false };
const warmup = 105 * 60000;

function fixture() {
  vi.useFakeTimers({ now: 1800000000000 });
  const t = convexTest(schema, modules);
  const state: checks.Deployment = {
    target: "staging", revision: "a".repeat(40), cycle, mode: "holding",
    cronGuard: true, cronsPaused: false, paymentHeld: false,
  };
  vi.spyOn(checks, "deployment").mockReturnValue(state);
  return { t, state, status: () => t.query(ctl.status, {}), begin: () => t.mutation(ctl.begin, {}), certify: () => t.mutation(ctl.certify, proof) };
}

it("warms while writable, closes in observing and certifies without another timer", async () => {
  const { t, state, status, begin, certify } = fixture();
  expect(await status()).toMatchObject({ protocol: 2, mode: "observing", armedAt: null, storageUntil: null, workClear: true });
  const id = await t.mutation(ctl.enter, ingress);
  expect(id).not.toBeNull();
  expect(await t.mutation(ctl.grant, { cycle, kind: "convex" })).toBe(Date.now());
  await t.mutation(ctl.arm, {});
  expect(await status()).toMatchObject({ armedAt: Date.now(), storageUntil: Date.now(), workClear: false });
  await expect(t.mutation(ctl.arm, {})).rejects.toThrow(/already/);
  vi.advanceTimersByTime(warmup - 1);
  await expect(t.mutation(ctl.hold, {})).rejects.toThrow(/state/);
  state.paymentHeld = true;
  await expect(t.mutation(ctl.hold, {})).rejects.toThrow(/warmed/);
  vi.advanceTimersByTime(1);
  await t.mutation(ctl.hold, {});
  await expect(t.mutation(ctl.hold, {})).rejects.toThrow(/already/);
  await expect(begin()).rejects.toThrow(/unsettled/);
  await t.mutation(ctl.leave, { cycle, nonce: ingress.nonce, id: id! });
  const job = await t.run((ctx) => ctx.scheduler.runAfter(86400000, internal.memberCounts.rebuild, {}));
  await expect(begin()).rejects.toThrow(/unsettled/);
  await t.run((ctx) => ctx.scheduler.cancel(job));
  await begin();
  await expect(begin()).rejects.toThrow(/unsettled/);
  expect(await t.mutation(ctl.enter, ingress)).toBeNull();
  const tick = await t.mutation(ctl.enter, { ...ingress, ingress: false, nonce: "tick" });
  state.mode = "preparing";
  expect(await t.mutation(ctl.enter, ingress)).toBeNull();
  await expect(certify()).rejects.toThrow(/Drain/);
  await t.mutation(ctl.leave, { cycle, nonce: "tick", id: tick! });
  await expect(t.mutation(ctl.certify, { ...proof, cycle: other })).rejects.toThrow(/Drain/);
  await expect(t.mutation(ctl.certify, { ...proof, evidence: "yes" })).rejects.toThrow(/Drain/);
  const queued = await t.run((ctx) => ctx.scheduler.runAfter(5000, internal.memberCounts.rebuild, {}));
  await expect(certify()).rejects.toThrow(/Drain/);
  await t.run((ctx) => ctx.scheduler.cancel(queued));
  await certify();
  await expect(certify()).rejects.toThrow(/Drain/);
  expect(await t.mutation(ctl.enter, { ...ingress, ingress: false })).toBeNull();
  expect(await status()).toMatchObject({ drained: true, authFrozen: false, heldAt: Date.now(), closedAt: Date.now(), ...proof });
  state.mode = "frozen";
  expect(await status()).toMatchObject({ drained: false, storageFrozen: false });
  state.cronsPaused = true;
  expect(await status()).toMatchObject({ drained: true, storageFrozen: true, authFrozen: true, legacyFrozen: true });
  state.mode = "live";
  expect(await status()).toMatchObject({ mode: "writable", drained: false, storageFrozen: false, ...proof });
  state.cycle = other;
  expect(await status()).toMatchObject({ drained: false, evidence: null, heldAt: null, armedAt: null });
});

it.each([["convex", 65], ["r2", 8]] as const)("seals the last %s grant across hold", async (kind, minutes) => {
  const { t, state, status, begin } = fixture();
  await t.mutation(ctl.arm, {});
  vi.advanceTimersByTime(warmup);
  const upload = { ...ingress, upload: true };
  const id = await t.mutation(ctl.enter, upload);
  const issued = await t.mutation(ctl.grant, { cycle, kind });
  expect(issued).toBe(Date.now());
  await t.mutation(ctl.grant, { cycle, kind: "r2" });
  state.paymentHeld = true;
  await t.mutation(ctl.hold, {});
  expect(await status()).toMatchObject({ storageUntil: issued + minutes * 60000, workClear: false });
  expect(await t.mutation(ctl.enter, upload)).toBeNull();
  await expect(t.mutation(ctl.grant, { cycle, kind })).rejects.toMatchObject({ data: { code: "CUTOVER" } });
  await t.mutation(ctl.leave, { cycle, nonce: upload.nonce, id: id! });
  vi.advanceTimersByTime(minutes * 60000 - 1);
  await expect(begin()).rejects.toThrow(/unsettled/);
  vi.advanceTimersByTime(1);
  await begin();
  expect(await status()).toMatchObject({ closedAt: Date.now() });
});

it("never clears another request or loses ambiguous work across abort", async () => {
  const { t, state, status, begin } = fixture();
  await t.mutation(ctl.arm, {});
  expect(await t.mutation(ctl.enter, { ...ingress, cycle: other })).toBeNull();
  await expect(t.mutation(ctl.grant, { cycle: other, kind: "r2" })).rejects.toMatchObject({ data: { code: "CUTOVER" } });
  state.paymentHeld = true;
  vi.advanceTimersByTime(warmup);
  await t.mutation(ctl.hold, {});
  const first = (await t.mutation(ctl.enter, ingress))!;
  const second = (await t.mutation(ctl.enter, { ...ingress, nonce: "second" }))!;
  const leave = { cycle, nonce: ingress.nonce, id: first };
  await expect(t.mutation(ctl.leave, { ...leave, id: second })).rejects.toThrow(/lease/);
  await expect(t.mutation(ctl.leave, { ...leave, cycle: other })).rejects.toThrow(/lease/);
  await t.mutation(ctl.leave, leave);
  await expect(t.mutation(ctl.leave, leave)).rejects.toThrow(/lease/);
  vi.advanceTimersByTime(86400000);
  await expect(begin()).rejects.toThrow(/unsettled/);
  state.cycle = other;
  await expect(t.mutation(ctl.arm, {})).rejects.toThrow(/stale/);
  state.cycle = cycle;
  state.mode = "live";
  expect(await status()).toMatchObject({ workClear: false });
  await t.mutation(ctl.leave, { cycle, nonce: "second", id: second });
  expect(await status()).toMatchObject({ workClear: true });
});

it("rejects invalid clocks, bindings and partial proof even when replacing a past cycle", async () => {
  const { t, state, status } = fixture();
  const now = Date.now();
  const row = { protocol: 2 as const, target: state.target, cycle, revision: state.revision, armedAt: now - warmup, storageUntil: now };
  const id = await t.run((ctx) => ctx.db.insert("cutoverControl", row));
  for (const patch of [{ revision: "f".repeat(40) }, { target: "production" }, { armedAt: now + 1 }, { storageUntil: now + 65 * 60000 + 1 },
    { heldAt: now - 1 }, { heldAt: now, closedAt: now - 1 }, { heldAt: now, closedAt: now, evidence: "invalid" }, { evidence: proof.evidence }]) {
    await t.run((ctx) => ctx.db.replace(id, { ...row, ...patch }));
    await expect(status()).rejects.toThrow(/receipt/);
  }
  state.cycle = other;
  await expect(t.mutation(ctl.arm, {})).rejects.toThrow(/receipt/);
  await t.run((ctx) => ctx.db.replace(id, row));
  await t.mutation(ctl.arm, {});
  expect(await status()).toMatchObject({ armedAt: now, cycle: other });
});

it("ignores old successes but blocks on recent pending jobs, including replacements", async () => {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  const old = await t.run((ctx) => ctx.scheduler.runAfter(0, internal.memberCounts.rebuild, {}));
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  vi.advanceTimersByTime(6 * 60 * 60_000 + 1);
  expect(await t.run((ctx) => ctx.db.system.get(old))).toMatchObject({ state: { kind: "success" } });
  expect(await t.run(jobsClear)).toBe(true);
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

it("does not certify a failed one-off after its lease is gone", async () => {
  const { t, state, status, begin, certify } = fixture();
  await t.mutation(ctl.arm, {});
  vi.advanceTimersByTime(warmup);
  state.paymentHeld = true;
  await t.mutation(ctl.hold, {});
  await begin();
  state.mode = "preparing";
  const id = await t.mutation(ctl.enter, { ...ingress, ingress: false });
  await t.mutation(ctl.leave, { cycle, nonce: ingress.nonce, id: id! });
  const job = await t.run((ctx) => ctx.scheduler.runAfter(0, ctl.leave, { cycle, nonce: ingress.nonce, id: id! }));
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  const failed = await t.run((ctx) => ctx.db.system.get(job));
  expect(failed?.state.kind).toBe("failed");
  vi.setSystemTime(failed!._creationTime + 6 * 60 * 60_000 - 1);
  expect(await status()).toMatchObject({ jobsClear: false, workClear: true });
  await expect(certify()).rejects.toThrow(/Drain/);
  vi.advanceTimersByTime(2);
  expect(await t.run(jobsClear)).toBe(true);
});

it("does not ignore unresolved payments until a certified freeze, even past expiry", async () => {
  const { t, state, status, begin, certify } = fixture();
  await t.mutation(ctl.arm, {});
  vi.advanceTimersByTime(warmup);
  state.paymentHeld = true;
  await t.mutation(ctl.hold, {});
  const id = await t.run(async (ctx) => {
    const teamId = await ctx.db.insert("leagueTeams", { name: "test", track: "software", season: "2026", code: "test", inviteToken: "test", createdBy: "test", createdAt: 1, updatedAt: 1 });
    return ctx.db.insert("leaguePayments", { teamId, season: "2026", reference: "test", status: "claimed", method: "qris", amount: 1, wave: "early", startedBy: "test", createdAt: 1, updatedAt: 1 });
  });
  expect(await t.run(paymentsClear)).toBe(false);
  await t.run((ctx) => ctx.db.patch(id, { status: "pending", expiresAt: 1 }));
  await expect(begin()).rejects.toThrow(/unsettled/);
  await t.run((ctx) => ctx.db.patch(id, { status: "paid" }));
  await begin();
  state.mode = "preparing";
  const event = await t.run((ctx) => ctx.db.insert("leaguePaymentEvents", { outcome: "received", paymentTransactionId: "test", receivedAt: 1 }));
  await expect(certify()).rejects.toThrow(/Drain/);
  await t.run((ctx) => ctx.db.patch(event, { outcome: "paid" }));
  await certify();
  await t.run((ctx) => ctx.db.patch(id, { status: "pending" }));
  expect(await status()).toMatchObject({ drained: false, paymentsClear: false });
  state.mode = "frozen";
  state.cronsPaused = true;
  expect(await status()).toMatchObject({ drained: true, paymentsClear: false, storageFrozen: true });
});
