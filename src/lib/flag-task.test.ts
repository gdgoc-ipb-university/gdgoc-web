import { describe, expect, it } from "vitest";
import { flagMatches, flagPointsFor, flagPreview, floorPlace, nextTryAt, parseFlagPoints, triesAvailable, tutorialCost, normalizeFlag, validateFlag } from "gdgoc-api/packages/shared/src/lib/flag-task";

const value = { maxPoints: 100, minPoints: 20, decrement: 10 };

describe("flag task points", () => {
  it("gives the n-th solver max(min, max − decrement × (n − 1))", () => {
    expect([1, 2, 5, 8, 9, 10, 500].map((place) => flagPointsFor(value, place))).toEqual([100, 90, 60, 30, 20, 20, 20]);
    expect(flagPointsFor({ maxPoints: 100, minPoints: 0, decrement: 30 }, 5)).toBe(0);
    expect(flagPointsFor({ maxPoints: 50, minPoints: 10, decrement: 0 }, 99)).toBe(50);
  });

  it("finds the first solver at the floor and previews the drop", () => {
    expect(floorPlace(value)).toBe(9);
    expect(floorPlace({ maxPoints: 100, minPoints: 20, decrement: 30 })).toBe(4);
    expect(floorPlace({ maxPoints: 20, minPoints: 20, decrement: 5 })).toBeNull();
    expect(flagPreview(value)).toBe("Solver ke-1: 100, ke-2: 90, ke-5: 60, minimum 20 mulai solver ke-9.");
    expect(flagPreview({ maxPoints: 100, minPoints: 20, decrement: 50 })).toBe("Solver ke-1: 100, ke-2: 50, minimum 20 mulai solver ke-3.");
    expect(flagPreview({ maxPoints: 100, minPoints: 20, decrement: 80 })).toBe("Solver ke-1: 100, minimum 20 mulai solver ke-2.");
    expect(flagPreview({ maxPoints: 1500, minPoints: 0, decrement: 0 })).toBe("Setiap solver mendapat 1.500 poin.");
  });

  it("accepts whole numbers with max ≥ min ≥ 0 and a one-line flag", () => {
    const ok = { flag: " GDGOC{x} ", maxPoints: " 100", minPoints: "0", decrement: "0" };
    expect(validateFlag(ok)).toEqual({});
    expect(parseFlagPoints(ok)).toEqual({ maxPoints: 100, minPoints: 0, decrement: 0 });
    expect(validateFlag({ flag: "", maxPoints: "1.5", minPoints: "-1", decrement: "x" })).toEqual({
      flag: "Isi flag yang harus ditemukan member.", maxPoints: "Isi bilangan bulat 0 sampai 10.000.", minPoints: "Isi bilangan bulat 0 sampai 10.000.", decrement: "Isi bilangan bulat 0 sampai 10.000.",
    });
    expect(validateFlag({ ...ok, minPoints: "101" }).minPoints).toBe("Poin minimal tidak boleh melebihi poin maksimal.");
    expect(validateFlag({ ...ok, maxPoints: "10001" }).maxPoints).toBeDefined();
    expect(validateFlag({ ...ok, flag: "GDGOC{a\nb}" }).flag).toBe("Flag harus satu baris.");
    expect(validateFlag({ ...ok, flag: "x".repeat(201) }).flag).toBe("Maksimal 200 karakter.");
  });

  it("takes 20% of the maximum off after the floor for a solve with the tutorial, never below 0 (#970)", () => {
    const task = { maxPoints: 100, minPoints: 50, decrement: 1 };
    expect([1, 11, 26, 51, 500].map((place) => [flagPointsFor(task, place), flagPointsFor(task, place, true)])).toEqual([[100, 80], [90, 70], [75, 55], [50, 30], [50, 30]]);
    expect([0, 1, 2, 3, 7, 8, 99, 10_000].map((maxPoints) => tutorialCost({ maxPoints, minPoints: 0, decrement: 0 }))).toEqual([0, 0, 0, 1, 1, 2, 20, 2000]);
    expect(flagPointsFor({ maxPoints: 100, minPoints: 5, decrement: 50 }, 3, true)).toBe(0);
    expect(flagPreview(task, true)).toBe("Solver ke-1: 100, ke-2: 99, ke-5: 96, minimum 50 mulai solver ke-51. Dengan tutorial, solver ke-1: 80, ke-2: 79, ke-5: 76, minimum 30 mulai solver ke-51.");
    const fixed = { maxPoints: 100, minPoints: 100, decrement: 0 };
    expect([1, 2, 500].map((place) => [flagPointsFor(fixed, place), flagPointsFor(fixed, place, true)])).toEqual([[100, 80], [100, 80], [100, 80]]);
    expect(flagPreview(fixed, true)).toBe("Setiap solver mendapat 100 poin, atau 80 poin dengan tutorial.");
  });

  it("keeps a tutorial's document with its text, empties a blank one, and refuses one that is too long or not allowed (#970)", () => {
    const base = { flag: "GDGOC{x}", maxPoints: "100", minPoints: "0", decrement: "0" };
    const doc = (text: string) => JSON.stringify({ type: "doc", content: [{ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) }] });
    expect(normalizeFlag(base)).toEqual(base);
    expect(normalizeFlag({ ...base, tutorial: "lama", tutorialDoc: doc("Buka situsnya.") })).toEqual({ ...base, tutorial: "Buka situsnya.", tutorialDoc: doc("Buka situsnya.") });
    expect(normalizeFlag({ ...base, tutorial: "", tutorialDoc: doc("") })).toEqual({ ...base, tutorial: "" });
    expect(validateFlag({ ...base, tutorialDoc: doc("x".repeat(6000)) })).toEqual({});
    expect(validateFlag({ ...base, tutorialDoc: doc("x".repeat(6001)) })).toEqual({ tutorial: "Maksimal 6.000 karakter." });
    expect(validateFlag({ ...base, tutorial: "x".repeat(6001) })).toEqual({ tutorial: "Maksimal 6.000 karakter." });
    expect(validateFlag({ ...base, tutorialDoc: '{"type":"script"}' }).tutorial).toContain("Format tutorial tidak dikenali");
  });

  it("trims the ends, then matches exactly and case-sensitively", () => {
    expect(flagMatches("  GDGOC{x}\t", "GDGOC{x}")).toBe(true);
    expect(flagMatches("gdgoc{x}", "GDGOC{x}")).toBe(false);
    expect(flagMatches("GDGOC{ x}", "GDGOC{x}")).toBe(false);
  });
});

describe("wrong flag bucket", () => {
  it("starts full, refills one try a minute up to five, and says when the next try opens", () => {
    expect(triesAvailable(null, 0)).toBe(5);
    expect(triesAvailable({ tokens: 0, tokensAt: 1000 }, 31000)).toBe(0.5);
    expect(triesAvailable({ tokens: 0, tokensAt: 0 }, 10 * 60000)).toBe(5);
    expect(nextTryAt(0.5, 31000)).toBe(61000);
  });
});
