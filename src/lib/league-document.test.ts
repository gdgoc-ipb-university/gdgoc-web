import { describe, expect, it } from "vitest";
import { documentFileName, documentProgress, documentsClosed, documentsWindow, leagueDocuments } from "gdgoc-api/packages/shared/src/lib/league-document";
import { fileProblem } from "gdgoc-api/packages/shared/src/lib/league-submission";
import { techLeague } from "gdgoc-api/packages/shared/src/lib/tech-league";

describe("Tech League registration documents", () => {
  it("asks three kinds of each member, as a picture or a PDF up to 2 MB", () => {
    expect(leagueDocuments.kinds.map((kind) => kind.key)).toEqual(["pelajar", "instagram", "twibbon"]);
    for (const kind of leagueDocuments.kinds) {
      expect(fileProblem(kind, "image/png", 2 * 1024 * 1024)).toBeNull();
      expect(fileProblem(kind, "application/pdf", 2 * 1024 * 1024 + 1)).toContain("Maksimal 2 MB");
      expect(fileProblem(kind, "image/heic", 1000)).toContain("harus berupa JPG, PNG, atau PDF");
    }
  });

  it("opens and closes with registration; staging's switches open it early or move its close", () => {
    expect(leagueDocuments.window).toBe(techLeague.registration);
    const at = (iso: string, early?: boolean, closesAt?: number) => documentsWindow(Date.parse(iso), early, closesAt);
    // Registration, and so Dokumen, opens at 14.00 WIB on 7 December.
    expect([at("2026-12-07T00:00:00+07:00"), at("2026-12-07T13:59:59.999+07:00"), at("2026-12-07T14:00:00+07:00"), at("2027-01-04T23:59:59+07:00"), at("2027-01-05T00:00:00+07:00")]).toEqual(["upcoming", "upcoming", "open", "open", "closed"]);
    expect(documentsClosed("upcoming")).toBe("Unggahan dokumen dibuka Senin, 7 Desember 2026, 14.00 WIB.");
    expect([at("2026-12-01T00:00:00+07:00", true), at("2027-01-05T00:00:00+07:00", true)]).toEqual(["open", "closed"]);
    const moved = Date.parse("2026-12-08T15:00:00+07:00");
    expect([at("2026-12-08T15:00:00+07:00", false, moved), at("2026-12-08T15:00:01+07:00", true, moved)]).toEqual(["open", "closed"]);
  });

  it("counts a team complete only when every member's every document is accepted", () => {
    expect(documentProgress([["accepted", "accepted", "accepted"], ["accepted", "waiting", null]])).toEqual({ needed: 6, accepted: 4, waiting: 1, again: 0, missing: 1, complete: false, submitted: false });
    expect(documentProgress([["accepted", "again", "waiting"]])).toMatchObject({ again: 1, complete: false, submitted: true });
    expect(documentProgress([["accepted", "accepted", "accepted"], ["accepted", "accepted", "accepted"]]).complete).toBe(true);
    expect(documentProgress([])).toMatchObject({ needed: 0, complete: false, submitted: false });
  });

  it("names a reviewer's download by the team's code, the kind and the member", () => {
    expect(documentFileName("K7M2Q9XA", "pelajar", "Rania  Putri", "jpg")).toBe("K7M2Q9XA_PELAJAR_Rania-Putri.jpg");
  });
});
