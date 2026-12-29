import { describe, expect, it } from "vitest";
import { guestVisitor, leagueAction } from "gdgoc-api/packages/shared/src/lib/league-status";
import { visitorFromMine } from "./league-visitor";

const at = (iso: string) => Date.parse(iso);
const before = at("2026-12-01T10:00:00+07:00");
const during = at("2026-12-12T10:00:00+07:00");
const peserta = "/league/peserta";

describe("reading league.mine for the button", () => {
  const profile = { fullName: "Rania Putri", institutionKind: "campus" as const, campus: "IPB University", studyProgram: "Ilmu Komputer" };
  const team = (fields: object = {}) => ({ id: "t", name: "Tim", track: "software", trackName: "Software Development", captain: true, inviteCode: null, trackLocked: false, accepted: false, documents: { needed: 6, accepted: 0, waiting: 6, again: 0, missing: 0, complete: false, submitted: true }, standing: "complete", size: { min: 2, max: 4 }, lock: null, registration: null, members: [], ...fields }) as never;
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
