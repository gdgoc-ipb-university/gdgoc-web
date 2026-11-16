import { describe, expect, it } from "vitest";
import { catalyst } from "./catalyst";
import {
  chapterAt,
  laneRows,
  milestoneExtent,
  milestoneStatus,
  nextActiveStep,
  roadPoint,
  spanPosition,
  storyQuery,
  timelineSpan,
  timelineSteps,
  wibDate,
  type RoadChapter,
} from "./journey";
import { techLeague } from "./tech-league";

describe("mission step activation", () => {
  it("activates the step crossing the middle of the screen", () => {
    expect(nextActiveStep([false, true, false], 0)).toBe(1);
    expect(nextActiveStep([false, false, true], 1)).toBe(2);
    expect(nextActiveStep([true, false, false], 2)).toBe(0);
  });

  it("keeps the current step while it is still in the band, so two steps crossing together never flicker", () => {
    expect(nextActiveStep([true, true, false], 0)).toBe(0);
    expect(nextActiveStep([false, true, true], 2)).toBe(2);
  });

  it("picks the step nearest the current one when it has left the band and several are in it", () => {
    expect(nextActiveStep([true, false, true, false], 3)).toBe(2);
    expect(nextActiveStep([true, false, false, true], 1)).toBe(0);
  });

  it("keeps the last scene between steps and past either end", () => {
    expect(nextActiveStep([false, false, false], 2)).toBe(2);
    expect(nextActiveStep([false, false, false], 0)).toBe(0);
  });

  it("reports no step when asked not to keep one", () => {
    expect(nextActiveStep([false, false, false], 1, false)).toBe(-1);
    expect(nextActiveStep([false, true, false], -1, false)).toBe(1);
  });

  it("names the chapter the eye line is in", () => {
    const tops = [80, 880, 2880];
    expect(chapterAt(tops, -505)).toBe(-1);
    expect(chapterAt(tops, 80)).toBe(0);
    expect(chapterAt(tops, 879)).toBe(0);
    expect(chapterAt(tops, 1495)).toBe(1);
    expect(chapterAt(tops, 9000)).toBe(2);
    expect(chapterAt([], 100)).toBe(-1);
  });

  it("asks only for a wide screen; the motion state decides the rest", () => {
    expect(storyQuery).toBe("(min-width: 961px)");
  });
});

describe("timeline status in WIB", () => {
  const oprec = { label: "Pendaftaran (oprec)", start: "2026-11-02", end: "2026-11-22" };
  const announcement = { label: "Pengumuman peserta", start: "2026-11-29" };
  const at = (wib: string) => Date.parse(`${wib}+07:00`);

  it("is upcoming until 00:00 WIB on the first day, even when it is already that day in UTC+8", () => {
    expect(milestoneStatus(at("2026-11-01T23:59:59"), oprec)).toBe("upcoming");
    expect(milestoneStatus(Date.parse("2026-11-01T23:30:00+08:00"), oprec)).toBe("upcoming");
    expect(milestoneStatus(at("2026-11-02T00:00:00"), oprec)).toBe("current");
  });

  it("is current through the end of its last day in WIB, then done", () => {
    expect(milestoneStatus(at("2026-11-22T23:59:59"), oprec)).toBe("current");
    expect(milestoneStatus(at("2026-11-23T00:00:00"), oprec)).toBe("done");
    // 22:00 UTC on the 22nd is already 05:00 WIB on the 23rd.
    expect(milestoneStatus(Date.parse("2026-11-22T22:00:00Z"), oprec)).toBe("done");
  });

  it("treats a one-day milestone as current for that whole WIB day", () => {
    expect(milestoneStatus(at("2026-11-28T23:59:59"), announcement)).toBe("upcoming");
    expect(milestoneStatus(at("2026-11-29T12:00:00"), announcement)).toBe("current");
    expect(milestoneStatus(at("2026-11-30T00:00:00"), announcement)).toBe("done");
  });

  it("reads today's date in WIB", () => {
    expect(wibDate(Date.parse("2026-11-04T17:30:00Z"))).toBe("2026-11-05");
    expect(wibDate(Date.parse("2026-11-04T16:59:59Z"))).toBe("2026-11-04");
  });
});

describe("timeline span", () => {
  const span = timelineSpan([...catalyst.timeline, ...techLeague.timeline]);

  it("covers whole months from the first milestone to the last, November 2026 to May 2027", () => {
    expect(span.months.map((month) => `${month.label} ${month.year}`)).toEqual([
      "Nov 2026", "Des 2026", "Jan 2027", "Feb 2027", "Mar 2027", "Apr 2027", "Mei 2027",
    ]);
    expect(span.start).toBe(Date.parse("2026-11-01T00:00:00+07:00"));
    expect(span.end).toBe(Date.parse("2027-06-01T00:00:00+07:00"));
    expect(span.months.reduce((sum, month) => sum + month.share, 0)).toBeCloseTo(1, 10);
    expect(span.months[2].share / span.months[3].share).toBeCloseTo(31 / 28, 10);
  });

  it("places milestones and today to scale", () => {
    expect(spanPosition(span, span.start)).toBe(0);
    expect(spanPosition(span, span.end)).toBe(1);
    const oprec = milestoneExtent(span, catalyst.timeline[0]);
    expect(oprec.left).toBeCloseTo(1 / 212, 10);
    expect(oprec.width).toBeCloseTo(21 / 212, 10);
    expect(milestoneExtent(span, catalyst.timeline[1]).width).toBeCloseTo(1 / 212, 10);
  });
});

