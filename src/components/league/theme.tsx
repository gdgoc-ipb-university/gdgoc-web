import type { CSSProperties, ReactNode } from "react";
import { leagueArt } from "@/lib/league-art";
import { leagueTheme, type LeagueTheme } from "@/lib/league-theme";
import { LeagueMark } from "./mark";
import { PixelArt } from "./pixel-art";
import { LeagueStage } from "./stage";
import { ThemeSprite } from "./theme-sprite";

/**
 * The season theme on the league (#463, #512, PRD section 9): the home's hero and the section dividers, and nothing
 * else. Its colours are custom properties set on these elements only, read only by the theme's block in `globals.css`,
 * so they never reach Daftar or any form.
 */
function themeVars({ palette, pattern }: LeagueTheme) {
  return {
    "--theme-accent": palette.accent,
    "--theme-ink": palette.ink,
    "--theme-surface": palette.surface,
    ...(pattern && { "--theme-pattern": `url(${pattern.src})`, "--theme-pattern-size": `${pattern.size * 2}px` }),
  } as CSSProperties;
}

/** The theme's drawn scene, in the stage's place: on the same grid, standing on the hero's bottom edge, centred. */
function Scene({ hero, sprite }: Required<Pick<LeagueTheme, "hero">> & Pick<LeagueTheme, "sprite">) {
  return <div className="league-scene">
    <div className="league-scene-art" style={{ "--w": hero.width } as CSSProperties}>
      {/* eslint-disable-next-line @next/next/no-img-element -- pixel art at 1× and 2×, scaled nearest-neighbour, which the optimiser would smooth */}
      <img src={hero.src} srcSet={`${hero.src} 1x, ${hero.src2x} 2x`} width={hero.width} height={hero.height} alt={hero.alt} fetchPriority="high" />
      {sprite && <ThemeSprite sprite={sprite} scene={hero} />}
    </div>
  </div>;
}

/**
 * The home's first screen (#512): the lettermark, large, with the title, the theme's tagline and the main button on the
 * paper, above one scene that fills the rest of the viewport. On a phone the mark stands over the copy; on a wide
 * screen it stands beside it. The scene is the theme's hero when it has one, drawn by Media &
 * Creative; until then it is the arena stage composed from the chapter's pixel art (`LeagueStage`). Either way it is
 * still images and CSS, so the hero stays light on phones; the league never loads the main landing's 3D scene.
 */
export function ThemeHero({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  const theme = leagueTheme;
  return <section className="league-hero" style={themeVars(theme)} data-theme={theme.slug} data-scene={theme.hero ? "art" : "stage"}>
    <div className="league-hero-copy">
      {/* The league's crest (#543): the large lettermark between two laurels, with sparks off its top corners. */}
      <div className="league-crest" aria-hidden="true">
        <PixelArt art={leagueArt.laurel} className="league-laurel" priority />
        <LeagueMark />
        <PixelArt art={leagueArt.laurel} className="league-laurel league-laurel-right" priority />
      </div>
      <div className="league-hero-text">
        {heading}
        <p className="league-tagline">{theme.tagline}</p>
        {children}
      </div>
    </div>
    {theme.hero ? <Scene hero={theme.hero} sprite={theme.sprite} /> : <LeagueStage />}
  </section>;
}

/** A divider between a page's sections: the theme's pattern tile, or a pixel line in its accent without one. */
export function ThemeDivider() {
  const theme = leagueTheme;
  return <div className="league-divider" style={themeVars(theme)} data-pattern={theme.pattern ? "tile" : "line"} aria-hidden="true" />;
}
