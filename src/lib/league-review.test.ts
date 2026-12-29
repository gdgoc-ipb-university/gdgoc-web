import { describe, expect, it } from "vitest";
import { compareReviewRows, countDocuments, filterReviewFacts, matchesTeamSearch, noReviewFilters, presetReasons, reviewKindLabels, reviewStateOf, teamLevel, waitedLabel, type ReviewFact } from "gdgoc-api/packages/shared/src/lib/league-review";
import { leagueDocuments, maxReasonLength } from "gdgoc-api/packages/shared/src/lib/league-document";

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

describe("the list's filters (#786)", () => {
  const counts = (waiting: number, accepted: number, needed: number) => ({ needed, accepted, waiting, again: 0, missing: needed - waiting - accepted, waitingSince: waiting ? 1 : null });
  const fact = (name: string, given: Partial<ReviewFact>, pelajar = counts(0, 0, 2)): ReviewFact & { name: string } => ({
    name, track: "software", registration: "none", level: "campus", requests: false, withdrawn: false,
    documents: { all: counts(pelajar.waiting, pelajar.accepted, 6), pelajar, instagram: counts(0, 0, 2), twibbon: counts(0, 0, 2) }, ...given,
  });
  const facts = [
    fact("a", { registration: "paid" }, counts(1, 0, 2)),
    fact("b", { level: "school", track: "uiux" }, counts(0, 2, 2)),
    fact("c", { level: "mixed", requests: true }, counts(1, 1, 2)),
    fact("d", { registration: "paid", withdrawn: true }, counts(1, 0, 2)),
  ];
  const shown = (filters: Partial<Parameters<typeof filterReviewFacts>[1]>) => filterReviewFacts(facts, { state: "all", ...noReviewFilters, ...filters }).shown.map((row) => row.name);

  it("names each kind as the guidebooks do, without the account's handle", () => {
    expect(reviewKindLabels).toEqual({ all: "Semua", pelajar: "Bukti pelajar atau mahasiswa aktif", instagram: "Bukti mengikuti Instagram", twibbon: "Bukti unggahan twibbon" });
  });

  it("gives a team one level, mixed when its members' differ, none while none is known", () => {
    expect(teamLevel(["school", "school"])).toBe("school");
    expect(teamLevel(["campus", undefined])).toBe("campus");
    expect(teamLevel(["school", "campus", "school"])).toBe("mixed");
    expect(teamLevel([undefined])).toBeNull();
    expect(teamLevel([])).toBeNull();
  });

  it("counts one kind's documents, one per member", () => {
    const teams = countDocuments([{ teamId: "a", ownerId: "u1" }, { teamId: "a", ownerId: "u2" }], [{ teamId: "a", ownerId: "u1", review: "accepted", at: 3 }], 1);
    expect(teams.get("a")).toMatchObject({ needed: 2, accepted: 1, missing: 1 });
  });

  it("keeps a team in every filter, alone and together", () => {
    expect(shown({})).toEqual(["a", "b", "c", "d"]);
    expect(shown({ registration: "paid" })).toEqual(["a", "d"]);
    expect(shown({ level: "school" })).toEqual(["b"]);
    expect(shown({ level: "mixed" })).toEqual(["c"]);
    expect(shown({ requests: "waiting" })).toEqual(["c"]);
    expect(shown({ requests: "none" })).toEqual(["a", "b", "d"]);
    expect(shown({ track: "uiux" })).toEqual(["b"]);
    // A withdrawn team is in its own state, whatever waits.
    expect(shown({ state: "waiting" })).toEqual(["a", "c"]);
    expect(shown({ state: "waiting", kind: "instagram" })).toEqual([]);
    expect(shown({ state: "accepted", kind: "pelajar" })).toEqual(["b"]);
    expect(shown({ state: "waiting", registration: "paid", requests: "none", level: "campus", track: "software", kind: "pelajar" })).toEqual(["a"]);
  });

  it("counts each tab in the other filters, and each option with the rest unchanged", () => {
    const result = filterReviewFacts(facts, { ...noReviewFilters, state: "waiting", registration: "paid" });
    expect(result.counts).toEqual({ waiting: 1, again: 0, missing: 0, accepted: 0, withdrawn: 1 });
    expect(result.all).toBe(2);
    expect(result.options.registration).toEqual({ all: 2, pending: 0, lapsed: 0, paid: 1, none: 1 });
    expect(result.options.level).toEqual({ all: 1, school: 0, campus: 1, mixed: 0 });
    expect(result.options.kind).toEqual({ all: 1, pelajar: 1, instagram: 0, twibbon: 0 });
    expect(filterReviewFacts(facts, { ...noReviewFilters, state: "all" }, { levels: false }).options.level).toBeNull();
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