describe("timeline steps and rows", () => {
  const span = timelineSpan([...catalyst.timeline, ...techLeague.milestones]);
  const rows = (milestones: readonly { label: string; start: string; end?: string }[]) =>
    laneRows(timelineSteps(milestones).map((step) => milestoneExtent(span, step)), 0.03);

  it("shows each Catalyst item, which has no phases", () => {
    expect(timelineSteps(catalyst.timeline)).toEqual(catalyst.timeline.map(({ label, start, ...rest }) => ({ label, start, ...("end" in rest ? { end: rest.end } : {}) })));
  });

  it("shows each of Tech League's five milestones, from registration to the awarding", () => {
    expect(timelineSteps(techLeague.milestones)).toEqual(techLeague.milestones);
    expect(timelineSteps(techLeague.milestones).map((step) => step.label)).toEqual([
      "Registrasi", "Pengumpulan karya", "Seleksi karya", "Final (daring)", "Awarding (luring)",
    ]);
  });

  it("shows one step per phase for a timeline that names them, spanning its items", () => {
    const phases = [...new Set(techLeague.timeline.map((item) => item.phase))];
    const steps = timelineSteps(techLeague.timeline);
    expect(steps.map((step) => step.label)).toEqual(phases);
    for (const step of steps) {
      const items = techLeague.timeline.filter((item) => item.phase === step.label);
      expect(step.start).toBe(items.map((item) => item.start).sort()[0]);
      expect(step.end ?? step.start).toBe(items.map((item) => ("end" in item ? item.end : item.start)).sort().at(-1));
    }
  });

  it("stacks overlapping steps in separate rows and reuses a row once it is clear", () => {
    expect(laneRows([{ left: 0, width: 0.2 }, { left: 0.1, width: 0.2 }, { left: 0.25, width: 0.1 }], 0.03)).toEqual([0, 1, 0]);
    // A one-day step is drawn wider than its date, so the next day's step moves down.
    expect(laneRows([{ left: 0.5, width: 0.005 }, { left: 0.505, width: 0.1 }], 0.03)).toEqual([0, 1]);
    expect(new Set(rows(catalyst.timeline))).toEqual(new Set([0]));
    const league = rows(techLeague.milestones);
    const extents = timelineSteps(techLeague.milestones).map((step) => milestoneExtent(span, step));
    extents.forEach((a, i) => extents.forEach((b, j) => {
      if (i < j && league[i] === league[j]) expect(a.left + Math.max(a.width, 0.03) <= b.left || b.left + Math.max(b.width, 0.03) <= a.left).toBe(true);
    }));
  });
});

describe("the angkot on the road", () => {
  // Two 1000 px wide chapters, 800 and 2000 px tall, under an 80 px start line; a 28 px road; 320 px to cross a top.
  const chapters: RoadChapter[] = [
    { top: 80, left: 20, width: 1000, height: 800, side: "right" },
    { top: 880, left: 20, width: 1000, height: 2000, side: "left" },
  ];
  const point = (line: number) => roadPoint(chapters, 28, line, 320);

  it("waits at the start line, facing along the first chapter's top", () => {
    expect(point(-Infinity)).toEqual({ x: 34, y: 94, heading: "right" });
    expect(point(0)).toEqual(point(80));
  });

  it("drives across a short chapter's top during its first quarter, then down its side", () => {
    expect(point(80 + 100)).toEqual({ x: 520, y: 94, heading: "right" });
    expect(point(80 + 200)).toEqual({ x: 1006, y: 94, heading: "down" });
    expect(point(80 + 500)).toEqual({ x: 1006, y: 94 + (800 - 14) / 2, heading: "down" });
  });

  it("crosses a tall chapter's top within the turn distance, so it stays near the reader", () => {
    expect(point(880 + 160)).toEqual({ x: 520, y: 894, heading: "left" });
    const down = point(880 + 1000);
    expect(down.heading).toBe("down");
    expect(880 + 1000 - down.y).toBeLessThan(320);
  });

  it("carries on into the next chapter where the road turns, heading the other way", () => {
    const end = point(879.999);
    expect(end.x).toBe(1006);
    expect(end.y).toBeCloseTo(880, 1);
    expect(point(880)).toEqual({ x: 1006, y: 894, heading: "left" });
  });

  it("stops one road width short of the finish line", () => {
    expect(point(9000)).toEqual({ x: 34, y: 880 + 2000 - 28, heading: "down" });
  });
});
