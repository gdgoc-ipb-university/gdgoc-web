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
  /** The scene that opens the Jadwal page, cut to its drawn pixels; the questions open with Gogo the detective. */
  sceneCalendar: art("scene-calendar", 144, 107, "Archive V1 scene 15 Kalender hitung mundur 692:9297"),
  /** One scene per category, drawn for the 2026/27 season on its own grid. */
  sceneSoftware: art("scene-software.webp", 265, 153, "design/league/scene-software.svg"),
  sceneUiux: art("scene-uiux.webp", 265, 154, "design/league/scene-uiux.svg"),
  sceneBusiness: art("scene-business.webp", 268, 148, "design/league/scene-business.svg"),
  /** The hero's arena at dusk without Gogo or the trophy, which stand on its podium as pieces of their own. */
  /** Named hero-arena since its sky was cut away: browsers keep a file for hours under the same name (#545). */
  heroBackground: art("hero-arena.webp", 305, 203, "design/league/hero-arena.svg"),
  /** The hero's props, after the Lead's mockup of 5 December 2026 (#543): the sky bands around the copy, clouds,
   * the three track banners on flagpoles, a flag alone and bushes.
   * The geometric ones are drawn by `design/league-hero-art.mjs`; all have their masters in `design/league/`. */
  heroSky: art("hero-sky.webp", 640, 170, "design/league/hero-sky.svg"),
  cloudBig: art("cloud-big.webp", 65, 24, "design/league/cloud-big.svg"),
  cloudSmall: art("cloud-small.webp", 52, 17, "design/league/cloud-small.svg"),
  bannerSoftware: art("banner-software.webp", 36, 116, "design/league/banner-software.svg"),
  bannerBusiness: art("banner-business.webp", 36, 116, "design/league/banner-business.svg"),
  bannerUiux: art("banner-uiux.webp", 36, 116, "design/league/banner-uiux.svg"),
  poleFlag: art("pole-flag.webp", 20, 116, "design/league/pole-flag.svg"),
  bush: art("bush.webp", 49, 22, "design/league/bush.svg"),

  /** Dashboard Peserta's campus strip beside the greeting (#512): Gerbang IPB Dramaga and Gedung AHN, cut and set side by side. */
  skylineCampus: art("skyline-campus", 252, 106, "Pixel Places 56 Gerbang IPB Dramaga 691:9308, 53 Gedung AHN 691:9305"),

  trophy: art("trophy", 54, 53, "Pixel Objects 18 Piala 687:9015"),
  /** Not pixel art on a grid: resized from the vector mark and shown smooth, at up to half its size. */
  lettermark: art("lettermark", 212, 200, "Tech League lettermark 2350:89889"),
} as const;
