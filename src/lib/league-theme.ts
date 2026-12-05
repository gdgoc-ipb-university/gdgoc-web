/**
 * The league's season theme (#463, `docs/TECH_LEAGUE_PRD.md` section 9, decision D2): this module and one folder,
 * `public/league/themes/<slug>/`. Swapping the theme changes only these two. The theme lives at the edges: the
 * home's hero and the section dividers read it, through `src/components/league/theme.tsx`. Forms, Daftar, the team
 * home, the submission flow and the staff pages never do.
 *
 * Every part after the palette is optional: without a hero the home shows its composed stage (`LeagueStage`). Sizes are in image pixels
 * at 1×; the art is pixel art, scaled nearest-neighbour. `docs/DESIGN.md` has the brief for Media & Creative.
 */
export type LeagueTheme = {
  /** The folder under `public/league/themes/`, in kebab case. */
  slug: string;
  /** The theme's name, for the Open Graph image and print. */
  name: string;
  /** The season's line, under the title. */
  tagline: string;
  /** Checked for AA contrast in `league-theme.test.ts`: `ink` on `accent`, and `accent` and the page's ink on `surface`. */
  palette: { accent: string; ink: string; surface: string };
  /** The hero scene, at 1× and 2×, behind the home's first screen in the composed stage's place. `alt` describes the scene, or is empty when it adds nothing. */
  hero?: { src: string; src2x: string; width: number; height: number; alt: string };
  /** A loop over the hero: frames side by side in one strip, placed on the scene at `x`, `y` (1× pixels). Stops with motion off or reduced. */
  sprite?: { src: string; frames: number; width: number; height: number; x: number; y: number; fps: number };
  /** Four poses side by side, each `size` square: idle, waiting, success, error. For empty, waiting, success and error states (later milestones). */
  mascot?: { src: string; size: number };
  /** A square tile, repeated along the section dividers at twice its size. */
  pattern?: { src: string; size: number };
  /** The certificate and finalist pass borders (M6 and M7, #182). */
  printFrames?: { certificate?: string; pass?: string };
};

export const mascotPoses = ["idle", "waiting", "success", "error"] as const;

/** Where a theme's part lives: `/league/themes/<slug>/<file>`. */
export const themeAsset = (slug: string, file: string) => `/league/themes/${slug}/${file}`;

/**
 * The 2026/27 season, "Agentic Era", as the guidebook covers name it. Media & Creative have not drawn a hero scene yet,
 * so `hero` is absent and the home shows the arena stage composed from the chapter's pixel art (`LeagueStage`, #512);
 * setting `hero` here replaces that stage with the drawn scene and changes nothing else. Its folder is empty until then.
 */
export const leagueTheme: LeagueTheme = {
  slug: "agentic-era",
  name: "Agentic Era",
  tagline: "Agentic Era: Human-AI Collaboration in the Digital Economy",
  palette: { accent: "#2464e8", ink: "#ffffff", surface: "#faf9f2" },
};

/** The page's own ink and muted text (`--ink` and `--muted` in globals.css), which the hero's copy keeps on the theme's surface. */
export const pageText = { ink: "#172d43", muted: "#596775" };

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG 2 contrast ratio of two `#rrggbb` colours, from 1 to 21. */
export function contrastRatio(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/**
 * The pairs the theme draws as text, each needing 4.5:1 (WCAG 2.2 AA, 1.4.3): `ink` on `accent`, the tagline in
 * `accent` on `surface`, and the title and the status note in the page's ink and muted text on `surface`.
 */
export function paletteChecks({ palette }: Pick<LeagueTheme, "palette">) {
  return [
    { pair: "ink on accent", ratio: contrastRatio(palette.ink, palette.accent) },
    { pair: "accent on surface", ratio: contrastRatio(palette.accent, palette.surface) },
    { pair: "page ink on surface", ratio: contrastRatio(pageText.ink, palette.surface) },
    { pair: "page muted on surface", ratio: contrastRatio(pageText.muted, palette.surface) },
  ];
}
