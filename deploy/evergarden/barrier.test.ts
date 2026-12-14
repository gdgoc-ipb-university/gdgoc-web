import * as sdk from "convex/server";
import { ConvexError, v } from "convex/values";
import { expect, it, vi } from "vitest";
import { barrier } from "./barrier.mjs";

const builders = ["mutationGeneric", "actionGeneric", "internalMutationGeneric", "internalActionGeneric"] as const;
const cycle = "b".repeat(64);
const overlay = (mode = "holding") => barrier(sdk, ConvexError, mode, cycle);
const root = (row: object | null = { cycle }, scheduledFunctionId: string | null = null, name = "photos:set", componentPath = "") => ({
  meta: { getFunctionMetadata: async () => ({ componentPath, name }), getRequestMetadata: async () => ({ scheduledFunctionId }) },
  db: { query: () => ({ unique: async () => row }) }, scheduler: {},
  storage: { generateUploadUrl: async () => "capability" },
  runMutation: vi.fn(async (fn: string, args: Record<string, unknown>): Promise<unknown> =>
    fn === "cutover:enter" ? args.nonce : fn === "cutover:grant" ? 123 : null),
});
const component = () => root(null, null, "adapter:create", "betterAuth");

it.each(builders)("refuses %s before auth, writes or external calls, including continuations", async (name) => {
  const effect = vi.fn();
  const build = overlay("frozen")[name];
  for (const definition of [effect, { args: { id: v.string() }, handler: effect }]) {
    const fn = build(definition);
    for (const ctx of [root(), component(), root(null, "job")]) {
      await expect(async () => fn._handler(ctx, { id: "x" })).rejects.toMatchObject({ data: { code: "CUTOVER", message: expect.stringMatching(/Muat ulang/) } });
    }
  }
  expect(effect).not.toHaveBeenCalled();
});

it.each(builders)("preparation drains accepted work but denies new public %s calls", async (name) => {
  const fn = overlay("preparing")[name](() => "done");
  const closed = { cycle, closedAt: 42 };
  if (fn.isPublic) await expect(fn._handler(root(closed), {})).rejects.toThrow(/Muat ulang/);
  else expect(await fn._handler(root(closed), {})).toBe("done");
  if (fn.isMutation) expect(await fn._handler(component(), {})).toBe("done");
  const ctx = root(closed, "future"), rpc = ctx.runMutation;
  expect(await fn._handler(ctx, {})).toBe("done");
  if (fn.isAction) expect(rpc).toHaveBeenCalledWith("cutover:enter", expect.objectContaining({ ingress: false }));
});

it.each(["preparing", "frozen"])("refuses HTTP before the registered handler in %s", async (mode) => {
  const effect = vi.fn();
  const route = overlay(mode).httpActionGeneric(effect);
  const res = await route._handler({}, new Request("https://example.test/api/auth/get-session"));
  expect(res.status).toBe(503);
  expect(await res.text()).toMatch(/Muat ulang/);
  expect(effect).not.toHaveBeenCalled();
});

it("closes even exceptional public writes at begin and delayed internal writes at proof", async () => {
  const effect = vi.fn(() => true);
  const stop = overlay().mutationGeneric(effect);
  expect(await stop._handler(root({ cycle: "old", evidence: "old" }), {})).toBe(true);
  const closed = { cycle, closedAt: 42 };
  await expect(stop._handler(root(closed), {})).rejects.toThrow(/Muat ulang/);
  for (const mode of ["holding", "preparing"]) {
    const cron = overlay(mode).internalMutationGeneric(effect);
    await expect(cron._handler(root({ ...closed, evidence: "sealed" }), {})).rejects.toThrow(/Muat ulang/);
  }
  expect(effect).toHaveBeenCalledTimes(1);
});

