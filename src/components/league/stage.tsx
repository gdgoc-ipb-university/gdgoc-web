import { leagueArt, type LeagueArt } from "@/lib/league-art";
import { PixelArt } from "./pixel-art";

/** What the whole scene shows, said once; every piece inside is decoration. */
export const stageAlt = "Gogo, maskot GDGoC IPB, melambai di panggung arena saat senja di samping sebuah piala, di antara bendera tiga kategori lomba. Di belakangnya tampak Istana Bogor, Gunung Salak, dan Gedung AHN IPB.";

/** The props around the arena, each placed in CSS by its name. */
const props: [string, LeagueArt][] = [
  ["cloud cloud-a", leagueArt.cloudBig], ["cloud cloud-b", leagueArt.cloudSmall], ["cloud cloud-c", leagueArt.cloudBig],
  ["banner banner-software", leagueArt.bannerSoftware], ["banner banner-business", leagueArt.bannerBusiness],
  ["banner banner-flag", leagueArt.poleFlag], ["banner banner-uiux", leagueArt.bannerUiux],
  ["bush bush-a", leagueArt.bush], ["bush bush-b", leagueArt.bush],
];

/**
 * The hero's scene while the season theme has no drawn one (#512, #543): sky bands that rise around the copy toward
 * the screen's edges, then an arena stage at dusk with Istana Bogor, Gunung Salak and IPB's AHN building, drawn as one
 * background on its own grid with its sky cut away. On it stand Gogo and the trophy from the chapter's Figma, and
 * around it clouds, the three track banners on flagpoles and bushes. Gogo changes pose under the pointer or a finger,
 * in CSS alone, and the Chrome dino runs laps along the track while motion is on. It is one image to assistive tech.
 */
export function LeagueStage() {
  return <div className="league-stage" role="img" aria-label={stageAlt}>
    <PixelArt art={leagueArt.heroSky} className="league-stage-sky" priority />
    <div className="league-stage-art">
      <PixelArt art={leagueArt.heroBackground} className="league-stage-bg" priority="high" />
      {props.map(([name, piece]) => <PixelArt key={name} art={piece} className={`league-prop league-${name.replace(" ", " league-")}`} priority />)}
      {/* The Chrome dino from Bogor Run, running laps along the track's upper lane, behind the podium. */}
      <span className="league-dino" />
      <PixelArt art={leagueArt.trophy} className="league-stage-trophy" priority />
      <PixelArt art={leagueArt.gogoPoses} className="league-gogo" priority />
    </div>
  </div>;
}
