import { v } from "convex/values";
import { internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { deployment, jobsClear, paymentsClear, type Deployment } from "./cutoverChecks";

const minute = 60_000;
const digest = /^[a-f0-9]{64}$/;

async function inspect(ctx: QueryCtx) {
  const release = deployment();
  const row = await ctx.db.query("cutoverControl").unique();
  const receipt = row?.cycle === release.cycle ? row : null;
  if (receipt && (receipt.target !== release.target || receipt.revision !== release.revision)) throw Error("Wrong receipt");
  return { release, row, receipt };
}

function unlocked(release: Deployment, mode: "holding" | "preparing") {
  if (release.mode !== mode || !release.paymentHeld || release.cronsPaused || !release.cronGuard) throw Error("Wrong preparation state");
}

export const hold = internalMutation({ args: {}, handler: async (ctx) => {
  const { release, row, receipt } = await inspect(ctx);
  unlocked(release, "holding");
  if (receipt) throw Error("Cycle already started");
  const { cycle, revision, target } = release;
  if (row) await ctx.db.delete(row._id);
  await ctx.db.insert("cutoverControl", { cycle, revision, target, heldAt: Date.now() });
} });

export const begin = internalMutation({ args: {}, handler: async (ctx) => {
  const { release, receipt } = await inspect(ctx);
  unlocked(release, "preparing");
  if (!receipt || receipt.closedAt !== undefined || Date.now() < receipt.heldAt + 65 * minute || !await paymentsClear(ctx)) throw Error("Not held or unsettled");
  await ctx.db.patch(receipt._id, { closedAt: Date.now() });
} });

// Budget 40 min for actions (including system time), then 65 for capabilities.
// Start the general outage later, but never accept an operator clock.
function elapsed(held: number, closed: number) {
  return Number.isSafeInteger(held) && held > 0 && Number.isSafeInteger(closed) && closed >= held + 65 * minute &&
    Date.now() >= Math.max(held + 105 * minute, closed + 40 * minute);
}

export const certify = internalMutation({
  args: { cycle: v.string(), evidence: v.string() },
  handler: async (ctx, { cycle, evidence }) => {
    const { release, receipt } = await inspect(ctx);
    unlocked(release, "preparing");
    if (!receipt?.closedAt || receipt.evidence !== undefined || cycle !== receipt.cycle || !digest.test(evidence) ||
        !elapsed(receipt.heldAt, receipt.closedAt) || !await jobsClear(ctx) || !await paymentsClear(ctx)) throw Error("Drain not proven");
    await ctx.db.patch(receipt._id, { evidence });
  },
});

export const status = internalQuery({ args: {}, handler: async (ctx) => {
  const { release, receipt } = await inspect(ctx);
  const { heldAt = null, closedAt = null, evidence = null } = receipt ?? {};
  const clear = await paymentsClear(ctx);
  const frozen = release.mode === "frozen";
  // After reverse import, pending payments may belong to PG. The original drain
  // was checked transactionally before the freeze, not against the restored rows.
  const drained = release.cronGuard && release.paymentHeld && (frozen ? release.cronsPaused : release.mode === "preparing" && clear) &&
    heldAt !== null && closedAt !== null && elapsed(heldAt, closedAt) && evidence !== null && digest.test(evidence) && await jobsClear(ctx);
  return { ...release, paymentsClear: clear, heldAt, closedAt, evidence, drained,
    authFrozen: frozen, legacyFrozen: frozen, storageFrozen: frozen && drained };
} });