it.each(["bogorRun:scheduledPruneRuns", "discordRoles.js:scheduledReconcile"])("skips only fresh ticks of %s after begin", async (name) => {
  const effect = vi.fn(() => true);
  const fn = overlay().internalMutationGeneric(effect);
  const closed = { cycle, closedAt: 42 };
  expect(await fn._handler(root({ cycle }, null, name), {})).toBe(true);
  expect(await fn._handler(root(closed, null, name), {})).toBeNull();
  expect(await fn._handler(root(closed, "job", name), {})).toBe(true);
  expect(effect).toHaveBeenCalledTimes(2);
});

it("admits cron actions as new ingress, skips only explicit refusal and retains ambiguous work", async () => {
  const tick = () => root({ cycle }, null, "ngonlenin:scheduledPoll");
  const effect = vi.fn(() => { throw new ConvexError("ambiguous"); });
  const fn = overlay().internalActionGeneric(effect);
  const closed = tick(), lost = tick(), active = tick(), rpc = active.runMutation;
  closed.runMutation.mockResolvedValueOnce(null);
  lost.runMutation.mockResolvedValueOnce(undefined);
  expect(await fn._handler(closed, {})).toBeNull();
  await expect(fn._handler(lost, {})).rejects.toThrow(/Muat ulang/);
  expect(effect).not.toHaveBeenCalled();
  await expect(fn._handler(active, {})).rejects.toThrow(/ambiguous/);
  expect(rpc).toHaveBeenCalledExactlyOnceWith("cutover:enter", expect.objectContaining({ ingress: true }));
});

it.each(["mutationGeneric", "actionGeneric"] as const)("grants only after generation, before %s returns", async (builder) => {
  const ctx = root(null), rpc = ctx.runMutation;
  const generate = vi.spyOn(ctx.storage, "generateUploadUrl");
  const issue = overlay()[builder]((c: typeof ctx) => c.storage.generateUploadUrl());
  expect(await issue._handler(ctx, {})).toBe("capability");
  const grant = rpc.mock.calls.findIndex(([name]) => name === "cutover:grant");
  expect(rpc.mock.calls[grant]).toEqual(["cutover:grant", { cycle, kind: "convex" }]);
  expect(generate.mock.invocationCallOrder[0]).toBeLessThan(rpc.mock.invocationCallOrder[grant]);
  const late = root();
  late.storage.generateUploadUrl = async () => {
    rpc.mockRejectedValueOnce(new ConvexError("held"));
    return "too late";
  };
  late.runMutation = rpc;
  await expect(issue._handler(late, {})).rejects.toThrow(/held/);
});

it.each(["leagueDocuments", "leagueUploads.js", "leagueWithdrawals"])("refuses held %s requests before claim", async (file) => {
  const ctx = root(null, null, `${file}:request`), effect = vi.fn();
  ctx.runMutation.mockResolvedValueOnce(null);
  await expect(overlay().actionGeneric(effect)._handler(ctx, {})).rejects.toThrow(/Muat ulang/);
  expect(ctx.runMutation).toHaveBeenCalledExactlyOnceWith("cutover:enter", expect.objectContaining({ cycle, ingress: true, upload: true }));
  expect(effect).not.toHaveBeenCalled();
});

it.each([null, undefined, "", 1, false])("does not start work on invalid admission %s", async (id) => {
  const effect = vi.fn();
  const ctx = root();
  ctx.runMutation.mockResolvedValue(id);
  await expect(overlay().internalActionGeneric(effect)._handler(ctx, {})).rejects.toThrow(/Muat ulang/);
  expect((await overlay().httpActionGeneric(effect)._handler(ctx, {})).status).toBe(503);
  expect(effect).not.toHaveBeenCalled();
});

it("does not run a stale holding handler while admission is pending or after closure wins", async () => {
  const effect = vi.fn(), admission = Promise.withResolvers<null>();
  const ctx = root();
  ctx.runMutation.mockReturnValueOnce(admission.promise);
  const pending = overlay().httpActionGeneric(effect)._handler(ctx, {});
  expect(ctx.runMutation).toHaveBeenCalledWith("cutover:enter", expect.objectContaining({ ingress: true }));
  expect(effect).not.toHaveBeenCalled();
  admission.resolve(null);
  expect((await pending).status).toBe(503);
  expect(effect).not.toHaveBeenCalled();
});

