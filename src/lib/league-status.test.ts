import { describe, expect, it } from "vitest";
import { guestVisitor, leagueAction, leagueLinks, visitorFromMine, type LeagueVisitor } from "./league-status";

const at = (iso: string) => Date.parse(iso);
const before = at("2026-12-01T10:00:00+07:00");
const during = at("2026-12-12T10:00:00+07:00");
const after = at("2027-01-07T00:00:00+07:00");
const visitor = (fields: Partial<LeagueVisitor>): LeagueVisitor => ({ ...guestVisitor, signedIn: true, profile: true, ...fields });
const step = (fields: Partial<LeagueVisitor>, now: number) => leagueAction(visitor(fields), now);
const daftar = "/league/daftar";

describe("the league's main button (PRD 8.1)", () => {
  it("asks a signed-out visitor to register until team registration closes", () => {
    for (const now of [before, during]) expect(leagueAction(guestVisitor, now)).toEqual({ state: "signIn", label: "Daftar", href: daftar });
    expect(leagueAction(guestVisitor, after)).toBeNull();
  });

  it("asks a signed-in visitor without a participant profile to complete it, before and during registration", () => {
    for (const now of [before, during]) expect(step({ profile: false }, now)).toEqual({ state: "profile", label: "Lengkapi profil", href: daftar });
    expect(step({ profile: false }, after)).toBeNull();
  });

  it("says when teams form before 7 December, then asks to form a team until registration closes", () => {
    expect(step({}, before)).toEqual({ state: "teamsUpcoming", label: "Tim dibentuk mulai 7 Desember", href: daftar });
    expect(step({}, at("2026-12-06T23:59:59.999+07:00"))?.state).toBe("teamsUpcoming");
    expect(step({}, at("2026-12-07T00:00:00+07:00"))).toEqual({ state: "formTeam", label: "Bentuk tim", href: daftar });
    expect(step({}, at("2027-01-06T23:59:59.999+07:00"))?.state).toBe("formTeam");
    expect(step({}, after)).toBeNull();
    // Staging's development deployment forms teams early.
    expect(step({ openEarly: true }, before)?.state).toBe("formTeam");
  });

  it("asks a team that has not registered to finish registering, and a teammate without a profile to complete it first", () => {
    expect(step({ team: true }, during)).toEqual({ state: "register", label: "Selesaikan pendaftaran", href: daftar });
    expect(step({ team: true, profile: false }, during)?.state).toBe("profile");
    expect(step({ team: true, profile: false }, before)?.state).toBe("profile");
  });

  it("sends a team that cannot register yet, or any more, to its team home with the day, date, hour and WIB", () => {
    expect(step({ team: true }, before)).toEqual({ state: "teamHome", label: "Buka halaman tim", href: daftar, note: "Pendaftaran tim dibuka Senin, 7 Desember 2026, 00.00 WIB." });
    expect(step({ team: true }, after)).toEqual({ state: "teamHome", label: "Buka halaman tim", href: daftar, note: "Pendaftaran tim sudah ditutup Rabu, 6 Januari 2027, 23.59 WIB." });
    expect(step({ team: true, openEarly: true }, before)?.state).toBe("register");
  });

  it("asks a registered team to pay once payment opens, with its deadline when known", () => {
    expect(step({ team: true, registered: true }, during)).toEqual({
      state: "teamHome", label: "Buka halaman tim", href: daftar, note: "Gelombang dan harga timmu sudah terkunci. Pembayaran dibuka di halaman tim.",
    });
    expect(step({ team: true, registered: true, paymentOpen: true }, during)).toEqual({ state: "pay", label: "Bayar pendaftaran", href: daftar });
    expect(step({ team: true, registered: true, paymentOpen: true, payBy: at("2026-12-12T23:59:00+07:00") }, during)).toEqual({
      state: "pay", label: "Bayar pendaftaran", href: daftar, note: "Bayar sebelum Sabtu, 12 Desember 2026, 23.59 WIB.",
    });
    // A locked price can still be paid after registration closes.
    expect(step({ team: true, registered: true, paymentOpen: true }, after)?.state).toBe("pay");
  });

  it("sends a paid team to its team home until submissions open", () => {
    for (const now of [during, after]) {
      expect(step({ team: true, registered: true, paid: true, paymentOpen: true }, now)).toEqual({ state: "teamHome", label: "Buka halaman tim", href: daftar, note: "Timmu sudah terdaftar dan lunas." });
    }
  });
});

describe("reading league.mine for the button", () => {
  const team = { _id: "t", name: "Tim", track: "software", trackName: "Software Development", captain: true, inviteCode: null, trackLocked: false, standing: "forming", size: { min: 2, max: 4 }, members: [] } as never;
  const profile = { fullName: "Rania Putri", institutionKind: "campus" as const, campus: "IPB University", studyProgram: "Ilmu Komputer" };

  it("tells a guest, an account without a profile and a participant apart, and leaves a refused account alone", () => {
    expect(visitorFromMine({ eligible: false, reason: "signedOut" })).toEqual(guestVisitor);
    expect(visitorFromMine({ eligible: false, reason: "profile", prefill: null as never, teamName: null })).toEqual({ ...guestVisitor, signedIn: true });
    expect(visitorFromMine({ eligible: false, reason: "deactivated" })).toBeNull();
    expect(visitorFromMine({ eligible: true, openEarly: false, member: false, profile, team: null })).toEqual({ ...guestVisitor, signedIn: true, profile: true, openEarly: false });
    expect(visitorFromMine({ eligible: true, openEarly: true, member: false, profile, team })).toEqual({ ...guestVisitor, signedIn: true, profile: true, team: true, openEarly: true });
  });
});

describe("the guidebook, rubric and helpdesk links", () => {
  it("lists each link once it is set, and none while all are null", () => {
    expect(leagueLinks({ guidebookUrl: null, rubricUrl: null, helpdeskUrl: null })).toEqual([]);
    expect(leagueLinks({ guidebookUrl: null, rubricUrl: "https://r.example", helpdeskUrl: null })).toEqual([{ key: "rubric", label: "Lihat rubrik penilaian", href: "https://r.example" }]);
    expect(leagueLinks({ guidebookUrl: "https://g.example", rubricUrl: "https://r.example", helpdeskUrl: "https://h.example" }).map((link) => link.key)).toEqual(["guidebook", "rubric", "helpdesk"]);
  });
});
