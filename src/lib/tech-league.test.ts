import { describe, expect, it } from "vitest";
import { indexablePaths, siteUrl } from "./site";
import { payByFor, payByOf, paymentOpen, registrationState, teamRegistrationClosed, teamRegistrationState, techLeague, techLeagueFees, techLeagueJsonLd, waveAt, waveOf } from "./tech-league";

const at = (iso: string) => Date.parse(iso);
const end = (step: { start: string; end?: string }) => step.end ?? step.start;

describe("Tech League schedule", () => {
  it("opens registration at midnight WIB on 7 December and closes it at the end of 4 January, WIB", () => {
    expect(registrationState(at("2026-11-11T12:00:00+07:00"))).toBe("upcoming");
    expect(registrationState(at("2026-12-06T23:59:59+07:00"))).toBe("upcoming");
    expect(registrationState(at("2026-12-06T17:00:00Z"))).toBe("open");
    expect(registrationState(at("2027-01-04T23:59:59+07:00"))).toBe("open");
    expect(registrationState(at("2027-01-04T17:00:00Z"))).toBe("closed");
    // The works deadline, 6 January, is not registration's: no team registers on 5 or 6 January.
    expect(registrationState(at("2027-01-06T12:00:00+07:00"))).toBe("closed");
  });

  it("lets members form and join teams only inside the registration window, WIB, unless a deployment opens it early", () => {
    expect(teamRegistrationState(at("2026-11-29T12:00:00+07:00"))).toBe("upcoming");
    expect(teamRegistrationState(at("2026-12-06T23:59:59.999+07:00"))).toBe("upcoming");
    expect(teamRegistrationState(at("2026-12-07T00:00:00+07:00"))).toBe("open");
    expect(teamRegistrationState(at("2027-01-04T23:59:59.999+07:00"))).toBe("open");
    expect(teamRegistrationState(at("2027-01-05T00:00:00+07:00"))).toBe("closed");
    // Early opening (staging's development deployment only) holds before, during and after the window.
    for (const iso of ["2026-11-29T12:00:00+07:00", "2026-12-20T12:00:00+07:00", "2027-02-01T12:00:00+07:00"]) expect(teamRegistrationState(at(iso), true)).toBe("open");
    expect(teamRegistrationClosed).toEqual({
      upcoming: "Pendaftaran tim Tech League dibuka 7 Desember 2026.",
      closed: "Pendaftaran tim Tech League sudah ditutup pada 4 Januari 2027.",
    });
  });

  it("runs registration from the early wave to the end of the regular one, with no public extension", () => {
    const registration = techLeague.timeline.filter((step) => step.phase === "Registrasi");
    expect(registration.map((step) => [step.label, step.start, end(step)])).toEqual([
      ["Registrasi gelombang awal", "2026-12-07", "2026-12-09"],
      ["Registrasi reguler", "2026-12-10", "2027-01-04"],
    ]);
    expect(registration[0].start).toBe(techLeague.registration.opensAt);
    expect(end(registration.at(-1)!)).toBe(techLeague.registration.closesAt);
    expect(techLeague.description).toContain("dibuka 7 Desember 2026");
  });

  it("keeps each phase together and in date order, ending with the awarding on 30 January", () => {
    const phases = techLeague.timeline.map((step) => step.phase);
    expect(phases.filter((phase, i) => phase !== phases[i - 1])).toEqual(["Registrasi", "Karya", "Seleksi", "Final"]);
    for (const phase of new Set(phases)) {
      const starts = techLeague.timeline.filter((step) => step.phase === phase).map((step) => step.start);
      expect([...starts].sort()).toEqual(starts);
    }
    for (const step of techLeague.timeline) expect(end(step) >= step.start, step.label).toBe(true);
    expect(techLeague.timeline).toHaveLength(13);
    expect(techLeague.timeline.at(-1)).toMatchObject({ label: "Awarding luring", start: "2027-01-30" });
  });

  it("lists the full timeline with the guidebooks' dates and notes, everything by the awarding", () => {
    const rows = techLeague.timeline.map((step) => [step.label, step.start, end(step), "note" in step ? step.note : undefined]);
    expect(rows.slice(2)).toEqual([
      ["Pengerjaan karya", "2026-12-07", "2027-01-06", undefined],
      ["Batas pengumpulan karya dan poster", "2027-01-06", "2027-01-06", "Pukul 23.59 WIB."],
      ["Seleksi preliminary", "2027-01-07", "2027-01-10", "Tiga cabang dinilai bersamaan."],
      ["Pengumuman finalis", "2027-01-11", "2027-01-11", "Lima finalis tiap cabang."],
      ["Voting juara favorit", "2027-01-11", "2027-01-19", "Di Instagram @gdgoc.ipb, lewat poster lima finalis tiap cabang."],
      ["Technical Meeting finalis", "2027-01-12", "2027-01-12", undefined],
      ["Persiapan presentasi final", "2027-01-12", "2027-01-16", undefined],
      ["Batas pitch deck", "2027-01-16", "2027-01-16", "Pukul 23.59 WIB."],
      ["Final daring", "2027-01-17", "2027-01-17", "Minggu, tiga cabang bersamaan."],
      ["Pengumuman hasil akhir", "2027-01-20", "2027-01-20", undefined],
      ["Awarding luring", "2027-01-30", "2027-01-30", "Sabtu. Tempat diumumkan kemudian."],
    ]);
    // Everything happens before Ramadan: nothing after the awarding, and nothing before registration opens.
    for (const step of techLeague.timeline) {
      expect(step.start >= techLeague.registration.opensAt, step.label).toBe(true);
      expect(end(step) <= "2027-01-30", step.label).toBe(true);
    }
  });

  it("gives the landing five steps in order, with registration ending on 4 January", () => {
    expect(techLeague.milestones.map((step) => [step.label, step.start, end(step)])).toEqual([
      ["Registrasi", "2026-12-07", "2027-01-04"],
      ["Pengumpulan karya", "2027-01-06", "2027-01-06"],
      ["Seleksi karya", "2027-01-07", "2027-01-10"],
      ["Final (daring)", "2027-01-17", "2027-01-17"],
      ["Awarding (luring)", "2027-01-30", "2027-01-30"],
    ]);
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
    expect(event.description).toContain("dibuka 7 Desember 2026");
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
    expect(techLeagueFees.per).toBe("team");
  });

  it("cost what Program & Development's guidebooks say per team: Rp69.000 early and Rp79.000 regular", () => {
    expect(techLeagueFees.waves.map(({ key, price }) => [key, price])).toEqual([["early", 69000], ["regular", 79000]]);
  });

  it("change wave at 00:00 WIB on 10 December, and end with registration on 4 January", () => {
    const wave = (iso: string, early = false) => waveAt(at(iso), early)?.key ?? null;
    expect(wave("2026-12-06T23:59:59.999+07:00")).toBeNull();
    expect(wave("2026-12-07T00:00:00+07:00")).toBe("early");
    expect(wave("2026-12-09T23:59:59.999+07:00")).toBe("early");
    expect(wave("2026-12-09T17:00:00Z")).toBe("regular");
    expect(wave("2027-01-04T23:59:59.999+07:00")).toBe("regular");
    expect(wave("2027-01-05T00:00:00+07:00")).toBeNull();
    expect(wave("2027-01-06T12:00:00+07:00")).toBeNull();
    // Staging's early opening reads the days before the first wave as it, and nothing after the last.
    expect(wave("2026-12-01T12:00:00+07:00", true)).toBe("early");
    expect(wave("2027-01-05T00:00:00+07:00", true)).toBeNull();
    expect(waveOf("regular").label).toBe("Gelombang reguler");
  });

  it("give 3 WIB days to pay, from the day payment opens for teams that register before it", () => {
    const payBy = (iso: string) => new Date(payByFor(at(iso))).toISOString();
    expect(techLeagueFees.payment).toEqual({ opensAt: "2026-12-10", windowDays: 3 });
    expect(payBy("2026-12-07T00:00:00+07:00")).toBe(new Date(at("2026-12-12T23:59:59.999+07:00")).toISOString());
    expect(payBy("2026-12-09T23:59:00+07:00")).toBe(new Date(at("2026-12-12T23:59:59.999+07:00")).toISOString());
    expect(payBy("2026-12-10T00:00:00+07:00")).toBe(new Date(at("2026-12-12T23:59:59.999+07:00")).toISOString());
    // A WIB day that is still the day before in UTC.
    expect(payBy("2026-12-15T06:30:00+07:00")).toBe(new Date(at("2026-12-17T23:59:59.999+07:00")).toISOString());
    expect(payBy("2027-01-04T23:00:00+07:00")).toBe(new Date(at("2027-01-06T23:59:59.999+07:00")).toISOString());
  });

  it("keep a stored deadline, and count one that is not stored from the payment settings as they are now", () => {
    const planned = { ...techLeagueFees.payment };
    const before = { lockedAt: at("2026-12-07T09:30:00+07:00") };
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
