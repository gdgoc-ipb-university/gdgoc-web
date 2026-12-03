/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { MutationCtx } from "./_generated/server";
import schema from "./schema";
import { deleteFact, insertFact, updateFact } from "./gogoStore";
import { dimensions, embedText, voyageUrl } from "../src/lib/gogo-memory";
import type { Fact } from "../src/lib/gogo";

const modules = import.meta.glob("./**/*.ts");
const teacherId = "123456789012345678";

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return t; }
type T = ReturnType<typeof setup>;

/** Words that stand for one meaning each, so the fake Voyage puts paraphrases on the same axis. */
const meanings = [["jumat", "weekly", "mingguan", "ngoding bareng"], ["tim", "partner", "teammate"], ["imphnen", "malas"]];
const vectorFor = (text: string) => {
  const axis = meanings.findIndex((words) => words.some((word) => text.toLowerCase().includes(word)));
  return Array.from({ length: dimensions }, (_, i) => (i === (axis < 0 ? dimensions - 1 : axis) ? 1 : 0));
};

/** A fake Voyage that records what it was sent; `down` makes it answer 503. */
function voyage() {
  const fake = { down: false, calls: [] as { url: string; body: { input: string[]; input_type: string } }[] };
  vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL, init: RequestInit = {}) => {
    const body = JSON.parse(String(init.body));
    fake.calls.push({ url: String(url), body });
    if (fake.down) return new Response("down", { status: 503 });
    return Response.json({ data: body.input.map((text: string, index: number) => ({ index, embedding: vectorFor(text) })) });
  }));
  return fake;
}

const plain = (text: string, topic = "acara"): Fact => ({ kind: "fact", text, topic, source: "member", teacherId: null, triggers: [] });
const rule: Fact = { kind: "rule", text: "Kalau ada yang bilang imphnen, jawab: enggan ngoding", topic: "lelucon", source: "trusted", teacherId, triggers: ["imphnen"] };
const times = { pinned: false, createdAt: 1, lastUsedAt: 2 };

const add = (t: T, ...facts: Fact[]) => t.run((ctx) => Promise.all(facts.map(async (fact) => (await insertFact(ctx as MutationCtx, fact, times)).id)));
const vectors = (t: T) => t.run((ctx) => ctx.db.query("gogoFactVectors").collect());
const scheduled = (t: T) => t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
const runScheduled = (t: T) => t.finishAllScheduledFunctions(vi.runAllTimers);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("VOYAGE_API_KEY", "voyage-key");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("keeping vectors in step with the facts", () => {
  it("embeds a new fact as a document, re-embeds it when its text changes, and drops the vector at once on a change or delete", async () => {
    const t = setup(), fake = voyage();
    const [id] = await add(t, plain("Komunitas ngoding bareng tiap Jumat sore"));
    expect(await vectors(t)).toEqual([]);
    await runScheduled(t);
    expect(fake.calls).toEqual([{ url: voyageUrl, body: { input: ["acara: Komunitas ngoding bareng tiap Jumat sore"], model: "voyage-4", input_type: "document", output_dimension: 1024 } }]);
    expect((await vectors(t)).map((row) => [row.factId, row.text])).toEqual([[id, "acara: Komunitas ngoding bareng tiap Jumat sore"]]);

    // Pinning changes no text: nothing is embedded again.
    await t.run(async (ctx) => updateFact(ctx as MutationCtx, (await ctx.db.get(id!))!, plain("Komunitas ngoding bareng tiap Jumat sore"), true));
    await runScheduled(t);
    expect(fake.calls).toHaveLength(1);

    await t.run(async (ctx) => updateFact(ctx as MutationCtx, (await ctx.db.get(id!))!, plain("Komunitas ngoding bareng tiap Sabtu pagi"), true));
    expect(await vectors(t)).toEqual([]);
    await runScheduled(t);
    expect((await vectors(t)).map((row) => row.text)).toEqual(["acara: Komunitas ngoding bareng tiap Sabtu pagi"]);

    await t.run(async (ctx) => deleteFact(ctx as MutationCtx, (await ctx.db.get(id!))!, Date.now()));
    expect(await vectors(t)).toEqual([]);
  });

  it("schedules one run for a batch, and embeds the batch in one request", async () => {
    const t = setup(), fake = voyage();
    await add(t, plain("Satu"), plain("Dua"), rule);
    expect(await scheduled(t)).toHaveLength(1);
    await runScheduled(t);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]!.body.input).toEqual(["acara: Satu", "acara: Dua", embedText(rule)]);
    expect(await vectors(t)).toHaveLength(3);
  });

  it("sends nothing without VOYAGE_API_KEY, and the daily run embeds what was left", async () => {
    const t = setup(), fake = voyage();
    vi.stubEnv("VOYAGE_API_KEY", "");
    await add(t, plain("Satu"), plain("Dua"));
    await runScheduled(t);
    expect(fake.calls).toEqual([]);
    vi.stubEnv("VOYAGE_API_KEY", "voyage-key");
    expect(await t.action(internal.gogoMemory.daily, {})).toEqual({ dropped: 0, embedded: 2 });
    expect(await vectors(t)).toHaveLength(2);
  });

  it("retries a failed run after 1, 5 and 30 minutes, then leaves it to the daily run", async () => {
    const t = setup(), fake = voyage();
    fake.down = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await add(t, plain("Rahasia kecil komunitas"));
    await runScheduled(t);
    expect(fake.calls).toHaveLength(4);
    expect(await scheduled(t)).toHaveLength(4);
    expect(warn.mock.calls.map(([line]) => line)).toEqual([
      "gogo memory: embedding failed (server), retrying in 1 min",
      "gogo memory: embedding failed (server), retrying in 5 min",
      "gogo memory: embedding failed (server), retrying in 30 min",
      "gogo memory: embedding failed (server), left for the daily run",
    ]);
    fake.down = false;
    expect(await t.action(internal.gogoMemory.daily, {})).toEqual({ dropped: 0, embedded: 1 });
  });

  it("the daily run drops a vector whose fact is gone", async () => {
    const t = setup();
    voyage();
    const [id] = await add(t, plain("Satu"));
    await runScheduled(t);
    // As if a delete had missed it: the fact is gone but its vector stayed.
    await t.run(async (ctx) => { await ctx.db.patch(id!, { text: "", deletedAt: 1 }); });
    expect(await t.action(internal.gogoMemory.daily, {})).toEqual({ dropped: 1, embedded: 0 });
    expect(await vectors(t)).toEqual([]);
  });
});
