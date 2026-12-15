import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { deployment, jobsClear, paymentsClear, type Deployment } from "./cutoverChecks";

const minute = 60_000;
const digest = /^[a-f0-9]{64}$/;

async function inspect(ctx: QueryCtx) {
  const release = deployment();
  const row = await ctx.db.query("cutoverControl").unique();
  const receipt = row?.cycle === release.cycle ? row : null;
  // Validate even a previous cycle before treating this deployment as unarmed.
  if (row) {
    const { armedAt, storageUntil, heldAt, closedAt, evidence } = row;
    const now = Date.now();
    if (row.protocol !== 2 || row.target !== release.target || !digest.test(row.cycle) ||
        !/^[a-f0-9]{40}$/.test(row.revision) || (receipt && row.revision !== release.revision) ||
        !Number.isSafeInteger(armedAt) || armedAt <= 0 || armedAt > now ||
        !Number.isSafeInteger(storageUntil) || storageUntil < armedAt || storageUntil > (heldAt ?? now) + 65 * minute ||
        (heldAt !== undefined && (!Number.isSafeInteger(heldAt) || heldAt < armedAt + 105 * minute || heldAt > now)) ||
        (closedAt !== undefined && (!Number.isSafeInteger(closedAt) || heldAt === undefined ||
          closedAt < Math.max(heldAt, storageUntil) || closedAt > now)) ||
        (evidence !== undefined && (closedAt === undefined || !digest.test(evidence)))) throw Error("Invalid cutover receipt");
  }
  return { release, row, receipt };
}

// Insertion and closure conflict transactionally. A lost reply or failed leave
// keeps the individual request visible; neither time nor rollback clears it.
export const enter = internalMutation({
  args: { cycle: v.string(), nonce: v.string(), ingress: v.boolean(), upload: v.boolean() },
  handler: async (ctx, { cycle, nonce, ingress, upload }) => {
    const { release, receipt } = await inspect(ctx);
    if (release.mode !== "holding" && !(release.mode === "preparing" && receipt?.closedAt)) return null;
    if (!nonce || cycle !== release.cycle || receipt?.evidence || (upload && receipt?.heldAt) || (ingress && receipt?.closedAt)) return null;
    return ctx.db.insert("cutoverWork", { cycle, nonce });
  },
});

export const leave = internalMutation({
  args: { cycle: v.string(), nonce: v.string(), id: v.id("cutoverWork") },
  handler: async (ctx, { cycle, nonce, id }) => {
    const { release } = await inspect(ctx);
    const work = await ctx.db.get(id);
    if (release.mode === "frozen" || cycle !== release.cycle || work?.cycle !== cycle || work.nonce !== nonce) throw Error("Wrong lease");
    await ctx.db.delete(id);
    return null;
  },
});

export const grant = internalMutation({
  args: { cycle: v.string(), kind: v.union(v.literal("convex"), v.literal("r2")) },
  handler: async (ctx, { cycle, kind }) => {
    const { release, receipt } = await inspect(ctx);
    if (release.mode !== "holding" || cycle !== release.cycle || receipt?.heldAt) {
      throw new ConvexError({ code: "CUTOVER", message: "Unggahan dijeda. Muat ulang halaman nanti." });
    }
    const now = Date.now();
    const storageUntil = now + (kind === "convex" ? 65 : 5 + 3) * minute;
    if (receipt && storageUntil > receipt.storageUntil) await ctx.db.patch(receipt._id, { storageUntil });
    return now;
  },
});

function unlocked(release: Deployment, mode: "holding" | "preparing", requireHold = true) {
  if (release.mode !== mode || (requireHold && !release.paymentHeld) || release.cronsPaused || !release.cronGuard) throw Error("Wrong preparation state");
}

export const arm = internalMutation({ args: {}, handler: async (ctx) => {
  const { release, row, receipt } = await inspect(ctx);
  unlocked(release, "holding", false);
  const { cycle, revision, target } = release;
  if (receipt || await ctx.db.query("cutoverWork").filter((q) => q.neq(q.field("cycle"), cycle)).first()) throw Error("Cycle already started or stale work");
  const armedAt = Date.now();
  if (row) await ctx.db.delete(row._id);
  await ctx.db.insert("cutoverControl", { protocol: 2, cycle, revision, target, armedAt, storageUntil: armedAt });
} });

// Cover pre-instrumentation actions (40 min) and their last possible grants (65).
export const hold = internalMutation({ args: {}, handler: async (ctx) => {
  const { release, receipt } = await inspect(ctx);
  unlocked(release, "holding");
  if (!receipt || receipt.heldAt || Date.now() < receipt.armedAt + 105 * minute) throw Error("Not warmed or already held");
  await ctx.db.patch(receipt._id, { heldAt: Date.now() });
} });

type Clearance = { workClear: boolean; jobsClear: boolean; paymentsClear: boolean };

async function clearance(ctx: QueryCtx): Promise<Clearance> {
  return { workClear: !await ctx.db.query("cutoverWork").first(), jobsClear: await jobsClear(ctx), paymentsClear: await paymentsClear(ctx) };
}

function idle(clear: Clearance) {
  return clear.workClear && clear.jobsClear && clear.paymentsClear;
}

export const begin = internalMutation({ args: {}, handler: async (ctx) => {
  const { release, receipt } = await inspect(ctx);
  unlocked(release, "holding");
  if (!receipt?.heldAt || receipt.closedAt || Date.now() < receipt.storageUntil || !idle(await clearance(ctx))) throw Error("Not held or unsettled");
  await ctx.db.patch(receipt._id, { closedAt: Date.now() });
} });

export const certify = internalMutation({
  args: { cycle: v.string(), evidence: v.string() },
  handler: async (ctx, { cycle, evidence }) => {
    const { release, receipt } = await inspect(ctx);
    unlocked(release, "preparing");
    if (!receipt?.closedAt || receipt.evidence !== undefined || cycle !== receipt.cycle || !digest.test(evidence) ||
        !idle(await clearance(ctx))) throw Error("Drain not proven");
    await ctx.db.patch(receipt._id, { evidence });
  },
});

export const status = internalQuery({ args: {}, handler: async (ctx) => {
  const { release, receipt } = await inspect(ctx);
  const { armedAt = null, storageUntil = null, heldAt = null, closedAt = null, evidence = null } = receipt ?? {};
  const clear = await clearance(ctx);
  const mode = release.mode === "live" ? "writable" : release.mode === "holding" ? "observing" : release.mode;
  const frozen = release.mode === "frozen";
  // After reverse import, pending payments may belong to PG. The original drain
  // was checked transactionally before the freeze, not against the restored rows.
  const drained = release.cronGuard && release.paymentHeld && evidence !== null &&
    (frozen ? release.cronsPaused && clear.jobsClear && clear.workClear : mode === "preparing" && idle(clear));
  return { ...release, mode, protocol: 2, ...clear, armedAt, storageUntil, heldAt, closedAt, evidence, drained,
    authFrozen: frozen, legacyFrozen: frozen, storageFrozen: frozen && drained };
} });
