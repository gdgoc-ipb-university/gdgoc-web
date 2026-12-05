/**
 * The league's pixel art (#512, `docs/DESIGN.md`): the chapter's Figma illustrations at their natural pixel grid, in
 * `public/league/art/`. Sizes are in art pixels; a page shows a piece at a whole multiple of them (`PixelArt`), with one
 * multiple for everything on a screen. `design/league-art.mjs` writes the files from the Figma exports, cutting scenes,
 * objects and places to their drawn pixels; `source` is the node in the GDGOC 26/27 file, or the Pixel Places number
 * for a place the site already held as SVG.
 */
export type LeagueArt = { src: string; width: number; height: number; source: string };

const art = (file: string, width: number, height: number, source: string): LeagueArt => ({ src: `/league/art/${file}.png`, width, height, source });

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
  sceneSoftware: art("scene-software", 151, 102, "Archive V1 scene 16 Arena kompetisi 692:9308"),
  sceneUiux: art("scene-uiux", 138, 108, "Archive V1 scene 07 Studio prototipe UI UX 692:9300"),
  sceneBusiness: art("scene-business", 147, 111, "Archive V1 scene 17 Panggung pitching 692:9309"),
  trophy: art("trophy", 54, 53, "Pixel Objects 18 Piala 687:9015"),
  skylineLeft: art("skyline-left", 324, 119, "Pixel Places 45 Stasiun Bogor, 44 Istana Bogor, 41 Tugu Kujang"),
  skylineRight: art("skyline-right", 385, 118, "Pixel Places 53 Gedung AHN 691:9305, 56 Gerbang IPB Dramaga 691:9308, 54 Graha Widya Wisuda"),
  /** Not pixel art on a grid: resized from the vector mark and shown smooth, at up to half its size. */
  lettermark: art("lettermark", 212, 200, "Tech League lettermark 2350:89889"),
} as const;
