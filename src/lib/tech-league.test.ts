import { describe, expect, it } from "vitest";
import { indexablePaths, siteUrl } from "./site";
import { payByFor, payByOf, paymentOpen, registrationState, teamRegistrationState, techLeague, techLeagueFees, techLeagueJsonLd, waveAt, waveBreakAt, waveBreakMessage, waveLastDayAt, waveOf, waveOpensAt } from "./tech-league";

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
      expect(end(step) <= "2027-01-31", step.label).toBe(true);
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
    expect(item("Awarding luring")).toMatchObject({ start: "2027-01-31", note: expect.stringMatching(/^Minggu\./) });
    expect(techLeague.milestones[4].start).toBe(item("Awarding luring").start);
  });

  it("describes the competition as one online event, from 7 December 2026 to the awarding on 31 January 2027", () => {
    const event = techLeagueJsonLd();
    expect(event).toMatchObject({ "@type": "Event", startDate: "2026-12-07", endDate: "2027-01-31", url: `${siteUrl}/program/tech-league`, eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode" });
    expect(event.location).toEqual({ "@type": "VirtualLocation", url: event.url });
    expect(event.organizer["@id"]).toBe(`${siteUrl}/#organization`);
    expect(indexablePaths).toContain(techLeague.path);
  });
});

describe("registration waves and the payment window (#459)", () => {
  const at = (iso: string) => Date.parse(iso);
  it("follow the timeline's Registrasi items, opening times included, and cover the registration window's days", () => {
    const items = techLeague.timeline.filter((item) => item.phase === "Registrasi");
    expect(techLeagueFees.waves.map(({ start, opensTime, end }) => ({ start, opensTime, end }))).toEqual(items.map((item) => ({ start: item.start, opensTime: (item as { opensTime?: string }).opensTime, end: (item as { end?: string }).end })));
    expect(techLeagueFees.waves[0].start).toBe(techLeague.registration.opensAt);
    expect(techLeagueFees.waves.at(-1)!.end).toBe(techLeague.registration.closesAt);
  });

  it.each([
    { time: "2026-12-06T23:59:59.999+07:00", early: false, wave: null },
    // The early wave opens with registration, at 14.00 WIB.
    { time: "2026-12-07T13:59:59.999+07:00", early: false, wave: null },
    { time: "2026-12-07T14:00:00+07:00", early: false, wave: "early" },
    { time: "2026-12-09T23:59:59.999+07:00", early: false, wave: "early" },
    // The break (#825): regular opens at 10.00 WIB on 10 December.
    { time: "2026-12-09T17:00:00Z", early: false, wave: null },
    { time: "2026-12-10T09:59:59.999+07:00", early: false, wave: null },
    { time: "2026-12-10T09:59:59.999+07:00", early: true, wave: null },
    { time: "2026-12-10T10:00:00+07:00", early: false, wave: "regular" },
    { time: "2027-01-04T23:59:59.999+07:00", early: false, wave: "regular" },
    { time: "2027-01-05T00:00:00+07:00", early: false, wave: null },
    { time: "2027-01-06T12:00:00+07:00", early: false, wave: null },
    // Staging's early opening reads the days before the first wave as it, and nothing after the last.
    { time: "2026-12-01T12:00:00+07:00", early: true, wave: "early" },
    { time: "2027-01-05T00:00:00+07:00", early: true, wave: null },
  ])("open the early wave at 14.00 WIB on 7 December, open regular at 10.00 WIB on 10 December, and end with registration on 4 January: $wave at $time, early $early", ({ time, early, wave }) => {
    expect(waveAt(at(time), early)?.key ?? null).toBe(wave);
  });

  it.each([
    { time: "2026-12-09T00:00:00+07:00", gap: null },
    { time: "2026-12-09T23:59:59.999+07:00", gap: null },
    { time: "2026-12-10T00:00:00+07:00", gap: "regular" },
    { time: "2026-12-10T09:59:59+07:00", gap: "regular" },
    { time: "2026-12-10T10:00:00+07:00", gap: null },
    // Before registration opens and after it closes there is no break, only "upcoming" or "closed".
    { time: "2026-12-07T13:59:59+07:00", gap: null },
    { time: "2027-01-05T00:00:00+07:00", gap: null },
  ])("have a break from 00.00 to 10.00 WIB on 10 December, before regular opens (#825): $gap at $time", ({ time, gap }) => {
    const found = waveBreakAt(at(time));
    expect(found?.wave.key ?? null).toBe(gap);
    if (found) {
      expect(found).toMatchObject({ last: { key: "early" }, opensAt: at("2026-12-10T10:00:00+07:00") });
      expect(found.opensAt).toBe(waveOpensAt(waveOf("regular")));
      expect(waveBreakMessage(found)).toBe("Gelombang awal sudah ditutup. Registrasi reguler dibuka Kamis, 10 Desember 2026, pukul 10.00 WIB.");
    }
    // Forming and joining teams stay open in the break.
    if (found) expect(teamRegistrationState(at(time))).toBe("open");
  });

  it.each([
    { time: "2026-12-08T23:59:59.999+07:00", last: false },
    { time: "2026-12-09T00:00:00+07:00", last: true },
    { time: "2026-12-09T23:59:59.999+07:00", last: true },
    { time: "2026-12-10T00:00:00+07:00", last: false },
    // The regular wave's last day has no dearer wave after it.
    { time: "2027-01-04T12:00:00+07:00", last: false },
  ])("count the early wave's last day down, from 00.00 to 23.59 WIB on 9 December: $last at $time", ({ time, last }) => {
    const found = waveLastDayAt(at(time));
    expect(found ? { wave: found.wave.key, next: found.next.key, endsAt: found.endsAt } : null)
      .toEqual(last ? { wave: "early", next: "regular", endsAt: at("2026-12-09T23:59:59.999+07:00") } : null);
  });

  it.each([
    { lockedAt: "2026-12-07T14:00:00+07:00", payBy: "2026-12-09T23:59:59.999+07:00" },
    { lockedAt: "2026-12-09T23:59:00+07:00", payBy: "2026-12-11T23:59:59.999+07:00" },
    { lockedAt: "2026-12-10T00:00:00+07:00", payBy: "2026-12-12T23:59:59.999+07:00" },
    // A WIB day that is still the day before in UTC.
    { lockedAt: "2026-12-15T06:30:00+07:00", payBy: "2026-12-17T23:59:59.999+07:00" },
    { lockedAt: "2027-01-04T23:00:00+07:00", payBy: "2027-01-06T23:59:59.999+07:00" },
  ])("give 3 WIB days to pay, counting the day the team registers: $lockedAt pays by $payBy", ({ lockedAt, payBy }) => {
    expect(new Date(payByFor(at(lockedAt))).toISOString()).toBe(new Date(at(payBy)).toISOString());
  });

  it("open payment at 00:00 WIB on 7 December, keep a stored deadline, and give a team that registered before then 12 December", () => {
    expect(paymentOpen(at("2026-12-06T23:59:59.999+07:00"))).toBe(false);
    expect(paymentOpen(at("2026-12-07T00:00:00+07:00"))).toBe(true);
    expect(payByOf({})).toBe(at("2026-12-12T23:59:59.999+07:00"));
    expect(payByOf({ payBy: at("2026-12-13T23:59:59.999+07:00") })).toBe(at("2026-12-13T23:59:59.999+07:00"));
  });
});
