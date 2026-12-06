import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import FaqPage from "@/app/league/faq/page";
import SchedulePage from "@/app/league/jadwal/page";
import { leagueArt } from "@/lib/league-art";
import { LeagueOpening } from "./opening";

vi.mock("@/components/header", () => ({ useNavViewer: () => null }));
vi.mock("@/components/league/header", () => ({ LeagueHeader: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {} }) }));

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-12-06T10:00:00+07:00"), toFake: ["Date"] });
  // The portal footer asks whether the system wants reduced motion.
  window.matchMedia = vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("how a league content page opens (#512)", () => {
  it("has the title, one line and one illustration, which is decoration and is fetched at high priority", () => {
    const { container } = render(<LeagueOpening title="Jadwal dan biaya" line="Semua tanggal." art={leagueArt.sceneCalendar} />);
    const opening = container.querySelector(".league-opening")!;
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Jadwal dan biaya");
    expect([...opening.querySelectorAll("p")].map((line) => line.textContent)).toEqual(["Semua tanggal."]);
    const pieces = [...opening.querySelectorAll("img")];
    expect(pieces.map((piece) => [piece.getAttribute("src"), piece.getAttribute("alt"), piece.getAttribute("loading"), piece.getAttribute("fetchpriority"), piece.getAttribute("width"), piece.getAttribute("height")])).toEqual([["/league/art/scene-calendar.png", "", null, "high", "144", "107"]]);
    // Nothing else: no button and no link in the opening.
    expect(opening.querySelector("a, button")).toBeNull();
  });

  it("opens Jadwal with the countdown calendar and Tanya jawab with Gogo the detective, each before the content", () => {
    for (const [Page, title, art, first] of [[SchedulePage, "Jadwal dan biaya", leagueArt.sceneCalendar, "SECTION"], [FaqPage, "Tanya jawab", leagueArt.gogoDetective, "DL"]] as const) {
      const { container, unmount } = render(<Page />);
      const main = container.querySelector("main#main.league-detail")!;
      expect([...main.children].map((child) => child.className)).toEqual(["league-opening", "league-detail-body"]);
      expect(main.querySelectorAll("h1")).toHaveLength(1);
      expect(main.querySelector(".league-opening h1")?.textContent).toBe(title);
      expect(main.querySelector(".league-opening img")?.getAttribute("src")).toBe(art.src);
      expect(main.querySelector(".league-detail-body")?.firstElementChild?.tagName).toBe(first);
      unmount();
    }
  });

  it("marks the timeline's four phases with the four colours in turn", () => {
    const { container } = render(<SchedulePage />);
    expect([...container.querySelectorAll<HTMLElement>(".league-phase")].map((phase) => [phase.querySelector("h3")?.textContent, phase.dataset.color])).toEqual([["Registrasi", "blue"], ["Karya", "red"], ["Seleksi", "yellow"], ["Final", "green"]]);
  });
});
