import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { liveFacts } from "./gogoStore";
import { VoyageError, embed, embedBatch, embedText, retryDelaysMs } from "../src/lib/gogo-memory";

// Gogo's community memory searched by meaning (gdgoc-bot#159, #489, docs/GOGO.md): every live fact and rule has a
// voyage-4 vector in gogoFactVectors, kept in step by gogoStore.ts, and the bot searches through the read API.

const voyageKey = () => process.env.VOYAGE_API_KEY?.trim() || null;

/** Up to `limit` live facts without a vector for their text now, with the text to embed. */
export const missing = internalQuery({
  args: { limit: v.number() },
  handler: async (ctx, { limit }): Promise<{ factId: Id<"gogoFacts">; text: string }[]> => {
    const out: { factId: Id<"gogoFacts">; text: string }[] = [];
    for (const fact of await liveFacts(ctx)) {
      const text = embedText(fact);
      const row = await ctx.db.query("gogoFactVectors").withIndex("by_fact", (q) => q.eq("factId", fact._id)).first();
      if (row?.text !== text) out.push({ factId: fact._id, text });
      if (out.length >= limit) break;
    }
    return out;
  },
});

/**
 * Keeps each vector whose fact is still live with the same text; one that changed meanwhile is skipped, and the run its
 * change scheduled embeds it.
 */
export const store = internalMutation({
  args: { vectors: v.array(v.object({ factId: v.id("gogoFacts"), text: v.string(), embedding: v.array(v.float64()) })) },
  handler: async (ctx, { vectors }): Promise<number> => {
    let stored = 0;
    for (const { factId, text, embedding } of vectors) {
      const fact = await ctx.db.get(factId);
      if (!fact || fact.deletedAt !== undefined || embedText(fact) !== text) continue;
      for (const row of await ctx.db.query("gogoFactVectors").withIndex("by_fact", (q) => q.eq("factId", factId)).collect()) await ctx.db.delete(row._id);
      await ctx.db.insert("gogoFactVectors", { factId, text, embedding });
      stored++;
    }
    return stored;
  },
});

/** Removes vectors whose fact was deleted or purged: none should be left, but the daily run makes sure. */
export const dropOrphans = internalMutation({
  args: {},
  handler: async (ctx): Promise<number> => {
    let dropped = 0;
    for (const row of await ctx.db.query("gogoFactVectors").collect()) {
      const fact = await ctx.db.get(row.factId);
      if (!fact || fact.deletedAt !== undefined) {
        await ctx.db.delete(row._id);
        dropped++;
      }
    }
    return dropped;
  },
});

/**
 * Embeds every live fact without a vector, a batch at a time. Without VOYAGE_API_KEY it does nothing; a Voyage error
 * tries again after 1, 5 and 30 minutes, then waits for the daily run. Logs counts and the error's kind, never text.
 */
type EmbedRun = { embedded: number; skipped?: string; failed?: string };

async function embedAll(ctx: ActionCtx, attempt: number): Promise<EmbedRun> {
  const key = voyageKey();
  if (!key) return { embedded: 0, skipped: "VOYAGE_API_KEY is not set" };
  let embedded = 0;
  for (;;) {
    const batch: { factId: Id<"gogoFacts">; text: string }[] = await ctx.runQuery(internal.gogoMemory.missing, { limit: embedBatch });
    if (!batch.length) return { embedded };
    let vectors: number[][];
    try {
      vectors = await embed(batch.map((item) => item.text), "document", key);
    } catch (error) {
      const kind = error instanceof VoyageError ? error.kind : "unknown";
      const delay = retryDelaysMs[attempt];
      console.warn(`gogo memory: embedding failed (${kind}), ${delay === undefined ? "left for the daily run" : `retrying in ${delay / 60_000} min`}`);
      if (delay !== undefined) await ctx.scheduler.runAfter(delay, internal.gogoMemory.embedMissing, { attempt: attempt + 1 });
      return { embedded, failed: kind };
    }
    const stored: number = await ctx.runMutation(internal.gogoMemory.store, { vectors: batch.map((item, i) => ({ ...item, embedding: vectors[i]! })) });
    embedded += stored;
    // A whole batch changed under us: leave the rest to the runs those changes scheduled.
    if (!stored) return { embedded };
  }
}

/** Scheduled by every add and edit (gogoStore.ts), and run once by hand as the backfill. */
export const embedMissing = internalAction({
  args: { attempt: v.optional(v.number()) },
  handler: async (ctx, { attempt = 0 }): Promise<EmbedRun> => embedAll(ctx, attempt),
});

/** The daily run: drops stray vectors, then embeds whatever is still missing. */
export const daily = internalAction({
  args: {},
  handler: async (ctx): Promise<EmbedRun & { dropped: number }> => {
    const dropped: number = await ctx.runMutation(internal.gogoMemory.dropOrphans, {});
    return { dropped, ...(await embedAll(ctx, retryDelaysMs.length)) };
  },
});
