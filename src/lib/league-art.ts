/**
 * The league's pixel art (#512, `docs/DESIGN.md`): the chapter's Figma illustrations at their natural pixel grid, in
 * `public/league/art/`. Sizes are in art pixels; a page shows a piece at a whole multiple of them (`PixelArt`), with one
 * multiple for everything on a screen. `design/league-art.mjs` writes the files from the Figma exports, cutting scenes,
 * objects and places to their drawn pixels; `source` is the node in the GDGOC 26/27 file, or the Pixel Places number
 * for a place the site already held as SVG. The hero's background and the three category scenes are drawn on their own
 * grids: their masters are the SVGs in `design/league/`, one square per art pixel, exported as lossless WebP.
 */
export type LeagueArt = { src: string; width: number; height: number; source: string };

const art = (file: string, width: number, height: number, source: string): LeagueArt => ({ src: `/league/art/${file.includes(".") ? file : `${file}.png`}`, width, height, source });

export const leagueArt = {
  /** Gogo in three poses side by side, each 128 wide: waving, heart, thumbs up. */
  gogoPoses: art("gogo-poses", 384, 128, "Mascot Pixel 03 Wave 1765:10237, 04 Heart 1765:10241, 05 Thumbs up 1765:10245"),
  gogoRun: art("gogo-run", 128, 128, "Mascot Pixel 01 Run 1765:10229"),
  /** Gogo for Dashboard Peserta's states, each cut to its drawn pixels: waiting, done, a problem, something to do. */
  gogoIdle: art("gogo-idle", 79, 113, "Mascot Pixel 02 Idle 1765:10233"),
  gogoThumbsUp: art("gogo-thumbs-up", 81, 113, "Mascot Pixel 05 Thumbs up 1765:10245"),
  gogoDetective: art("gogo-detective", 83, 110, "Mascot Pixel 07 Detective 1765:10253"),
  gogoMegaphone: art("gogo-megaphone", 88, 109, "Mascot Pixel 06 Megaphone 1765:10249"),
  /** One object per section of Dashboard Peserta. */
  objectTicket: art("object-ticket", 47, 56, "Pixel Objects 14 Tiket 687:9011"),
  objectClipboard: art("object-clipboard", 44, 60, "Pixel Objects 02 Clipboard review 687:8999"),
  objectRocket: art("object-rocket", 53, 57, "Pixel Objects 39 Roket 689:9016"),
  objectHourglass: art("object-hourglass", 46, 58, "Pixel Objects 34 Jam pasir 689:9011"),
  /** One scene per category, drawn for the 2026/27 season on its own grid. */
  sceneSoftware: art("scene-software.webp", 265, 153, "design/league/scene-software.svg"),
  sceneUiux: art("scene-uiux.webp", 265, 154, "design/league/scene-uiux.svg"),
  sceneBusiness: art("scene-business.webp", 268, 148, "design/league/scene-business.svg"),
  /** The hero's arena at dusk without Gogo or the trophy, which stand on its podium as pieces of their own. */
  heroBackground: art("hero-bg.webp", 305, 203, "design/league/hero-bg.svg"),
  trophy: art("trophy", 54, 53, "Pixel Objects 18 Piala 687:9015"),
  /** Not pixel art on a grid: resized from the vector mark and shown smooth, at up to half its size. */
  lettermark: art("lettermark", 212, 200, "Tech League lettermark 2350:89889"),
} as const;