it("does not let a component create independent work or upload rights", async () => {
  const { mutationGeneric, actionGeneric } = overlay();
  const effect = vi.fn();
  await expect(actionGeneric(effect)._handler(component(), {})).rejects.toThrow(/Muat ulang/);
  expect(effect).not.toHaveBeenCalled();
  const ctx = component();
  await expect(mutationGeneric((c: typeof ctx) => c.storage.generateUploadUrl())._handler(ctx, {})).rejects.toThrow(/Muat ulang/);
  await expect(mutationGeneric((c: { scheduler: { runAfter(): void } }) => c.scheduler.runAfter())._handler(component(), {})).rejects.toThrow(/Muat ulang/);
});

it("keeps overlapping auth leases distinct; a 4xx completes, a 5xx does not prove completion", async () => {
  const a = root(), b = root(), rpcA = a.runMutation, rpcB = b.runMutation;
  const first = Promise.withResolvers<Response>();
  const route = overlay().httpActionGeneric((ctx: typeof a) => ctx === a ? first.promise : new Response(null, { status: 401 }));
  const pending = route._handler(a, {});
  expect((await route._handler(b, {})).status).toBe(401);
  const { nonce } = rpcB.mock.calls[0][1];
  expect(nonce).not.toBe(rpcA.mock.calls[0][1].nonce);
  expect(rpcB).toHaveBeenLastCalledWith("cutover:leave", { cycle, id: nonce, nonce });
  first.resolve(new Response(null, { status: 500 }));
  await pending;
  expect(rpcA).toHaveBeenCalledTimes(1);
});

it("releases validation denials but not a lost mutation acknowledgement or an unexpected exception", async () => {
  const validation = new ConvexError({ code: "FORBIDDEN" });
  for (const error of [validation, Error("lost")]) {
    const ctx = root(), rpc = ctx.runMutation;
    rpc.mockResolvedValueOnce("id").mockRejectedValueOnce(error);
    const fn = overlay().actionGeneric(async (c: typeof ctx) => {
      try { await c.runMutation("write", {}); } catch { throw validation; }
    });
    await expect(fn._handler(ctx, {})).rejects.toBe(validation);
    expect(rpc.mock.calls.some(([name]) => name === "cutover:leave")).toBe(error === validation);
  }
  const ctx = root(), rpc = ctx.runMutation;
  await expect(overlay().internalActionGeneric(() => { throw Error("unknown"); })._handler(ctx, {})).rejects.toThrow("unknown");
  expect(rpc).toHaveBeenCalledTimes(1);
});

it("acknowledges a local validation refusal before propagating it", async () => {
  const ctx = root(), rpc = ctx.runMutation;
  const denied = new ConvexError({ code: "UNAUTHENTICATED" });
  const fn = overlay().actionGeneric(() => { throw denied; });
  await expect(fn._handler(ctx, {})).rejects.toBe(denied);
  expect(rpc).toHaveBeenLastCalledWith("cutover:leave", expect.objectContaining({ cycle }));
});

it.each(["enter", "leave"])("never guesses or retries after a lost %s reply", async (step) => {
  const ctx = root(), rpc = ctx.runMutation, effect = vi.fn(() => "done");
  if (step === "leave") rpc.mockResolvedValueOnce("id");
  rpc.mockRejectedValueOnce(Error("lost reply"));
  await expect(overlay().actionGeneric(effect)._handler(ctx, {})).rejects.toThrow("lost reply");
  expect(effect).toHaveBeenCalledTimes(step === "leave" ? 1 : 0);
  expect(rpc).toHaveBeenCalledTimes(step === "leave" ? 2 : 1);
});

it("does not return success or retry when leave is unconfirmed", async () => {
  const ctx = root(), rpc = ctx.runMutation;
  rpc.mockResolvedValueOnce("id").mockResolvedValueOnce(undefined);
  await expect(overlay().actionGeneric(() => true)._handler(ctx, {})).rejects.toThrow(/Muat ulang/);
  expect(rpc).toHaveBeenCalledTimes(2);
});
