import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rangeLabel } from "@/lib/schedule";
import { techLeague } from "@/lib/tech-league";
import JoinPage from "./bergabung/page";
import FaqPage from "./league/faq/page";
import SchedulePage from "./league/jadwal/page";
import LeaguePage from "./league/page";
import ProgramPage from "./program/page";

vi.mock("@/components/header", () => ({ Header: () => null, useNavViewer: () => null }));
vi.mock("@/components/league/header", () => ({ LeagueHeader: () => null }));
vi.mock("@/components/join-footer", () => ({ JoinFooter: () => null }));
vi.mock("@/components/league/footer", () => ({ LeagueFooter: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));

/**
 * The public pages with the Tech League timeline of Program & Development's guidebook drafts (5 December 2026): the
 * league's Jadwal page lists every item by phase, registration closes on 4 January though works are due on 6 January, and
 * nothing still carries a date from the 4 November timeline (registration from 1 December, the final and the awarding
 * in February).
 */

/** A date only the 4 November timeline had: 1 December 2026, or anything in February 2027. */
const oldDate = /\b1 Desember|2026-12-01|Februari|2027-02-\d\d/;

const jsonLd = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("script[type='application/ld+json']"), (script) => JSON.parse(script.textContent ?? "null"));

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
    expect(status).toContain("Pendaftaran tim dibuka Senin, 7 Desember 2026, 00.00 WIB dan ditutup Senin, 4 Januari 2027, 23.59 WIB.");
    expect(status).not.toContain("6 Januari");
  });

  it("lists every item of the full timeline under its phase on the Jadwal page, with its dates and notes", () => {
    render(<SchedulePage />);
    const schedule = screen.getByRole("heading", { level: 2, name: "Jadwal" }).closest("section")!;
    const phases = within(schedule).getAllByRole("heading", { level: 3 });
    expect(phases.map((heading) => heading.textContent)).toEqual(["Registrasi", "Karya", "Seleksi", "Final"]);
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
    expect(listed).toHaveLength(13);
    for (const note of ["Tiga cabang dinilai bersamaan.", "Lima finalis tiap cabang.", "Di Instagram @gdgoc.ipb, lewat poster lima finalis tiap cabang.", "Minggu, tiga cabang bersamaan.", "Sabtu. Tempat diumumkan kemudian."]) {
      expect(within(schedule).getByText(note).tagName).toBe("SMALL");
    }
    expect(within(schedule).getAllByText("Pukul 23.59 WIB.").map((note) => note.parentElement!.firstChild!.textContent)).toEqual(["Batas pengumpulan karya dan poster", "Batas pitch deck"]);
    expect(within(schedule).queryByText(/Perpanjangan/)).toBeNull();
    expect(within(schedule).getByText("10 Desember 2026 – 4 Januari 2027").nextElementSibling?.textContent).toBe("Registrasi reguler");
    expect(within(schedule).getByText("30 Januari 2027").nextElementSibling?.textContent).toBe("Awarding luringSabtu. Tempat diumumkan kemudian.");
  });

  it("runs the Event from 7 December to 30 January, and opens registration on 7 December in the FAQ page", () => {
    const home = render(<LeaguePage />);
    const [event, trail] = jsonLd(home.container);
    expect(event).toMatchObject({ "@type": "Event", startDate: "2026-12-07", endDate: "2027-01-30", location: { "@type": "VirtualLocation" } });
    expect(trail["@type"]).toBe("BreadcrumbList");
    cleanup();
    const { container } = render(<FaqPage />);
    expect(screen.getByText("Bagaimana cara mendaftar?").closest("details")?.querySelector(".league-ask-a")?.textContent).toContain("Mulai Senin, 7 Desember 2026, 00.00 WIB, bentuk tim");
    const faq = jsonLd(container).find((item) => item["@type"] === "FAQPage");
    expect(faq.mainEntity.find((item: { name: string }) => item.name === "Bagaimana cara mendaftar?").acceptedAnswer.text).toContain("7 Desember 2026");
  });
});

describe.each([
  { path: "/league", Page: LeaguePage, schedule: null },
  { path: "/league/jadwal", Page: SchedulePage, schedule: null },
  { path: "/league/faq", Page: FaqPage, schedule: null },
  { path: "/program", Page: ProgramPage, schedule: "Pendaftaran 7 Desember 2026 – 4 Januari 2027." },
  { path: "/bergabung", Page: JoinPage, schedule: "Pendaftaran tim dibuka 7 Desember 2026 – 4 Januari 2027." },
])("$path", ({ Page, schedule }) => {
  it("carries no date from the 4 November timeline, in the page or its JSON-LD", async () => {
    const { container } = render(await Page());
    expect(container.innerHTML).not.toMatch(oldDate);
    expect(JSON.stringify(jsonLd(container))).not.toMatch(oldDate);
    if (schedule) {
      expect(container.querySelector(`a[href='${techLeague.href}'] .program-schedule`)?.textContent).toBe(schedule);
    }
  });
});
