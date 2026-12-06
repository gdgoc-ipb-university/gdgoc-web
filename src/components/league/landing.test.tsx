import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { leagueArt } from "@/lib/league-art";
import { techLeague } from "@/lib/tech-league";
import { LeagueLanding, signDate } from "./landing";

vi.mock("@/components/header", () => ({ useNavViewer: () => null }));
afterEach(() => { cleanup(); vi.useRealTimers(); });

const clock = (wib: string) => vi.useFakeTimers({ now: Date.parse(`${wib}+07:00`), toFake: ["Date", "setInterval", "clearInterval"] });

describe("the league's home (#512)", () => {
  it("gives each screen one heading, at most one line under it, and at most one button", () => {
    clock("2026-12-08T10:00:00");
    const { container } = render(<LeagueLanding />);
    expect(screen.getAllByRole("heading").map((heading) => [heading.tagName, heading.textContent])).toEqual([["H1", "Tech League"], ["H2", "Tiga kategori"], ["H2", "Rp69.000 per tim"], ["H2", "Tanya jawab"]]);
    const screens = [...container.querySelectorAll<HTMLElement>(".league-hero, .league-story")];
    expect(screens).toHaveLength(4);
    for (const part of screens) {
      expect(part.querySelectorAll("h1, h2")).toHaveLength(1);
      expect(part.querySelectorAll("p.league-tagline, p.league-story-line").length).toBeLessThanOrEqual(1);
      expect(part.querySelectorAll(".button").length).toBeLessThanOrEqual(1);
    }
    // The one button is the hero's, with its note on where registration stands.
    expect(within(screen.getByRole("status")).getByRole("link", { name: /^Daftar/ }).classList.contains("button")).toBe(true);
    expect(screen.getByRole("status").textContent).toContain("Pendaftaran tim dibuka sampai Senin, 4 Januari 2027, 23.59 WIB.");
  });

  it("shows the three categories as three scenes, each described once", () => {
    clock("2026-12-08T10:00:00");
    render(<LeagueLanding />);
    const list = screen.getByRole("heading", { name: "Tiga kategori" }).closest("section")!.querySelector("ul")!;
    const items = within(list).getAllByRole("listitem");
    expect(items.map((item) => item.querySelector("span")?.textContent)).toEqual([...techLeague.categories]);
    // Each scene leads to its category's page (#549).
    expect(items.map((item) => item.querySelector("a")?.getAttribute("href"))).toEqual(["/league/kategori/software-development", "/league/kategori/ui-ux-design", "/league/kategori/business-plan"]);
    const scenes = items.map((item) => item.querySelector("img")!);
    expect(scenes.map((scene) => scene.getAttribute("src"))).toEqual([leagueArt.sceneSoftware.src, leagueArt.sceneUiux.src, leagueArt.sceneBusiness.src]);
    for (const scene of scenes) {
      expect(scene.getAttribute("alt")).toMatch(/\S{4,}/);
      // Below the first screen: loaded when near, with its size reserved.
      expect([scene.getAttribute("loading"), scene.getAttribute("width"), scene.getAttribute("height")]).toEqual(["lazy", expect.stringMatching(/^\d+$/), expect.stringMatching(/^\d+$/)]);
    }
  });

  it("stands the season's milestones along the road as signs, from the configuration", () => {
    clock("2026-12-08T10:00:00");
    render(<LeagueLanding />);
    const road = screen.getByRole("heading", { name: /per tim$/ }).closest("section")!;
    expect(within(road).getAllByRole("listitem").map((sign) => [sign.querySelector("time")?.getAttribute("datetime"), sign.querySelector("time")?.textContent, sign.querySelector("span")?.textContent]))
      .toEqual(techLeague.milestones.map((step) => [step.start, signDate(step.start), step.label]));
    expect(road.querySelector(".league-story-line")?.textContent).toBe("Harga gelombang awal berlaku sampai Rabu, 9 Desember.");
    // Gogo on the road is decoration.
    expect(road.querySelector("img.league-runner")?.getAttribute("alt")).toBe("");
  });

  it("is about the dates alone once no price applies", () => {
    clock("2027-01-05T00:00:00");
    render(<LeagueLanding />);
    expect(screen.getByRole("heading", { level: 2, name: "Lima tanggal penting" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /per tim$/ })).toBeNull();
    expect(techLeague.milestones).toHaveLength(5);
  });

  it("writes a signpost's date short", () => {
    expect(signDate("2026-12-07")).toBe("7 Des");
    expect(signDate("2027-01-30")).toBe("30 Jan");
  });

  it("passes axe", async () => {
    clock("2026-12-08T10:00:00");
    const { container } = render(<main><LeagueLanding /></main>);
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations).toEqual([]);
  });
});
