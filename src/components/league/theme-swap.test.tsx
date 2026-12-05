import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { paletteChecks, themeAsset, type LeagueTheme } from "@/lib/league-theme";
import { TechLeagueContent } from "./content";

// A whole theme, every optional part included, swapped in by replacing `leagueTheme` alone: no other file changes.
const fixture = vi.hoisted(() => {
  const asset = (file: string) => `/league/themes/pasar-malam/${file}`;
  return {
    slug: "pasar-malam",
    name: "Pasar Malam",
    tagline: "Fixture: lampu menyala, level dibuka.",
    palette: { accent: "#7a2e8c", ink: "#ffffff", surface: "#f7f0fa" },
    hero: { src: asset("hero.png"), src2x: asset("hero@2x.png"), width: 480, height: 200, alt: "Pasar malam piksel dengan tiga lapak" },
    sprite: { src: asset("sprite.png"), frames: 4, width: 32, height: 32, x: 48, y: 120, fps: 6 },
    mascot: { src: asset("mascot.png"), size: 64 },
    pattern: { src: asset("pattern.png"), size: 16 },
    printFrames: { certificate: asset("certificate.png"), pass: asset("pass.png") },
  } satisfies LeagueTheme;
});
vi.mock("@/lib/league-theme", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/league-theme")>(), leagueTheme: fixture }));
vi.mock("@/components/header", () => ({ useNavViewer: () => null }));
vi.mock("@/components/experience-provider", () => ({ useExperience: () => ({ animated: true }) }));

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-12-01T10:00:00+07:00"), toFake: ["Date"] });
  window.matchMedia = vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("swapping the season theme (#463)", () => {
  it("is a valid theme: its files in its own folder, its palette at AA", () => {
    expect(fixture.hero.src).toBe(themeAsset("pasar-malam", "hero.png"));
    expect(paletteChecks(fixture).every(({ ratio }) => ratio >= 4.5)).toBe(true);
  });

  it("shows the new name, tagline, colours, hero scene at 1× and 2×, and sprite loop in the cabinet", () => {
    const { container } = render(<TechLeagueContent />);
    const hero = container.querySelector<HTMLElement>(".league-hero")!;
    expect(hero.dataset.theme).toBe("pasar-malam");
    expect(hero.querySelector(".league-marquee")?.textContent).toBe("Pasar Malam");
    expect(hero.querySelector(".league-tagline")?.textContent).toBe(fixture.tagline);
    expect(hero.style.getPropertyValue("--theme-accent")).toBe("#7a2e8c");
    expect(hero.style.getPropertyValue("--theme-surface")).toBe("#f7f0fa");

    const art = hero.querySelector("img")!;
    expect([art.getAttribute("src"), art.getAttribute("srcset"), art.getAttribute("alt"), art.getAttribute("width"), art.getAttribute("fetchpriority")]).toEqual([
      "/league/themes/pasar-malam/hero.png", "/league/themes/pasar-malam/hero.png 1x, /league/themes/pasar-malam/hero@2x.png 2x", fixture.hero.alt, "480", "high",
    ]);
    const sprite = hero.querySelector<HTMLElement>(".league-sprite")!;
    expect(sprite.style.getPropertyValue("--sprite")).toBe("url(/league/themes/pasar-malam/sprite.png)");
    expect(sprite.hasAttribute("data-play")).toBe(true);
    // The scene takes the menu's place.
    expect(hero.querySelector(".league-menu")).toBeNull();
    expect(hero.querySelector(".league-screen")?.getAttribute("data-scene")).toBe("art");
  });

  it("repeats the pattern tile along every divider at twice its size", () => {
    const { container } = render(<TechLeagueContent />);
    const dividers = [...container.querySelectorAll<HTMLElement>(".league-divider")];
    expect(dividers.length).toBeGreaterThan(0);
    for (const divider of dividers) {
      expect(divider.dataset.pattern).toBe("tile");
      expect(divider.style.getPropertyValue("--theme-pattern")).toBe("url(/league/themes/pasar-malam/pattern.png)");
      expect(divider.style.getPropertyValue("--theme-pattern-size")).toBe("32px");
    }
  });
});
