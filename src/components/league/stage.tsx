import { leagueArt } from "@/lib/league-art";
import { PixelArt } from "./pixel-art";

/** What the whole scene shows, said once; every piece inside is decoration. */
export const stageAlt = "Gogo, maskot GDGoC IPB, melambai di panggung arena saat senja di samping sebuah piala. Di belakangnya tampak Stasiun Bogor, Istana Bogor, Tugu Kujang, Gedung AHN, gerbang IPB Dramaga, dan Graha Widya Wisuda.";

function Tower({ side }: { side: "left" | "right" }) {
  return <span className="league-tower" data-side={side}><i /></span>;
}

function Screen({ side }: { side: "left" | "right" }) {
  return <span className="league-stage-screen" data-side={side}><PixelArt art={leagueArt.lettermark} priority /></span>;
}

/**
 * The hero's scene while the season theme has no drawn one (#512): an arena stage at dusk, composed from the chapter's
 * own pixel art on one grid. Back to front: a banded dusk sky, the skyline of Bogor and IPB in two halves, the arena
 * floor with two light towers and two screens showing the lettermark, then the platform with the trophy and Gogo. The
 * platform, towers and screens are flat blocks in CSS on the same grid. Gogo changes pose under the pointer or a
 * finger, in CSS alone. It is one image to assistive tech.
 */
export function LeagueStage() {
  return <div className="league-stage" role="img" aria-label={stageAlt}>
    <div className="league-stage-sky" />
    <div className="league-stage-far">
      <PixelArt art={leagueArt.skylineLeft} className="league-skyline" priority />
      <PixelArt art={leagueArt.skylineRight} className="league-skyline" priority />
    </div>
    <div className="league-stage-floor">
      <Tower side="left" /><Tower side="right" />
      <Screen side="left" /><Screen side="right" />
    </div>
    <div className="league-stage-front">
      <span className="league-platform" />
      <PixelArt art={leagueArt.trophy} className="league-stage-trophy" priority />
      <PixelArt art={leagueArt.gogoPoses} className="league-gogo" priority="high" />
    </div>
  </div>;
}
