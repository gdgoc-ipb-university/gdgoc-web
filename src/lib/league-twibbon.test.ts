import { describe, expect, it } from "vitest";
import { leagueTwibbonCaption, schoolLevel, twibbonAboutOf, type TwibbonAbout } from "./league-twibbon";

const opening = (about?: TwibbonAbout) => leagueTwibbonCaption(about).split("\n")[0];

describe("Tech League's twibbon caption (#654)", () => {
  it("names a university student's campus and their team's category", () => {
    expect(opening({ institutionKind: "campus", institution: "IPB University", category: "Software Development" }))
      .toBe("Aku mahasiswa IPB University, siap bertanding di Tech League 2026 kategori Software Development!");
  });

  it("says SMA or SMK, and MA for a madrasah, before a school's name", () => {
    expect(opening({ institutionKind: "school", institution: "SMAN 1 Bogor", category: "UI/UX Design" }))
      .toBe("Aku siswa SMA dari SMAN 1 Bogor, siap bertanding di Tech League 2026 kategori UI/UX Design!");
    expect(opening({ institutionKind: "school", institution: "SMKN 1 Bogor", category: "Business Plan" }))
      .toBe("Aku siswa SMK dari SMKN 1 Bogor, siap bertanding di Tech League 2026 kategori Business Plan!");
    expect(opening({ institutionKind: "school", institution: "MAN 2 KOTA BOGOR", category: "Software Development" }))
      .toBe("Aku siswa MA dari MAN 2 KOTA BOGOR, siap bertanding di Tech League 2026 kategori Software Development!");
  });

  it("names a school whose name doesn't say its level without guessing one", () => {
    expect(opening({ institutionKind: "school", institution: "Mathlaul Anwar", category: "UI/UX Design" }))
      .toBe("Aku siswa Mathlaul Anwar, siap bertanding di Tech League 2026 kategori UI/UX Design!");
  });

  it("leaves the category out for a participant without a team", () => {
    expect(opening({ institutionKind: "school", institution: "SMK Wikrama Bogor", category: null }))
      .toBe("Aku siswa SMK dari SMK Wikrama Bogor, siap bertanding di Tech League 2026!");
  });

  it("leaves the institution out when there is none, and is everyone's caption with nothing at all", () => {
    expect(opening({ category: "Business Plan" })).toBe("Aku siap bertanding di Tech League 2026 kategori Business Plan!");
    expect(opening({ institutionKind: "campus", institution: "  ", category: null })).toBe("Aku siap bertanding di Tech League 2026!");
    expect(opening()).toBe("Aku siap bertanding di Tech League 2026!");
  });

  it("keeps Tech League 2026, the @gdgoc.ipb tag and the hashtags in every caption, as Dokumen's twibbon proof asks", () => {
    for (const about of [{}, { institutionKind: "campus", institution: "IPB University", category: "UI/UX Design" }] as const) {
      const caption = leagueTwibbonCaption(about);
      expect(caption).toContain("Tech League 2026 dari GDGoC IPB University");
      expect(caption).toMatch(/^@gdgoc\.ipb$/m);
      expect(caption.split("\n").at(-1)).toBe("#TechLeague2026 #GDGoCIPB #GoogleDeveloperGroups");
    }
  });
});

describe("a school's level from its name (#654)", () => {
  it.each([
    ["SMAN 1 BOGOR", "SMA"], ["SMAS PGRI 1 Bogor", "SMA"], ["SMAIT INSANTAMA PLUS", "SMA"], ["SMAK PENABUR KOTA TANGERANG", "SMA"],
    ["SMA Negeri 3 Bogor", "SMA"], ["sma n 1 cibinong", "SMA"], ["SEKOLAH MENENGAH ATAS NEGERI 11 BOGOR", "SMA"],
    ["Sekolah Rakyat Menengah Atas 12 Bogor", "SMA"],
    ["SMKN 1 BOGOR", "SMK"], ["SMKS WIKRAMA", "SMK"], ["SMKIT AL MUSTHAFAWIYAH", "SMK"], ["SMK-SMAK BOGOR", "SMK"], ["smkn1bogor", "SMK"],
    ["SEKOLAH MENENGAH KEJURUAN NEGERI 1 CIGUDEG", "SMK"],
    ["MAN 1 KOTA BOGOR", "MA"], ["MAS AL-HIDAYAH", "MA"], ["Ma Al Falah", "MA"], ["Madrasah Aliyah Negeri 2 Bogor", "MA"],
    ["MAK Al Ittihad", "MAK"],
    ["Mathlaul Anwar", null], ["Mandiri School", null], ["SMART Ekselensia", null], ["Unggulan Cendekia Muslim", null],
  ] as const)("%s reads as %s", (name, level) => {
    expect(schoolLevel(name)).toBe(level);
  });
});

describe("what the caption takes from league.mine (#654)", () => {
  const profile = { fullName: "Rania Putri", institutionKind: "school", campus: "SMKN 1 Bogor", studyProgram: "Rekayasa Perangkat Lunak" } as const;
  const team = { _id: "t", name: "Tim Hujan", code: "K7M2QX", track: "software", trackName: "Software Development", captain: true, inviteCode: "ABCD2345", withdrawnAt: null };
  const mine = (fields: object) => ({ eligible: true, profile, team: null, ...fields }) as never;

  it("takes the profile's school and the team's category, and never a code", () => {
    const about = twibbonAboutOf(mine({ team }));
    expect(about).toEqual({ institutionKind: "school", institution: "SMKN 1 Bogor", category: "Software Development" });
    const caption = leagueTwibbonCaption(about);
    for (const code of ["ABCD2345", "ABCD-2345", "K7M2QX", "Tim Hujan"]) expect(caption).not.toContain(code);
  });

  it("leaves the category out without a team, or once the team withdrew", () => {
    expect(twibbonAboutOf(mine({}))).toMatchObject({ institution: "SMKN 1 Bogor", category: null });
    expect(twibbonAboutOf(mine({ team: { ...team, withdrawnAt: Date.parse("2026-12-20T10:00:00+07:00") } }))).toMatchObject({ category: null });
  });

  it("has nothing for a visitor without a participant profile, or while league.mine loads", () => {
    expect(twibbonAboutOf({ eligible: false, reason: "profile", openEarly: false, prefill: { fromMember: true, values: { fullName: "Rania", campus: "IPB University", studyProgram: "" } }, teamName: "Tim Hujan" } as never)).toEqual({});
    expect(twibbonAboutOf({ eligible: false, reason: "signedOut", openEarly: false })).toEqual({});
    expect(twibbonAboutOf(undefined)).toEqual({});
  });
});
