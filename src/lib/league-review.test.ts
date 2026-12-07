import { describe, expect, it } from "vitest";
import { compareReviewRows, countDocuments, matchesTeamSearch, presetReasons, reviewStateOf, waitedLabel } from "./league-review";
import { leagueDocuments, maxReasonLength } from "./league-document";

describe("league document review", () => {
  it("names the most pressing state of a team's documents", () => {
    const counts = { needed: 6, accepted: 0, waiting: 0, again: 0, missing: 6 };
    expect(reviewStateOf({ ...counts, waiting: 1, again: 1, missing: 4 }, false)).toBe("waiting");
    expect(reviewStateOf({ ...counts, again: 1, missing: 5 }, false)).toBe("again");
    expect(reviewStateOf(counts, false)).toBe("missing");
    expect(reviewStateOf({ needed: 0, accepted: 0, waiting: 0, again: 0, missing: 0 }, false)).toBe("missing");
    expect(reviewStateOf({ ...counts, accepted: 6, missing: 0 }, false)).toBe("accepted");
    expect(reviewStateOf({ ...counts, waiting: 6, missing: 0 }, true)).toBe("withdrawn");
  });

  it("counts current members' documents per team, and the oldest wait", () => {
    const members = [{ teamId: "a", ownerId: "u1" }, { teamId: "a", ownerId: "u2" }, { teamId: "b", ownerId: "u3" }];
    const teams = countDocuments(members, [
      { teamId: "a", ownerId: "u1", review: "waiting", at: 30 }, { teamId: "a", ownerId: "u2", review: "waiting", at: 10 },
      { teamId: "a", ownerId: "u2", review: "accepted", at: 50 }, { teamId: "b", ownerId: "u3", review: "again", at: 5 },
      // Someone who left team b: not counted.
      { teamId: "b", ownerId: "gone", review: "waiting", at: 1 },
    ]);
    expect(teams.get("a")).toEqual({ needed: 6, accepted: 1, waiting: 2, again: 0, missing: 3, waitingSince: 10, lastUploadAt: 50 });
    expect(teams.get("b")).toEqual({ needed: 3, accepted: 0, waiting: 0, again: 1, missing: 2, waitingSince: null, lastUploadAt: 5 });
  });

  it("puts the longest wait first, then names in natural order", () => {
    const rows = [{ name: "Tim 10", waitingSince: null }, { name: "Tim 9", waitingSince: null }, { name: "Baru", waitingSince: 20 }, { name: "Lama", waitingSince: 5 }];
    expect(rows.sort(compareReviewRows).map((row) => row.name)).toEqual(["Lama", "Baru", "Tim 9", "Tim 10"]);
  });

  it("finds a team by name, code or member, ignoring case", () => {
    const team = { name: "Kopi Labs", code: "K7M2Q9" };
    expect(matchesTeamSearch("", team)).toBe(true);
    expect(matchesTeamSearch(" kopi ", team)).toBe(true);
    expect(matchesTeamSearch("k7m2", team)).toBe(true);
    expect(matchesTeamSearch("rania", team, ["Rania Pratama"])).toBe(true);
    expect(matchesTeamSearch("bima", team, ["Rania Pratama"])).toBe(false);
  });
});

describe("preset reasons", () => {
  it("has a few for every document kind, each short enough to send", () => {
    for (const kind of leagueDocuments.kinds) {
      expect(presetReasons[kind.key].length).toBeGreaterThanOrEqual(2);
      for (const reason of presetReasons[kind.key]) expect(reason.length).toBeLessThanOrEqual(maxReasonLength);
    }
  });
});

describe("how long a team has waited", () => {
  const now = Date.parse("2026-12-10T10:00:00+07:00");
  it("says it in the largest whole unit", () => {
    expect([now, now - 30_000, now - 12 * 60_000, now - 3 * 3_600_000 - 59 * 60_000, now - 50 * 3_600_000, now + 5000].map((at) => waitedLabel(at, now)))
      .toEqual(["baru saja", "baru saja", "12 menit", "3 jam", "2 hari", "baru saja"]);
  });
});
