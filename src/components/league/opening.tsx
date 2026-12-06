import type { LeagueArt } from "@/lib/league-art";
import { PixelArt } from "./pixel-art";

/**
 * How a league content page opens (#512, `docs/DESIGN.md`), in the home's story screens' terms: the title in the
 * pixel face, one line under it, and one illustration standing on the line that ends the opening. The illustration is
 * decoration, since the title says what the page is, so it has no alternative text.
 */
export function LeagueOpening({ title, line, art }: { title: string; line: string; art: LeagueArt }) {
  return <header className="league-opening">
    <div className="league-opening-copy">
      <h1>{title}</h1>
      <p>{line}</p>
    </div>
    <PixelArt art={art} priority />
  </header>;
}
