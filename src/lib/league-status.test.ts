import { describe, expect, it } from "vitest";
import { guestAction, guestVisitor, leagueAction, leagueLinks, visitorFromMine, type LeagueVisitor } from "./league-status";

const at = (iso: string) => Date.parse(iso);
const before = at("2026-12-01T10:00:00+07:00");
const during = at("2026-12-12T10:00:00+07:00");
const after = at("2027-01-07T00:00:00+07:00");
const visitor = (fields: Partial<LeagueVisitor>): LeagueVisitor => ({ ...guestVisitor, signedIn: true, profile: true, ...fields });
const step = (fields: Partial<LeagueVisitor>, now: number) => leagueAction(visitor(fields), now);
const daftar = "/league/daftar";
const peserta = "/league/peserta";
const pendaftaran = "/league/peserta/pendaftaran";
const lastSecond = at("2026-12-07T13:59:59+07:00");
const opening = at("2026-12-07T14:00:00+07:00");
const soon = { state: "opensSoon", label: "Dibuka 14.00 WIB", href: null, note: "Pendaftaran dibuka Senin, 7 Desember 2026, 14.00 WIB." };

describe("the league's main button (PRD 8.1)", () => {
  it("says when registration opens, as text, to a signed-out visitor until 14.00 WIB, then asks them to register until it closes", () => {
    for (const now of [before, lastSecond]) expect(leagueAction(guestVisitor, now)).toEqual(soon);
    for (const now of [opening, during]) expect(leagueAction(guestVisitor, now)).toMatchObject({ state: "signIn", label: "Daftar", href: daftar });
    expect(leagueAction(guestVisitor, after)).toBeNull();
    // Staging's development deployment opens sign-in early.
    expect(leagueAction({ ...guestVisitor, openEarly: true }, lastSecond)).toMatchObject({ state: "signIn", href: daftar });
    // The landing and the category pages say "Daftar Sekarang"; the opening time stays as it is.
    expect(guestAction(opening, "Daftar Sekarang")).toMatchObject({ state: "signIn", label: "Daftar Sekarang" });
    expect(guestAction(lastSecond, "Daftar Sekarang")).toEqual(soon);
  });

  it("asks a signed-in visitor without a participant profile to complete it once registration opens", () => {
    expect(step({ profile: false }, lastSecond)).toEqual(soon);
    for (const now of [opening, during]) expect(step({ profile: false }, now)).toMatchObject({ state: "profile", href: daftar });
    expect(step({ profile: false, openEarly: true }, before)?.state).toBe("profile");
    expect(step({ profile: false }, after)).toBeNull();
  });

  it("says when teams form before 7 December, then asks to form a team until registration closes", () => {
    expect(step({}, before)).toMatchObject({ state: "teamsUpcoming", label: "Tim dibentuk mulai 7 Desember", href: peserta });
    expect(step({}, at("2026-12-06T23:59:59.999+07:00"))?.state).toBe("teamsUpcoming");
    expect(step({}, at("2026-12-07T13:59:59.999+07:00"))?.state).toBe("teamsUpcoming");
    expect(step({}, at("2026-12-07T14:00:00+07:00"))).toMatchObject({ state: "formTeam", href: peserta });
    expect(step({}, at("2027-01-04T23:59:59.999+07:00"))?.state).toBe("formTeam");
    expect(step({}, after)).toBeNull();
    // Staging's development deployment forms teams early.
    expect(step({ openEarly: true }, before)?.state).toBe("formTeam");
  });

  it("asks a team that has not registered to finish registering, and a teammate without a profile to complete it first", () => {
    expect(step({ team: true }, during)).toMatchObject({ state: "register", href: peserta });
    expect(step({ team: true, profile: false }, during)?.state).toBe("profile");
    expect(step({ team: true, profile: false }, before)?.state).toBe("opensSoon");
    expect(step({ team: true, profile: false, openEarly: true }, before)?.state).toBe("profile");
  });

  it("sends a team that cannot register yet, or any more, to its team home with the day, date, hour and WIB", () => {
    expect(step({ team: true }, before)).toMatchObject({ state: "teamHome", href: peserta, note: "Pendaftaran tim dibuka Senin, 7 Desember 2026, 14.00 WIB." });
    expect(step({ team: true }, after)).toMatchObject({ state: "teamHome", href: peserta, note: "Pendaftaran tim sudah ditutup Senin, 4 Januari 2027, 23.59 WIB." });
    expect(step({ team: true, openEarly: true }, before)?.state).toBe("register");
  });

  it("asks a registered team to pay once payment opens, with its deadline when known", () => {
    expect(step({ team: true, registered: true }, at("2026-12-06T10:00:00+07:00"))).toMatchObject({
      state: "teamHome", href: peserta, note: "Gelombang dan harga timmu sudah terkunci. Pembayaran dibuka di Dashboard Peserta mulai Senin, 7 Desember 2026, 00.00 WIB.",
    });
    // Past the day without Ngonlenin's key (#461): no date in the past.
    expect(step({ team: true, registered: true }, during)?.note).toBe("Gelombang dan harga timmu sudah terkunci. Pembayaran segera dibuka di Dashboard Peserta.");
    expect(step({ team: true, registered: true, paymentOpen: true }, during)).toEqual({ state: "pay", label: expect.any(String), href: pendaftaran });
    expect(step({ team: true, registered: true, paymentOpen: true, payBy: at("2026-12-12T23:59:00+07:00") }, during)).toMatchObject({
      state: "pay", href: pendaftaran, note: "Bayar sebelum Sabtu, 12 Desember 2026, 23.59 WIB.",
    });
    // A locked price can still be paid after registration closes.
    expect(step({ team: true, registered: true, paymentOpen: true }, after)?.state).toBe("pay");
  });

  it("sends a paid team to its team home until submissions open", () => {
    for (const now of [during, after]) {
      expect(step({ team: true, registered: true, paid: true, paymentOpen: true }, now)).toMatchObject({ state: "teamHome", href: peserta, note: "Timmu sudah terdaftar dan lunas." });
    }
  });
});

