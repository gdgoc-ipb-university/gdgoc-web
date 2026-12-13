import { v } from "convex/values";
import { httpAction, internalAction, internalMutation, internalQuery, type ActionCtx } from "./_generated/server";
import { scheduled } from "./cronTasks";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { admitRead, reply } from "./botApi";
import { liveFacts } from "./gogoStore";
import {
  VoyageError, candidates, embed, embedBatch, embedText, fuse, meaningFloor, parseSearch, retryDelaysMs, searchBodyLimit, wordsQuery,
} from "../src/lib/gogo-memory";

// Gogo's community memory searched by meaning (gdgoc-bot#159, #489, docs/GOGO.md): every live fact and rule has a
// voyage-4 vector in gogoFactVectors, kept in step by gogoStore.ts, and the bot searches through the read API.

export const searchPath = "/bot/v1/memory/search";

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
async function dailyRun(ctx: ActionCtx): Promise<EmbedRun & { dropped: number }> {
  const dropped: number = await ctx.runMutation(internal.gogoMemory.dropOrphans, {});
  return { dropped, ...(await embedAll(ctx, retryDelaysMs.length)) };
}
export const daily = internalAction({ args: {}, handler: dailyRun });
export const scheduledDaily = internalAction({ args: {}, handler: scheduled(dailyRun) });

/** A match as the bot gets it, field by field: never the teacher's Discord id, the bot's ref or who added it. */
function matchView(fact: Doc<"gogoFacts">, score: number | null, match: "meaning" | "words" | "both") {
  return {
    id: fact._id as string, kind: fact.kind, topic: fact.topic, text: fact.text, triggers: [...fact.triggers], source: fact.source, pinned: fact.pinned,
    score: score === null ? null : Math.round(score * 1000) / 1000, match,
  };
}
export type MatchView = ReturnType<typeof matchView>;

/** The live facts behind the vector matches, merged with the best matches by words, best first. */
export const resolve = internalQuery({
  args: { meaning: v.array(v.object({ id: v.id("gogoFactVectors"), score: v.number() })), query: v.string(), limit: v.number() },
  handler: async (ctx, { meaning, query, limit }): Promise<MatchView[]> => {
    const facts = new Map<string, Doc<"gogoFacts">>();
    const byMeaning: { id: string; score: number }[] = [];
    for (const { id, score } of meaning) {
      const row = await ctx.db.get(id);
      const fact = row && await ctx.db.get(row.factId);
      // A vector whose fact changed since the search is stale: the fact is still found by its words.
      if (!row || !fact || fact.deletedAt !== undefined || embedText(fact) !== row.text) continue;
      facts.set(fact._id, fact);
      byMeaning.push({ id: fact._id, score });
    }
    const byWords: string[] = [];
    for (const fact of await ctx.db.query("gogoFacts").withSearchIndex("search_text", (q) => q.search("text", wordsQuery(query))).take(candidates)) {
      if (fact.deletedAt !== undefined) continue;
      facts.set(fact._id, fact);
      byWords.push(fact._id);
    }
    return fuse(byMeaning, byWords, limit).map(({ id, score, match }) => matchView(facts.get(id)!, score, match));
  },
});

/**
 * POST /bot/v1/memory/search with the read key (docs/BOT_API.md): `{ "query": "…", "limit": 5 }` in the body. Matches by
 * meaning when Voyage answers, by words always; `meaning` says whether the first worked. Logs no query text.
 */
export const search = httpAction(async (ctx, request) => {
  const refused = await admitRead(ctx, request);
  if (refused) return refused;
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > searchBodyLimit) return reply(413, { error: "too_large", message: `the body must be at most ${searchBodyLimit} bytes` });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400, { error: "bad_request", message: "the body must be JSON" });
  }
  const parsed = parseSearch(body);
  if (typeof parsed === "string") return reply(400, { error: "bad_request", message: parsed });

  const key = voyageKey();
  let meaning: { id: Id<"gogoFactVectors">; score: number }[] = [];
  let byMeaning = false;
  if (key) {
    try {
      const [vector] = await embed([parsed.query], "query", key);
      const hits = await ctx.vectorSearch("gogoFactVectors", "by_embedding", { vector: vector!, limit: candidates });
      meaning = hits.filter((hit) => hit._score >= meaningFloor).map((hit) => ({ id: hit._id, score: hit._score }));
      byMeaning = true;
    } catch (error) {
      console.warn(`gogo memory: search by meaning failed (${error instanceof VoyageError ? error.kind : "unknown"}), words only`);
    }
  }
  const matches: MatchView[] = await ctx.runQuery(internal.gogoMemory.resolve, { meaning, query: parsed.query, limit: parsed.limit });
  return reply(200, { matches, meaning: byMeaning, serverTime: Date.now() });
});
