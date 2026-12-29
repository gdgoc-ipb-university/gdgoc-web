import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rangeLabel } from "gdgoc-api/packages/shared/src/lib/schedule";
import { techLeague } from "gdgoc-api/packages/shared/src/lib/tech-league";
import SchedulePage from "./league/jadwal/page";
import LeaguePage from "./league/page";

vi.mock("@/components/header", () => ({ useNavViewer: () => null }));
vi.mock("@/components/league/header", () => ({ LeagueHeader: () => null }));
vi.mock("@/components/league/footer", () => ({ LeagueFooter: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));

/**
 * The league's pages with the Tech League timeline: the Jadwal page lists every item by phase, and registration closes on
 * 4 January though works are due on 6 January.
 */

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-11T05:00:00Z"));
  // The portal footer asks whether the system wants reduced motion.
  window.matchMedia = vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("the league page", () => {
  it("says when registration opens and closes", () => {
    render(<LeaguePage />);
    const status = screen.getByRole("status").textContent;
    expect(status).toContain("Pendaftaran tim dibuka Senin, 7 Desember 2026, 14.00 WIB dan ditutup Senin, 4 Januari 2027, 23.59 WIB.");
    expect(status).not.toContain("6 Januari");
  });

  it("lists every item of the full timeline under its phase on the Jadwal page, with its dates and notes", () => {
    render(<SchedulePage />);
    const schedule = screen.getByRole("heading", { level: 2, name: "Jadwal" }).closest("section")!;
    const phases = within(schedule).getAllByRole("heading", { level: 3 });
    const listed = phases.flatMap((heading) =>
      Array.from(heading.nextElementSibling!.querySelectorAll("li"), (item) => ({
        phase: heading.textContent,
        date: item.querySelector("time")?.textContent,
        dateTime: item.querySelector("time")?.getAttribute("datetime"),
        text: item.querySelector("span")?.textContent,
      })),
    );
    expect(listed).toEqual(techLeague.timeline.map((step) => ({
      phase: step.phase,
      date: rangeLabel(step.start, "end" in step ? step.end : undefined),
      dateTime: step.start,
      text: step.label + ("note" in step ? step.note : ""),
    })));
  });
});
