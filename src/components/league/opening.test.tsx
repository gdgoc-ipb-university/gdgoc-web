import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import SchedulePage from "@/app/league/jadwal/page";
import { leagueArt } from "@/lib/league-art";
import { LeagueOpening } from "./opening";

vi.mock("@/components/header", () => ({ useNavViewer: () => null }));
vi.mock("@/components/league/header", () => ({ LeagueHeader: () => null }));
vi.mock("@/components/league/footer", () => ({ LeagueFooter: () => null }));

beforeEach(() => { vi.useFakeTimers({ now: Date.parse("2026-12-06T10:00:00+07:00"), toFake: ["Date"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("how the Jadwal page opens (#512)", () => {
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

  it("opens the page with the countdown calendar, before the timeline", () => {
    const { container } = render(<SchedulePage />);
    const main = container.querySelector("main#main.league-detail")!;
    expect(main.firstElementChild?.className).toBe("league-opening");
    expect(main.querySelectorAll("h1")).toHaveLength(1);
    expect(main.querySelector(".league-opening img")?.getAttribute("src")).toBe(leagueArt.sceneCalendar.src);
    expect(main.children[1].id).toBe("jadwal");
  });

  it("marks the timeline's four phases with the four colours in turn", () => {
    const { container } = render(<SchedulePage />);
    expect([...container.querySelectorAll<HTMLElement>(".league-phase")].map((phase) => [phase.querySelector("h3")?.textContent, phase.dataset.color])).toEqual([["Registrasi", "blue"], ["Karya", "red"], ["Seleksi", "yellow"], ["Final", "green"]]);
  });
});
