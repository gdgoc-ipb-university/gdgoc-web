import type { CSSProperties, ReactNode } from "react";
import { PixelIcon } from "@/components/pixel-icons";
import { leagueTheme, type LeagueTheme } from "@/lib/league-theme";
import { techLeague } from "@/lib/tech-league";
import { ThemeSprite } from "./theme-sprite";
import { trackLooks } from "./tracks";

/**
 * The season theme on the landing (#463, PRD section 9): the hero and the section dividers, and nothing else. Its
 * colours are custom properties set on these elements only, read only by the theme's block in `globals.css`, so they
 * never reach the status box, Daftar or any form.
 */
function themeVars({ palette, pattern }: LeagueTheme) {
  return {
    "--theme-accent": palette.accent,
    "--theme-ink": palette.ink,
    "--theme-surface": palette.surface,
    ...(pattern && { "--theme-pattern": `url(${pattern.src})`, "--theme-pattern-size": `${pattern.size * 2}px` }),
  } as CSSProperties;
}

/** The placeholder's screen while the theme has no hero scene: the three tracks as a level-select menu, like #165's cards. */
function LevelMenu() {
  return <div className="league-menu" aria-hidden="true">
    <p>Pilih level</p>
    <ol>{techLeague.categories.map((category, index) => <li key={category} data-color={trackLooks[category].color}>
      <span className="league-menu-cursor">{index === 0 && <PixelIcon name="chevron-right" size={18} />}</span>
      <span className="league-menu-glyph"><PixelIcon name={trackLooks[category].icon} size={20} /></span>
      <span className="league-menu-level">0{index + 1}</span>
      <span className="league-menu-name">{category}</span>
    </li>)}</ol>
  </div>;
}

function Scene({ hero, sprite }: Required<Pick<LeagueTheme, "hero">> & Pick<LeagueTheme, "sprite">) {
  return <div className="league-scene">
    {/* eslint-disable-next-line @next/next/no-img-element -- pixel art at 1× and 2×, scaled nearest-neighbour, which the optimiser would smooth */}
    <img src={hero.src} srcSet={`${hero.src} 1x, ${hero.src2x} 2x`} width={hero.width} height={hero.height} alt={hero.alt} fetchPriority="high" />
    {sprite && <ThemeSprite sprite={sprite} scene={hero} />}
  </div>;
}

/**
 * The landing's hero as an arcade cabinet: the theme's name on the marquee, then a screen with the hero scene (or the
 * level menu without one), the title and the theme's tagline over the lead, then the control deck. It is CSS and one
 * still image at most, so the hero stays light on phones; the league never loads the main landing's 3D scene.
 */
export function ThemeHero({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  const theme = leagueTheme;
  return <div className="league-hero" style={themeVars(theme)} data-theme={theme.slug}>
    <p className="league-marquee">
      <span><PixelIcon name="gamepad" size={20} />{theme.name}</span>
      <span className="league-lights" aria-hidden="true"><i /><i /><i /><i /></span>
    </p>
    <div className="league-screen" data-scene={theme.hero ? "art" : "menu"}>
      {theme.hero && <Scene hero={theme.hero} sprite={theme.sprite} />}
      <div className="league-hero-copy">
        {heading}
        <p className="league-tagline">{theme.tagline}</p>
        {children}
      </div>
      {!theme.hero && <LevelMenu />}
    </div>
    <div className="league-deck" aria-hidden="true">
      <span className="league-stick" />
      <span className="league-buttons"><i /><i /><i /><i /></span>
      <span className="league-deck-label">1P Start</span>
    </div>
  </div>;
}

/** A divider between the landing's sections: the theme's pattern tile, or a pixel line in its accent without one. */
export function ThemeDivider() {
  const theme = leagueTheme;
  return <div className="league-divider" style={themeVars(theme)} data-pattern={theme.pattern ? "tile" : "line"} aria-hidden="true" />;
}
