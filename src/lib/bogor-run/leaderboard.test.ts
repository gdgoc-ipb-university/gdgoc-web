import { describe, expect, it } from "vitest";
import { TICK_RATE, LIMITS } from "gdgoc-api/packages/shared/src/lib/bogor-run/engine";
import { formatRunTime, isoRunTime, isWeekKey, packInputs, shortName, spokenRunTime, unpackInputs, weekKey, weekLabel, weekStart } from "gdgoc-api/packages/shared/src/lib/bogor-run/leaderboard";

const wib = (y: number, m: number, d: number, h = 0, min = 0) => Date.UTC(y, m - 1, d, h - 7, min);

describe("leaderboard weeks", () => {
  it("starts each week on Monday 00:00 WIB regardless of the runtime time zone", () => {
    expect(weekKey(wib(2026, 9, 28))).toBe("2026-09-28");
    expect(weekKey(wib(2026, 9, 28) - 1)).toBe("2026-09-21");
    expect(weekKey(wib(2026, 10, 4, 23, 59))).toBe("2026-09-28");
    expect(weekKey(Date.UTC(2026, 8, 27, 18))).toBe("2026-09-28"); // Sunday in UTC, already Monday in Bogor.
    expect(weekKey(wib(2027, 1, 1, 12))).toBe("2026-12-28");
    expect(weekKey(Date.UTC(1969, 11, 20))).toBe("1969-12-15");
    expect(weekStart("2026-09-28")).toBe(wib(2026, 9, 28));
  });

  it("accepts only real Monday keys", () => {
    expect(isWeekKey("2026-09-28")).toBe(true);
    for (const value of ["2026-09-29", "2026-02-30", "2026-9-28", "2026-09-28T00:00", "", " 2026-09-28", 20260928, null]) expect(isWeekKey(value)).toBe(false);
    expect(weekStart("2026-09-29")).toBeNaN();
  });

  it.each([
    ["2026-09-28", "28 Sep – 4 Okt"],
    ["2026-10-05", "5–11 Okt"],
    ["2026-12-28", "28 Des – 3 Jan"],
    ["2026-08-03", "3–9 Agu"],
    ["bukan-minggu", "bukan-minggu"],
  ])("labels the week %s in Indonesian as %s", (key, label) => {
    expect(weekLabel(key)).toBe(label);
  });
});

describe("public short names", () => {
  it.each([
    ["Aldio Lisafron", "Aldio L."],
    ["  Rania\t Putri   ayu ", "Rania A."],
    ["Budi", "Budi"],
    ["", "Pemain"],
    [" ​ ", "Pemain"],
  ])("shows a first name and last initial only: %j as %j", (name, short) => {
    expect(shortName(name)).toBe(short);
  });

  it.each([
    ["M. Rizky Pratama", "Rizky P."],
    ["M Rizky", "Rizky"],
    ["A. B.", "A. B."],
    ["Ald​io Lisa\u0000fron", "Aldio L."],
    ["Siti (Nurhaliza)", "Siti N."],
  ])("skips a leading initial and drops invisible characters: %j as %j", (name, short) => {
    expect(shortName(name)).toBe(short);
  });

  it("caps names at 24 characters", () => {
    expect(shortName("Wolfeschlegelsteinhausenbergerdorff Smith")).toBe("Wolfeschlegelsteinhau S.");
    expect(shortName("Wolfeschlegelsteinhausenbergerdorff")).toHaveLength(24);
    expect(Array.from(shortName("😀".repeat(30)))).toHaveLength(24);
  });
});

describe("packed input logs", () => {
  it("round-trips a flat [tick, code] log", () => {
    const inputs = [0, 1, 0, 2, 5, 3, 120, 1, 431_999, 2];
    expect(packInputs(inputs)).toBe("01,02,53,371,998n2");
    expect(unpackInputs(packInputs(inputs), 20_000)).toEqual(inputs);
    expect(unpackInputs("", 20_000)).toEqual([]);
  });

  it("rejects malformed or oversized logs", () => {
    for (const packed of ["x", "11,", ",11", "-11", "14", "1.51", "0A1", "123451", "1 1"]) expect(unpackInputs(packed, 20_000)).toBeNull();
    expect(unpackInputs(Array(11).fill("01").join(","), 20)).toBeNull();
    expect(unpackInputs(Array(10).fill("01").join(","), 20)).toHaveLength(20);
  });
});

describe("run times", () => {
  const seconds = (value: number) => value * TICK_RATE;

  it.each([
    [0, "00:00"],
    [TICK_RATE - 1, "00:00"],
    [TICK_RATE, "00:01"],
    [seconds(65) + 119, "01:05"],
    [seconds(10 * 60 - 1), "09:59"],
    [seconds(59 * 60 + 59), "59:59"],
    [LIMITS.maxTicks, "60:00"],
    [-5, "00:00"],
    [Number.NaN, "00:00"],
    [Number.POSITIVE_INFINITY, "00:00"],
  ])("shows %s ticks of game time as %s", (ticks, shown) => {
    expect(formatRunTime(ticks)).toBe(shown);
  });

  it.each([
    [0, "0 detik"],
    [seconds(45), "45 detik"],
    [seconds(60), "1 menit"],
    [seconds(65), "1 menit 5 detik"],
    [LIMITS.maxTicks, "60 menit"],
  ])("reads %s ticks aloud in Indonesian as %s", (ticks, spoken) => {
    expect(spokenRunTime(ticks)).toBe(spoken);
  });

  it("writes the time as an ISO duration", () => {
    expect(isoRunTime(seconds(65))).toBe("PT1M5S");
    expect(isoRunTime(LIMITS.maxTicks)).toBe("PT60M0S");
  });
});
