import { afterEach, describe, expect, it, vi } from "vitest";
import { VoyageError, dimensions, embed, embedText, fuse, parseSearch, queryLimit, voyageUrl, wordsQuery } from "gdgoc-api/packages/shared/src/lib/gogo-memory";

const vector = (seed: number) => Array.from({ length: dimensions }, (_, i) => (i === seed ? 1 : 0));

afterEach(() => vi.unstubAllGlobals());

describe("embedText", () => {
  it("adds a topic other than umum, and a rule's trigger words", () => {
    expect(embedText({ kind: "fact", text: "Nongkrong tiap Jumat", topic: "umum", triggers: [] })).toBe("Nongkrong tiap Jumat");
    expect(embedText({ kind: "fact", text: "Nongkrong tiap Jumat", topic: "acara", triggers: [] })).toBe("acara: Nongkrong tiap Jumat");
    expect(embedText({ kind: "rule", text: "Jawab: enggan ngoding", topic: "lelucon", triggers: ["imphnen", "malas"] })).toBe("lelucon: Jawab: enggan ngoding (kata pemicu: imphnen, malas)");
  });
});

describe("embed", () => {
  it("posts the text in the body with the model and input type, never in the URL, and returns vectors in input order", async () => {
    const fetch = vi.fn(async () => Response.json({ data: [{ index: 1, embedding: vector(1) }, { index: 0, embedding: vector(0) }] }));
    const vectors = await embed(["satu", "dua"], "document", "voyage-key", fetch);
    expect(vectors).toEqual([vector(0), vector(1)]);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(voyageUrl);
    expect(url).not.toMatch(/satu|dua|\?/);
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer voyage-key");
    expect(JSON.parse(init.body as string)).toEqual({ input: ["satu", "dua"], model: "voyage-4", input_type: "document", output_dimension: 1024 });
  });

  it("names the failure without the text or the key", async () => {
    const cases: [() => Promise<Response>, VoyageError["kind"]][] = [
      [async () => new Response("no", { status: 401 }), "key"],
      [async () => new Response("slow down", { status: 429 }), "limit"],
      [async () => new Response("oops", { status: 503 }), "server"],
      [async () => { throw new TypeError("fetch failed"); }, "network"],
      [async () => Response.json({ data: [] }), "invalid"],
      [async () => Response.json({ data: [{ index: 0, embedding: [1, 2] }] }), "invalid"],
    ];
    for (const [answer, kind] of cases) {
      const error = await embed(["rahasia"], "query", "voyage-key", vi.fn(answer)).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(VoyageError);
      expect((error as VoyageError).kind).toBe(kind);
      expect(String(error)).not.toMatch(/rahasia|voyage-key/);
    }
  });
});

describe("parseSearch", () => {
  it("takes a query and an optional limit", () => {
    expect(parseSearch({ query: "  rapat   mingguan " })).toEqual({ query: "rapat mingguan", limit: 5 });
    expect(parseSearch({ query: "rapat", limit: 10 })).toEqual({ query: "rapat", limit: 10 });
  });

  it("refuses anything else", () => {
    for (const body of [null, [], "rapat", {}, { query: "" }, { query: "   " }, { query: 3 }, { query: "x".repeat(queryLimit + 1) }, { query: "rapat", limit: 0 }, { query: "rapat", limit: 11 }, { query: "rapat", limit: 2.5 }]) {
      expect(typeof parseSearch(body)).toBe("string");
    }
  });
});

describe("wordsQuery", () => {
  it("keeps the first 16 terms", () => {
    expect(wordsQuery(Array.from({ length: 20 }, (_, i) => `w${i}`).join(" ")).split(" ")).toHaveLength(16);
  });
});

describe("fuse", () => {
  it("puts what both find first, keeps scores by meaning, and cuts to the limit", () => {
    const ranked = fuse([{ id: "a", score: 0.8 }, { id: "b", score: 0.6 }], ["c", "b"], 3);
    expect(ranked).toEqual([
      { id: "b", score: 0.6, match: "both" },
      { id: "a", score: 0.8, match: "meaning" },
      { id: "c", score: null, match: "words" },
    ]);
    expect(fuse([{ id: "a", score: 0.8 }], ["b", "c"], 2).map((hit) => hit.id)).toEqual(["a", "b"]);
  });
});