describe("reading league.mine for the button", () => {
  const profile = { fullName: "Rania Putri", institutionKind: "campus" as const, campus: "IPB University", studyProgram: "Ilmu Komputer" };
  const team = (fields: object = {}) => ({ _id: "t", name: "Tim", track: "software", trackName: "Software Development", captain: true, inviteCode: null, trackLocked: false, accepted: false, documents: { needed: 6, accepted: 0, waiting: 6, again: 0, missing: 0, complete: false, submitted: true }, standing: "complete", size: { min: 2, max: 4 }, lock: null, registration: null, members: [], ...fields }) as never;
  const eligible = (team: never | null, openEarly = false, paymentConfigured = true, paymentTest = false) => ({ eligible: true as const, openEarly, paymentConfigured, paymentTest, submissionsOpenEarly: false, submissionsClosesAt: Date.parse("2027-01-06T23:59:59.999+07:00"), documentsClosesAt: Date.parse("2027-01-04T23:59:59.999+07:00"), member: false, profile, removal: null, team });
  const withoutProfile = (teamName: string | null, openEarly = false) => ({ eligible: false as const, reason: "profile" as const, openEarly, prefill: null as never, teamName });
  // Registered on 6 December where the deployment opens teams early, before payment opened: its deadline is 12 December.
  const lock = { wave: "early", price: null, payBy: at("2026-12-12T23:59:59.999+07:00"), lockedAt: at("2026-12-06T09:30:00+07:00") };
  const signedIn = { ...guestVisitor, signedIn: true };
  const participant = { ...signedIn, profile: true, payBy: null, openEarly: false };

  it("tells a guest, an account without a participant profile, in a team or not, and a refused account apart", () => {
    expect(visitorFromMine({ eligible: false, reason: "signedOut", openEarly: false }, during)).toEqual({ ...guestVisitor, openEarly: false });
    expect(visitorFromMine(withoutProfile(null), during)).toEqual({ ...signedIn, openEarly: false });
    expect(visitorFromMine(withoutProfile("Tim Hujan"), during)).toEqual({ ...signedIn, team: true, openEarly: false });
    expect(visitorFromMine(withoutProfile(null, true), before)).toEqual({ ...signedIn, openEarly: true });
    expect(visitorFromMine({ eligible: false, reason: "deactivated" }, during)).toBeNull();
  });

  it("reads a participant's team and staging's early opening", () => {
    expect(visitorFromMine(eligible(null), before)).toEqual(participant);
    expect(visitorFromMine(eligible(null, true), before)).toEqual({ ...participant, openEarly: true });
    expect(visitorFromMine(eligible(team()), during)).toEqual({ ...participant, team: true, paymentOpen: true });
  });

  it("reads Daftar's lock, payment opening on 7 December, the deadline, a lapse and a payment", () => {
    const registered = { ...participant, team: true, registered: true, payBy: lock.payBy };
    expect(visitorFromMine(eligible(team({ lock })), at("2026-12-06T23:59:59+07:00"))).toEqual(registered);
    expect(visitorFromMine(eligible(team({ lock })), at("2026-12-07T00:00:00+07:00"))).toEqual({ ...registered, paymentOpen: true });
    expect(visitorFromMine(eligible(team({ lock })), at("2026-12-13T00:00:00+07:00"))).toEqual({ ...registered, registered: false, paymentOpen: true });
    expect(visitorFromMine(eligible(team({ lock, registration: { paid: true } })), during)).toEqual({ ...registered, paid: true, paymentOpen: true });
    // Paid through Ngonlenin (#461).
    expect(visitorFromMine(eligible(team({ lock, paid: { amount: 150000, paidAt: during, reference: "TL23456789ABCDEFGHJK", method: "qris" } })), during)).toEqual({ ...registered, paid: true, paymentOpen: true });
    // Staff imported an unpaid registration from Program & Development's form: registered, with no deadline from Daftar.
    expect(visitorFromMine(eligible(team({ registration: { paid: false } })), during)).toEqual({ ...participant, team: true, registered: true, paymentOpen: true });
  });

  it("never says Bayar pendaftaran while the deployment has no Ngonlenin key (#461)", () => {
    const unconfigured = eligible(team({ lock }), false, false);
    expect(visitorFromMine(unconfigured, during)).toMatchObject({ registered: true, paymentOpen: false });
    expect(leagueAction(visitorFromMine(unconfigured, during)!, during)).toMatchObject({
      state: "teamHome", href: peserta, note: "Gelombang dan harga timmu sudah terkunci. Pembayaran segera dibuka di Dashboard Peserta.",
    });
    expect(leagueAction(visitorFromMine(unconfigured, at("2026-12-06T10:00:00+07:00"))!, at("2026-12-06T10:00:00+07:00"))?.note).toMatch(/mulai Senin, 7 Desember 2026/);
  });

  it("opens payment early only under staging's LEAGUE_PAYMENT_TEST, and still needs the key", () => {
    const before = at("2026-12-06T10:00:00+07:00");
    expect(visitorFromMine(eligible(team({ lock })), before)?.paymentOpen).toBe(false);
    expect(visitorFromMine(eligible(team({ lock }), false, true, true), before)?.paymentOpen).toBe(true);
    expect(visitorFromMine(eligible(team({ lock }), false, false, true), before)?.paymentOpen).toBe(false);
  });
});

describe("the rubric and helpdesk links", () => {
  it("lists each link once it is set, and none while all are null; the guidebooks show on their own (#512)", () => {
    const guidebooks = { general: "https://g.example/umum.pdf", software: null, uiux: null, business: null };
    expect(leagueLinks({ guidebooks, rubricUrl: null, helpdeskUrl: null })).toEqual([]);
    expect(leagueLinks({ guidebooks, rubricUrl: "https://r.example", helpdeskUrl: null })).toMatchObject([{ key: "rubric", href: "https://r.example" }]);
    expect(leagueLinks({ guidebooks, rubricUrl: "https://r.example", helpdeskUrl: "https://h.example" }).map((link) => link.key)).toEqual(["rubric", "helpdesk"]);
  });
});
