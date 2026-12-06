import { leagueArt, type LeagueArt } from "@/lib/league-art";
import { PixelArt } from "./pixel-art";

/**
 * Dashboard Peserta's illustrations (#512, `docs/DESIGN.md`): one calm piece beside a section's heading or a state,
 * at one art pixel per CSS pixel. Decoration: the words beside it say everything, so it has no alternative text.
 */
export function PesertaArt({ art }: { art: LeagueArt }) {
  return <PixelArt art={art} className="league-peserta-art" />;
}

/** Gogo for the states a participant meets: something to do, waiting, done, and a problem. */
export const gogoMoods = { act: leagueArt.gogoMegaphone, wait: leagueArt.gogoIdle, done: leagueArt.gogoThumbsUp, problem: leagueArt.gogoDetective } as const;
export type GogoMood = keyof typeof gogoMoods;

/** Waiting on the account or on the way to another page: Gogo stands by with what is happening. */
export function PesertaWaiting({ label }: { label: string }) {
  return <div className="app-panel league-peserta-waiting" role="status"><PesertaArt art={gogoMoods.wait} /><span>{label}</span></div>;
}

/**
 * The campus beside Dashboard Peserta's greeting (direction C, 6 December 2026): Gerbang IPB Dramaga and Gedung AHN
 * under two of the hero's clouds, at one art pixel per CSS pixel. The only scenery on these pages, and decoration.
 */
export function PesertaSkyline() {
  return <div className="peserta-skyline" aria-hidden="true">
    <PixelArt art={leagueArt.cloudBig} className="peserta-cloud peserta-cloud-big" priority />
    <PixelArt art={leagueArt.cloudSmall} className="peserta-cloud peserta-cloud-small" priority />
    <PixelArt art={leagueArt.skylineCampus} className="peserta-campus" priority />
  </div>;
}
