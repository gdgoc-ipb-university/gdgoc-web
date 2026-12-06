import { describe, expect, it } from "vitest";
import { indexablePaths, siteUrl } from "./site";
import { payByFor, payByOf, paymentOpen, registrationState, teamRegistrationState, techLeague, techLeagueFees, techLeagueJsonLd, waveAt } from "./tech-league";

const at = (iso: string) => Date.parse(iso);
const end = (step: { start: string; end?: string }) => step.end ?? step.start;

describe("Tech League schedule", () => {
  it.each([
    { time: "2026-11-11T12:00:00+07:00", state: "upcoming" },
    { time: "2026-12-06T23:59:59+07:00", state: "upcoming" },
    // Midnight is no longer the opening (moved to 14.00 WIB on 6 December 2026, #600).
    { time: "2026-12-06T17:00:00Z", state: "upcoming" },
    { time: "2026-12-07T13:59:59.999+07:00", state: "upcoming" },
    { time: "2026-12-07T07:00:00Z", state: "open" },
    { time: "2027-01-04T23:59:59+07:00", state: "open" },
    { time: "2027-01-04T17:00:00Z", state: "closed" },
    // The works deadline, 6 January, is not registration's: no team registers on 5 or 6 January.
    { time: "2027-01-06T12:00:00+07:00", state: "closed" },
  ])("opens registration at 14.00 WIB on 7 December and closes it at the end of 4 January, WIB: $state at $time", ({ time, state }) => {
    expect(registrationState(at(time))).toBe(state);
  });

  it.each([
    { time: "2026-11-29T12:00:00+07:00", early: false, state: "upcoming" },
    { time: "2026-12-06T23:59:59.999+07:00", early: false, state: "upcoming" },
    { time: "2026-12-07T00:00:00+07:00", early: false, state: "upcoming" },
    { time: "2026-12-07T13:59:59.999+07:00", early: false, state: "upcoming" },
    { time: "2026-12-07T14:00:00+07:00", early: false, state: "open" },
    { time: "2027-01-04T23:59:59.999+07:00", early: false, state: "open" },
    { time: "2027-01-05T00:00:00+07:00", early: false, state: "closed" },
    // Early opening (staging's development deployment only) holds before, during and after the window.
    { time: "2026-11-29T12:00:00+07:00", early: true, state: "open" },
    { time: "2026-12-20T12:00:00+07:00", early: true, state: "open" },
    { time: "2027-02-01T12:00:00+07:00", early: true, state: "open" },
  ])("lets members form and join teams only inside the registration window, WIB, unless a deployment opens it early: $state at $time, early $early", ({ time, early, state }) => {
    expect(teamRegistrationState(at(time), early)).toBe(state);
  });

  it("runs registration's timeline items from registration's opening to its close", () => {
    const registration = techLeague.timeline.filter((step) => step.phase === "Registrasi");
    expect(registration[0].start).toBe(techLeague.registration.opensAt);
    expect(end(registration.at(-1)!)).toBe(techLeague.registration.closesAt);
  });

  it("keeps each phase together and in date order", () => {
    const phases = techLeague.timeline.map((step) => step.phase);
    expect(phases.filter((phase, i) => phase !== phases[i - 1])).toEqual(["Registrasi", "Karya", "Seleksi", "Final"]);
    for (const phase of new Set(phases)) {
      const starts = techLeague.timeline.filter((step) => step.phase === phase).map((step) => step.start);
      expect([...starts].sort()).toEqual(starts);
    }
    for (const step of techLeague.timeline) expect(end(step) >= step.start, step.label).toBe(true);
  });

  it("keeps every item between registration's opening and the awarding", () => {
    // Everything happens before Ramadan: nothing after the awarding, and nothing before registration opens.
    for (const step of techLeague.timeline) {
      expect(step.start >= techLeague.registration.opensAt, step.label).toBe(true);
      expect(end(step) <= "2027-01-30", step.label).toBe(true);
    }
  });

  it("puts the landing's steps on the full timeline's days", () => {
    // The same days as the full timeline: regular registration's end, the submission deadline, the preliminary
    // selection, the final and the awarding.
    const item = (label: string) => techLeague.timeline.find((step) => step.label === label)!;
    expect(techLeague.milestones[0].end).toBe(end(item("Registrasi reguler")));
    expect(techLeague.milestones[1].start).toBe(item("Batas pengumpulan karya dan poster").start);
    expect(techLeague.milestones[2]).toMatchObject({ start: item("Seleksi preliminary").start, end: end(item("Seleksi preliminary")) });
    expect(techLeague.milestones[3].start).toBe(item("Final daring").start);
    expect(techLeague.milestones[4].start).toBe(item("Awarding luring").start);
  });

  it("describes the competition as one online event, from 7 December 2026 to the awarding on 30 January 2027", () => {
    const event = techLeagueJsonLd();
    expect(event).toMatchObject({ "@type": "Event", startDate: "2026-12-07", endDate: "2027-01-30", url: `${siteUrl}/program/tech-league`, eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode" });
    expect(event.location).toEqual({ "@type": "VirtualLocation", url: event.url });
    expect(event.organizer["@id"]).toBe(`${siteUrl}/#organization`);
    expect(indexablePaths).toContain(techLeague.path);
  });
});

describe("registration waves and the payment window (#459)", () => {
  const at = (iso: string) => Date.parse(iso);
  it("follow the timeline's Registrasi items and cover the registration window without gaps", () => {
    const items = techLeague.timeline.filter((item) => item.phase === "Registrasi");
    expect(techLeagueFees.waves.map(({ start, end }) => ({ start, end }))).toEqual(items.map((item) => ({ start: item.start, end: (item as { end?: string }).end })));
    expect(techLeagueFees.waves[0].start).toBe(techLeague.registration.opensAt);
    expect(techLeagueFees.waves.at(-1)!.end).toBe(techLeague.registration.closesAt);
  });

  it.each([
    { time: "2026-12-06T23:59:59.999+07:00", early: false, wave: null },
    // The early wave opens with registration, at 14.00 WIB.
    { time: "2026-12-07T13:59:59.999+07:00", early: false, wave: null },
    { time: "2026-12-07T14:00:00+07:00", early: false, wave: "early" },
    { time: "2026-12-09T23:59:59.999+07:00", early: false, wave: "early" },
    { time: "2026-12-09T17:00:00Z", early: false, wave: "regular" },
    { time: "2027-01-04T23:59:59.999+07:00", early: false, wave: "regular" },
    { time: "2027-01-05T00:00:00+07:00", early: false, wave: null },
    { time: "2027-01-06T12:00:00+07:00", early: false, wave: null },
    // Staging's early opening reads the days before the first wave as it, and nothing after the last.
    { time: "2026-12-01T12:00:00+07:00", early: true, wave: "early" },
    { time: "2027-01-05T00:00:00+07:00", early: true, wave: null },
  ])("open the early wave at 14.00 WIB on 7 December, change wave at 00:00 WIB on 10 December, and end with registration on 4 January: $wave at $time, early $early", ({ time, early, wave }) => {
    expect(waveAt(at(time), early)?.key ?? null).toBe(wave);
  });

  it.each([
    { lockedAt: "2026-12-07T14:00:00+07:00", payBy: "2026-12-12T23:59:59.999+07:00" },
    { lockedAt: "2026-12-09T23:59:00+07:00", payBy: "2026-12-12T23:59:59.999+07:00" },
    { lockedAt: "2026-12-10T00:00:00+07:00", payBy: "2026-12-12T23:59:59.999+07:00" },
    // A WIB day that is still the day before in UTC.
    { lockedAt: "2026-12-15T06:30:00+07:00", payBy: "2026-12-17T23:59:59.999+07:00" },
    { lockedAt: "2027-01-04T23:00:00+07:00", payBy: "2027-01-06T23:59:59.999+07:00" },
  ])("give 3 WIB days to pay, from the day payment opens for teams that register before it: $lockedAt pays by $payBy", ({ lockedAt, payBy }) => {
    expect(new Date(payByFor(at(lockedAt))).toISOString()).toBe(new Date(at(payBy)).toISOString());
  });

  it("keep a stored deadline, and count one that is not stored from the payment settings as they are now", () => {
    const planned = { ...techLeagueFees.payment };
    const before = { lockedAt: at("2026-12-07T14:30:00+07:00") };
    const after = { lockedAt: at("2026-12-11T10:00:00+07:00"), payBy: at("2026-12-13T23:59:59.999+07:00") };
    try {
      expect(paymentOpen(at("2026-12-09T23:59:59.999+07:00"))).toBe(false);
      expect(paymentOpen(at("2026-12-10T00:00:00+07:00"))).toBe(true);
      expect(payByOf(before)).toBe(at("2026-12-12T23:59:59.999+07:00"));
      // Payment opens on 14 December instead, with 5 days to pay.
      Object.assign(techLeagueFees.payment, { opensAt: "2026-12-14", windowDays: 5 });
      expect(payByOf(before)).toBe(at("2026-12-18T23:59:59.999+07:00"));
      expect(payByOf(after)).toBe(at("2026-12-13T23:59:59.999+07:00"));
    } finally {
      Object.assign(techLeagueFees.payment, planned);
    }
  });
});
