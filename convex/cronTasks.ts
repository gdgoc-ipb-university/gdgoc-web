// Read on each invocation, including each later batch or page. Never gate a manual or site-triggered run (#643).
export function skipCron() {
  if (process.env.CRONS_PAUSED !== "true") return false;
  console.log("skipped: CRONS_PAUSED is true");
  return true;
}

/** The cron and its manual entry share a handler, not a second Convex call. */
export function scheduled<Ctx>(run: (ctx: Ctx) => Promise<unknown>) {
  return async (ctx: Ctx): Promise<void> => {
    if (!skipCron()) await run(ctx);
  };
}
