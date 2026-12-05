import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio, leagueTheme, paletteChecks, themeAsset, type LeagueTheme } from "./league-theme";

/** Every file a theme names: hero, sprite, mascot, pattern and print frames. */
function themeFiles({ hero, sprite, mascot, pattern, printFrames }: LeagueTheme) {
  return [hero?.src, hero?.src2x, sprite?.src, mascot?.src, pattern?.src, printFrames?.certificate, printFrames?.pass].filter((path) => path !== undefined);
}

describe("league theme (#463)", () => {
  it("measures contrast as WCAG 2 does", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 5);
    expect(contrastRatio("#2464e8", "#2464e8")).toBe(1);
    // The site's blue under white text, as `docs/DESIGN.md` chose it.
    expect(contrastRatio("#2464e8", "#ffffff")).toBeCloseTo(5.17, 2);
  });

  it("keeps the current palette at AA for every pair the hero draws as text", () => {
    for (const { pair, ratio } of paletteChecks(leagueTheme)) expect({ pair, pass: ratio >= 4.5 }).toEqual({ pair, pass: true });
  });

  it("catches a palette that fails", () => {
    const yellow = paletteChecks({ palette: { accent: "#fbbc05", ink: "#ffffff", surface: "#fff8e1" } });
    expect(yellow.filter(({ ratio }) => ratio < 4.5).map(({ pair }) => pair)).toEqual(["ink on accent", "accent on surface"]);
  });

  it("names a folder, and finds every part it names in that folder under public/", () => {
    expect(leagueTheme.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(leagueTheme.name.trim()).not.toBe("");
    expect(leagueTheme.tagline.trim()).not.toBe("");
    for (const path of themeFiles(leagueTheme)) {
      expect(path.startsWith(themeAsset(leagueTheme.slug, ""))).toBe(true);
      expect(existsSync(join(process.cwd(), "public", path))).toBe(true);
    }
  });

  it("ships Agentic Era without art of its own, so the home shows the composed stage", () => {
    // The hero's line under the title is the Lead's, from the mockup of 5 December 2026 (#543); the season keeps its name.
    expect(leagueTheme).toEqual({ slug: "agentic-era", name: "Agentic Era", tagline: "Lomba Karya Teknologi Mahasiswa & Pelajar", palette: expect.any(Object) });
    expect(themeFiles(leagueTheme)).toEqual([]);
  });
});
