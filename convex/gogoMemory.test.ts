/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import schema from "./schema";
import { deleteFact, insertFact, updateFact } from "./gogoStore";
import { dimensions, embedText, voyageUrl } from "../src/lib/gogo-memory";
import type { Fact } from "../src/lib/gogo";

const modules = import.meta.glob("./**/*.ts");
const readKey = "bot-key-0123456789abcdef";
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
const search = (t: T, body: unknown, authorization = `Bearer ${readKey}`) =>
  t.fetch("/bot/v1/memory/search", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { Authorization: authorization } });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("BOT_READ_KEY", readKey);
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

describe("POST /bot/v1/memory/search", () => {
  async function world() {
    const t = setup(), fake = voyage();
    const [jumat, team, taught, gone] = await add(t,
      plain("Komunitas sepakat ngoding bareng tiap Jumat sore di perpustakaan"),
      plain("Channel cari-tim dipakai untuk mencari anggota tim lomba", "channel"),
      rule,
      plain("Fakta lama soal Jumat yang sudah dihapus"),
    );
    await runScheduled(t);
    await t.run(async (ctx) => {
      // Deleted after it was embedded, and its vector put back as if a delete had missed it.
      const row = (await ctx.db.get(gone!))!;
      const vector = await ctx.db.query("gogoFactVectors").withIndex("by_fact", (q) => q.eq("factId", gone!)).first();
      await deleteFact(ctx as MutationCtx, row, 1);
      await ctx.db.insert("gogoFactVectors", { factId: gone!, text: vector!.text, embedding: vector!.embedding });
    });
    fake.calls.length = 0;
    return { t, fake, ids: { jumat: jumat as Id<"gogoFacts">, team: team as Id<"gogoFacts">, taught: taught as Id<"gogoFacts"> } };
  }

  it("answers 503 without the read key on the deployment, and 401 for a wrong key, before reading the body", async () => {
    const { t, fake } = await world();
    expect((await search(t, { query: "x" }, "Bearer wrong")).status).toBe(401);
    vi.stubEnv("BOT_READ_KEY", "");
    expect((await search(t, { query: "x" })).status).toBe(503);
    expect(fake.calls).toEqual([]);
  });

  it("refuses a body that isn't the JSON it takes", async () => {
    const { t } = await world();
    for (const body of ["not json", { query: "" }, { query: "rapat", limit: 50 }]) {
      const response = await search(t, body);
      expect(response.status).toBe(400);
      expect((await response.json()).error).toBe("bad_request");
    }
    expect((await search(t, { query: "x".repeat(5_000) })).status).toBe(413);
  });

  it("finds a fact by meaning, sends the query as a query in the body, and returns only the allowed fields", async () => {
    const { t, fake, ids } = await world();
    const response = await search(t, { query: "What did the server decide about weekly meetups?", limit: 3 });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(fake.calls).toEqual([{ url: voyageUrl, body: { input: ["What did the server decide about weekly meetups?"], model: "voyage-4", input_type: "query", output_dimension: 1024 } }]);
    expect(body.meaning).toBe(true);
    expect(Object.keys(body).sort()).toEqual(["matches", "meaning", "serverTime"]);
    expect(body.matches).toEqual([{
      id: ids.jumat, kind: "fact", topic: "acara", text: "Komunitas sepakat ngoding bareng tiap Jumat sore di perpustakaan", triggers: [], source: "member", pinned: false, score: 1, match: "meaning",
    }]);
  });

  it("finds a rule by its words too, without its teacher's Discord id", async () => {
    const { t, ids } = await world();
    const body = await (await search(t, { query: "imphnen" })).json();
    expect(body.matches[0]).toMatchObject({ id: ids.taught, kind: "rule", match: "both", triggers: ["imphnen"], source: "trusted" });
    expect(JSON.stringify(body)).not.toContain(teacherId);
  });

  it("never returns a deleted fact, even with its vector left behind", async () => {
    const { t } = await world();
    const body = await (await search(t, { query: "Jumat", limit: 10 })).json();
    expect(body.matches.map((match: { text: string }) => match.text)).toEqual(["Komunitas sepakat ngoding bareng tiap Jumat sore di perpustakaan"]);
  });

  it("falls back to words when Voyage is down or unset, and logs no query text", async () => {
    const { t, fake, ids } = await world();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    fake.down = true;
    let body = await (await search(t, { query: "anggota tim lomba rahasia" })).json();
    expect(body.meaning).toBe(false);
    expect(body.matches.map((match: { id: string; match: string; score: number | null }) => [match.id, match.match, match.score])).toEqual([[ids.team, "words", null]]);
    expect(warn.mock.calls.flat().join(" ")).not.toMatch(/rahasia|anggota/);
    vi.stubEnv("VOYAGE_API_KEY", "");
    body = await (await search(t, { query: "perpustakaan" })).json();
    expect(body).toMatchObject({ meaning: false, matches: [{ id: ids.jumat, match: "words" }] });
  });

  it("leaves out matches by meaning below the floor", async () => {
    const { t } = await world();
    const body = await (await search(t, { query: "resep nasi goreng" })).json();
    expect(body).toMatchObject({ meaning: true, matches: [] });
  });
});
