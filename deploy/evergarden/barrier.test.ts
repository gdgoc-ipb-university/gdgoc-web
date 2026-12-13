import * as sdk from "convex/server";
import { ConvexError, v } from "convex/values";
import { expect, it, vi } from "vitest";
import { barrier } from "./barrier.mjs";

const builders = ["mutationGeneric", "actionGeneric", "internalMutationGeneric", "internalActionGeneric"] as const;
const root = (componentPath = "", scheduledFunctionId: string | null = null) => ({ meta: {
  getFunctionMetadata: async () => ({ componentPath }), getRequestMetadata: async () => ({ scheduledFunctionId }),
} });

it.each(builders)("refuses %s before auth, writes or external calls, including continuations", async (name) => {
  const effect = vi.fn();
  const build = barrier(sdk, ConvexError, "frozen")[name];
  for (const definition of [effect, { args: { id: v.string() }, handler: effect }]) {
    const fn = build(definition);
    for (const ctx of [root(), root("betterAuth"), root("", "job")]) {
      await expect(async () => fn._handler(ctx, { id: "x" })).rejects.toMatchObject({ data: { code: "CUTOVER", message: expect.stringMatching(/Muat ulang/) } });
    }
  }
  expect(effect).not.toHaveBeenCalled();
});

it.each(builders)("preparation drains accepted work but denies new public %s calls", async (name) => {
  const fn = barrier(sdk, ConvexError, "preparing")[name](() => "done");
  if (fn.isPublic) await expect(fn._handler(root(), {})).rejects.toThrow(/Muat ulang/);
  else expect(await fn._handler(root(), {})).toBe("done");
  expect(await fn._handler(root("betterAuth"), {})).toBe("done");
  expect(await fn._handler(root("", "future"), {})).toBe("done");
});

it.each(["preparing", "frozen"])("refuses HTTP before the registered handler in %s", async (mode) => {
  const effect = vi.fn();
  const route = barrier(sdk, ConvexError, mode).httpActionGeneric(effect);
  const res = await route._handler({}, new Request("https://example.test/api/auth/get-session"));
  expect(res.status).toBe(503);
  expect(await res.text()).toMatch(/Muat ulang/);
  expect(effect).not.toHaveBeenCalled();
});
