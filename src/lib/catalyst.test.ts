import { describe, expect, it } from "vitest";
import { catalyst, catalystCourseJsonLd, catalystDescription, catalystEventJsonLd, oprecState } from "gdgoc-api/packages/shared/src/lib/catalyst";

/** An ISO date, or a day and month as `dayLabel` and `rangeLabel` write them ("2 November", "2–22 November"). */
const anyDate = /\d{4}-\d{2}-\d{2}|\d{1,2}(–\d{1,2})? (Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)/;

describe("Catalyst schedule", () => {
  it.each([
    { at: "2026-11-01T23:59:59", state: "upcoming" },
    { at: "2026-11-02T00:00:00", state: "open" },
    { at: "2026-11-22T23:59:59", state: "open" },
    { at: "2026-11-23T00:00:00", state: "closed" },
    { at: "2026-11-28T23:59:59", state: "closed" },
    { at: "2026-11-29T00:00:00", state: "announced" },
  ])("has the oprec $state at $at WIB", ({ at, state }) => {
    expect(oprecState(Date.parse(`${at}+07:00`))).toBe(state);
  });

  it("keeps the timeline in order and in step with the oprec, announcement and session dates", () => {
    const starts = catalyst.timeline.map((step) => step.start);
    expect([...starts].sort()).toEqual(starts);
    expect(catalyst.timeline[0]).toMatchObject({ start: catalyst.oprec.opensAt, end: catalyst.oprec.closesAt });
    expect(catalyst.timeline[1].start).toBe(catalyst.announcedAt);
    expect(catalyst.timeline[2]).toMatchObject({ start: catalyst.sessions.start, end: catalyst.sessions.end });
  });

  it("runs every session on a Sunday", () => {
    for (const day of [catalyst.sessions.start, catalyst.sessions.end]) expect(new Date(`${day}T00:00:00Z`).getUTCDay()).toBe(0);
  });
});

describe("Catalyst schedule on hold (#210)", () => {
  it("follows the switch by default, and gives no date in the note that the schedule will follow", () => {
    expect(catalystDescription()).toBe(catalystDescription(catalyst.scheduleOnHold));
    expect(catalystCourseJsonLd()).toEqual(catalystCourseJsonLd(catalyst.scheduleOnHold));
    expect(catalyst.scheduleToFollow).not.toMatch(anyDate);
  });

  it("describes the program without a date while on hold, and with the oprec dates once it is not", () => {
    expect(catalystDescription(true)).toBe(catalyst.summary);
    expect(catalystDescription(true)).not.toMatch(anyDate);
    expect(catalystDescription(false)).toBe(`${catalyst.summary} Pendaftaran 2–22 November 2026.`);
  });

  it("leaves every date out of the structured data while on hold", () => {
    const course = catalystCourseJsonLd(true);
    expect(course).toMatchObject({ "@type": "Course", description: catalyst.summary, isAccessibleForFree: true });
    expect(course.hasCourseInstance).toBeUndefined();
    expect(JSON.stringify(course)).not.toMatch(anyDate);
    expect(catalystEventJsonLd(true)).toBeNull();
  });
});

describe("Catalyst structured data", () => {
  it("gives the course its online Sunday sessions once the schedule is set", () => {
    const { count, start, end } = catalyst.sessions;
    expect(catalystCourseJsonLd(false).hasCourseInstance).toMatchObject({ courseMode: "Online", startDate: start, endDate: end, courseSchedule: { repeatCount: count } });
  });

  it("describes the sessions as one online event", () => {
    const event = catalystEventJsonLd(false);
    expect(event).toMatchObject({ "@type": "Event", startDate: catalyst.sessions.start, endDate: catalyst.sessions.end, eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode" });
    expect(event?.location.url).toBe(event?.url);
  });
});
