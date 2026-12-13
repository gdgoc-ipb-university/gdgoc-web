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
