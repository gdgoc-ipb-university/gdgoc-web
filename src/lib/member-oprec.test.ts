import { describe, expect, it } from "vitest";
import { admission, closedMessage, joinPathFrom, normalizeOprecMessage, oprecClosed, oprecMessageMax, oprecMessageProblem } from "gdgoc-api/packages/shared/src/lib/member-oprec";

const wib = (iso: string) => Date.parse(`${iso}+07:00`);

describe("who may finish a first kenalan (#464)", () => {
  it("lets everyone in while open, and nobody off the league path while closed", () => {
    const now = wib("2026-12-01T10:00:00");
    expect(admission({ open: true, now })).toBe("open");
    expect(admission({ open: false, now })).toBeNull();
  });

  it("lets the league path in during Tech League's team registration only, 14.00 WIB on 7 December to the end of 4 January", () => {
    const league = (iso: string, open = false) => admission({ open, via: "league", now: wib(iso) });
    expect(league("2026-12-06T23:59:59")).toBeNull();
    expect(league("2026-12-07T13:59:59.999")).toBeNull();
    expect(league("2026-12-07T14:00:00")).toBe("league");
    expect(league("2027-01-04T23:59:59")).toBe("league");
    expect(league("2027-01-05T00:00:00")).toBeNull();
    // Outside the window an open oprec takes it as a normal kenalan; inside, it stays marked as the league's.
    expect(league("2027-01-05T00:00:00", true)).toBe("open");
    expect(league("2026-12-10T10:00:00", true)).toBe("league");
  });

  it("opens the league path early where the deployment opens team registration early (staging)", () => {
    expect(admission({ open: false, via: "league", now: wib("2026-12-01T10:00:00"), leagueEarly: true })).toBe("league");
  });

  it("reads the league path only from next=league", () => {
    expect(joinPathFrom("league")).toBe("league");
    for (const next of [null, "", "review", "League", "league "]) expect(joinPathFrom(next)).toBeUndefined();
  });
});

describe("the owners' message", () => {
  it("is trimmed to one line and capped at 200 characters", () => {
    expect(normalizeOprecMessage("  Batch 2\n dibuka   sekitar Februari. ")).toBe("Batch 2 dibuka sekitar Februari.");
    expect(oprecMessageProblem("x".repeat(oprecMessageMax))).toBeNull();
    expect(oprecMessageProblem("x".repeat(oprecMessageMax + 1))).toBe("Pesan maksimal 200 karakter.");
  });

  it("falls back to the default line when empty", () => {
    expect(closedMessage(null)).toBe(oprecClosed.fallback);
    expect(closedMessage("")).toBe(oprecClosed.fallback);
    expect(closedMessage("Batch 2 sekitar Februari.")).toBe("Batch 2 sekitar Februari.");
  });
});
