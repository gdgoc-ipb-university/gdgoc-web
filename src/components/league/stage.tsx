import { leagueArt } from "@/lib/league-art";
import { PixelArt } from "./pixel-art";

/** What the whole scene shows, said once; every piece inside is decoration. */
export const stageAlt = "Gogo, maskot GDGoC IPB, melambai di panggung arena saat senja di samping sebuah piala. Di belakangnya tampak Istana Bogor, Gunung Salak, dan Gedung AHN IPB.";

/**
 * The hero's scene while the season theme has no drawn one (#512): an arena stage at dusk with Istana Bogor, Gunung
 * Salak and IPB's AHN building, drawn as one background on its own grid, with Gogo and the trophy from the chapter's
 * Figma standing on its podium. The background's bands carry on past its edges in CSS on wide screens. Gogo changes
 * pose under the pointer or a finger, in CSS alone. It is one image to assistive tech.
 */
export function LeagueStage() {
  return <div className="league-stage" role="img" aria-label={stageAlt}>
    <div className="league-stage-art">
      <PixelArt art={leagueArt.heroBackground} className="league-stage-bg" priority="high" />
      <PixelArt art={leagueArt.trophy} className="league-stage-trophy" priority />
      <PixelArt art={leagueArt.gogoPoses} className="league-gogo" priority />
    </div>
  </div>;
}
