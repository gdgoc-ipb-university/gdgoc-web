import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { categoryHref, leagueCategories } from "gdgoc-api/packages/shared/src/lib/league-categories";
import { LeagueLanding, signDate } from "./landing";

vi.mock("@/components/header", () => ({ useNavViewer: () => null }));
afterEach(() => { cleanup(); vi.useRealTimers(); });

const clock = (wib: string) => vi.useFakeTimers({ now: Date.parse(`${wib}+07:00`), toFake: ["Date", "setInterval", "clearInterval"] });

describe("the league's home (#512)", () => {
  it("gives each screen one heading, at most one line under it, and at most one button, the hero's", () => {
    clock("2026-12-08T10:00:00");
    const { container } = render(<LeagueLanding />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const screens = [...container.querySelectorAll<HTMLElement>(".league-hero, .league-story")];
    expect(screens.length).toBeGreaterThan(1);
    for (const part of screens) {
      expect(part.querySelectorAll("h1, h2")).toHaveLength(1);
      expect(part.querySelectorAll("p.league-tagline, p.league-story-line").length).toBeLessThanOrEqual(1);
      expect(part.querySelectorAll(".button").length).toBeLessThanOrEqual(1);
    }
    expect(within(screen.getByRole("status")).getByRole("link", { name: /^Daftar/ }).classList.contains("button")).toBe(true);
  });

  it("leads each category's scene to its page, the scene loaded when near with its size reserved", () => {
    clock("2026-12-08T10:00:00");
    const { container } = render(<LeagueLanding />);
    const items = [...container.querySelectorAll<HTMLElement>("[aria-labelledby='league-categories'] li")];
    expect(items.map((item) => item.querySelector("a")?.getAttribute("href"))).toEqual(leagueCategories.map(categoryHref));
    for (const scene of items.map((item) => item.querySelector("img")!)) {
      expect(scene.getAttribute("alt")).toMatch(/\S{4,}/);
      expect([scene.getAttribute("loading"), scene.getAttribute("width"), scene.getAttribute("height")]).toEqual(["lazy", expect.stringMatching(/^\d+$/), expect.stringMatching(/^\d+$/)]);
    }
  });

  it.each([
    { when: "2026-12-08T10:00:00", priced: true },
    { when: "2027-01-05T00:00:00", priced: false },
  ])("puts the fee on the road only while a price applies ($when)", ({ when, priced }) => {
    clock(when);
    render(<LeagueLanding />);
    expect(screen.queryByRole("heading", { name: /per tim$/ }) !== null).toBe(priced);
    expect(screen.queryByText(/Belum termasuk biaya layanan pembayaran\.$/) !== null).toBe(priced);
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
