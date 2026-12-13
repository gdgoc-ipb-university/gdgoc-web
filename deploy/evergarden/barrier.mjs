// Private build overlay for the pinned convex/server registration module. The same
// builders serve generated code, direct imports, Better Auth and its component.
export function barrier(sdk, ConvexError, mode) {
  if (mode !== "preparing" && mode !== "frozen") throw Error("Unknown barrier");
  const message = "Pemeliharaan berlangsung. Muat ulang halaman dan coba lagi nanti.";
  function refuse() { throw new ConvexError({ code: "CUTOVER", message }); }
  const seal = (fn) => Object.assign(fn, { cutoverBarrier: mode });
  function guard(build, internal = false) {
    if (internal && mode === "preparing") return build;
    return (definition) => {
      const { handler, ...validators } = typeof definition === "function" ? { handler: definition } : definition;
      // An already accepted auth request can still finish in its component during drain.
      const closed = mode === "frozen" ? refuse : async (ctx, args) => {
        const { componentPath } = await ctx.meta.getFunctionMetadata();
        if (typeof componentPath !== "string") refuse();
        if (!componentPath && !(await ctx.meta.getRequestMetadata()).scheduledFunctionId) refuse();
        return handler(ctx, args);
      };
      return seal(build({ ...validators, handler: closed }));
    };
  }
  return {
    mutationGeneric: guard(sdk.mutationGeneric), actionGeneric: guard(sdk.actionGeneric),
    internalMutationGeneric: guard(sdk.internalMutationGeneric, true),
    internalActionGeneric: guard(sdk.internalActionGeneric, true),
    httpActionGeneric(handler) {
      if (typeof handler !== "function") throw Error("Unsupported HTTP registration");
      return seal(sdk.httpActionGeneric(() => new Response(message, {
        status: 503, headers: { "Cache-Control": "no-store" },
      })));
    },
  };
}
