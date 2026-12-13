// Private build overlay for the pinned convex/server registration module. The same
// builders serve generated code, direct imports, Better Auth and its component.
export function barrier(sdk, ConvexError, mode, cycle) {
  if (!["holding", "preparing", "frozen"].includes(mode) || !/^[a-f0-9]{64}$/.test(cycle)) throw Error("Unknown barrier");
  const message = "Pemeliharaan berlangsung. Muat ulang halaman dan coba lagi nanti.";
  function refuse() { throw new ConvexError({ code: "CUTOVER", message }); }
  const seal = (fn) => Object.assign(fn, { cutoverBarrier: mode });
  const unavailable = () => new Response(message, { status: 503, headers: { "Cache-Control": "no-store" } });

  function uploads(ctx, component = false) {
    const generate = ctx.storage.generateUploadUrl;
    ctx.storage.generateUploadUrl = component || mode !== "holding" ? refuse : async () => {
      const url = await generate();
      const at = await ctx.runMutation("cutover:grant", { cycle, kind: "convex" });
      if (!Number.isSafeInteger(at) || at <= 0) refuse();
      return url;
    };
  }

  async function leased(ctx, args, handler, source, upload = false) {
    const nonce = crypto.randomUUID(), { runMutation } = ctx;
    const id = await runMutation("cutover:enter", { cycle, ingress: source !== "work", upload, nonce });
    if (source === "tick" && id === null) return null;
    const http = source === "http";
    if (typeof id !== "string" || !id.trim()) return http ? unavailable() : refuse();

    // An action can catch a lost acknowledgement or return with a write still in
    // flight. Only a mutation's explicit ConvexError confirms a rollback.
    let pending = 0;
    function track(owner, key) {
      const call = owner[key];
      owner[key] = async (...args) => {
        pending++;
        try {
          const result = await call(...args);
          pending--;
          return result;
        } catch (error) {
          if (key === "runMutation" && error instanceof ConvexError) pending--;
          throw error;
        }
      };
    }
    track(ctx, "runMutation");
    track(ctx, "runAction");
    for (const key of ["runAfter", "runAt", "cancel"]) track(ctx.scheduler, key);
    for (const key of ["store", "delete"]) track(ctx.storage, key);
    uploads(ctx);
    let complete = false;
    try {
      const result = await handler(ctx, args);
      complete = !http || (result instanceof Response && result.status >= 200 && result.status < 500);
      return result;
    } catch (error) {
      // Audited public actions only write through Convex. Validation and
      // permission denials are definitive; unknown failures stay on the ledger.
      complete = source === "public" && error instanceof ConvexError;
      throw error;
    } finally {
      if (complete && !pending && await runMutation("cutover:leave", { cycle, id, nonce }) !== null) refuse();
    }
  }

  function guard(build, internal = false, action = false) {
    return (definition) => {
      const { handler, ...validators } = typeof definition === "function" ? { handler: definition } : definition;
      const guarded = mode === "frozen" ? refuse : async (ctx, args) => {
        const { componentPath, name } = await ctx.meta.getFunctionMetadata();
        if (typeof componentPath !== "string") refuse();
        if (componentPath) {
          // Auth mutations execute under the caller's transaction or lease.
          if (action) refuse();
          ctx.scheduler = { runAfter: refuse, runAt: refuse, cancel: refuse };
          uploads(ctx, true);
        } else {
          // The builder checks these entries against the actual cron registry.
          // Prune and Discord continuations reuse the tick's function name;
          // only a fresh tick lacks a scheduled-function ID.
          if (typeof name !== "string" || !/^[\w-]+(?:\.js)?:[\w$]+$/.test(name)) refuse();
          const cron = internal && /:scheduled[A-Z]/.test(name);
          const job = internal && !cron ? null : (await ctx.meta.getRequestMetadata()).scheduledFunctionId;
          if (job !== null && (typeof job !== "string" || !job)) refuse();
          const tick = cron && !job, ingress = !internal && !job;
          if (mode === "preparing" && ingress) refuse();
          if (action) {
            const upload = !internal && /^league(?:Documents|Uploads|Withdrawals)(?:\.js)?:request$/.test(name);
            return leased(ctx, args, handler, tick ? "tick" : ingress ? "public" : "work", upload);
          }
          // Admission itself checks the installed mode and receipt, including
          // after proof. A late action must get null, not run its handler.
          if (internal && /^cutover(?:\.js)?:enter$/.test(name)) return handler(ctx, args);
          // Include this read in every root transaction, including viewAs.stop,
          // delayed cron mutations and continuations racing certification.
          const row = await ctx.db.query("cutoverControl").unique();
          if (mode === "preparing" && (row?.cycle !== cycle || !row.closedAt)) refuse();
          if (row?.cycle === cycle) {
            if (tick && row.closedAt !== undefined) return null;
            if (row.evidence !== undefined || (ingress && row.closedAt !== undefined)) refuse();
          }
          uploads(ctx);
        }
        return handler(ctx, args);
      };
      return seal(build({ ...validators, handler: guarded }));
    };
  }
  return {
    mutationGeneric: guard(sdk.mutationGeneric), actionGeneric: guard(sdk.actionGeneric, false, true),
    internalMutationGeneric: guard(sdk.internalMutationGeneric, true),
    internalActionGeneric: guard(sdk.internalActionGeneric, true, true),
    httpActionGeneric(handler) {
      if (typeof handler !== "function") throw Error("Unsupported HTTP registration");
      return seal(sdk.httpActionGeneric(mode === "holding"
        ? (ctx, request) => leased(ctx, request, handler, "http") : unavailable));
    },
  };
}
