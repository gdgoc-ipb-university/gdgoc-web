// Draws the league hero's geometric art on its pixel grids (#543) and writes each piece twice: an SVG master in
// design/league/ (one rectangle per run of same-coloured pixels) and a lossless WebP in public/league/art/.
//
//   node design/league-hero-art.mjs
//
// - hero-bg: the arena background with its flat sky cut out, so the sky bands behind it show through. It reads its
//   own master, design/league/hero-bg.svg, and fills from the top row through the sky's colours only.
// - hero-sky: the sky bands that rise toward the screen's edges around the copy, 640 × 170, drawn across the hero's
//   full width and standing on the background's horizon (its row 85).
// - banner-software, banner-business, banner-uiux: a flagpole with a yellow flag and a banner in the track's colour,
//   with the track's icon from Pixelarticons (src/components/pixel-icons.tsx).
// - pole-flag: the same pole and flag without a banner.
// - spark: three short rays beside the main button.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const masters = join(root, "design/league");
const art = join(root, "public/league/art");

const rgba = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255];

function grid(width, height) {
  const data = Buffer.alloc(width * height * 4);
  return {
    width, height, data,
    set(x, y, hex) { if (x < 0 || y < 0 || x >= width || y >= height) return; data.set(rgba(hex), (y * width + x) * 4); },
    clear(x, y) { if (x >= 0 && y >= 0 && x < width && y < height) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 4); },
    get(x, y) { const i = (y * width + x) * 4; return data[i + 3] ? `#${[0, 1, 2].map((k) => data[i + k].toString(16).padStart(2, "0")).join("")}` : null; },
    rect(x, y, w, h, hex) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, hex); },
  };
}

/** An SVG with one path per colour, each pixel run a rectangle, drawn at 8 screen pixels per grid pixel. */
function svg(g) {
  const runs = new Map();
  for (let y = 0; y < g.height; y++) {
    for (let x = 0; x < g.width;) {
      const colour = g.get(x, y);
      let end = x + 1;
      while (end < g.width && g.get(end, y) === colour) end++;
      if (colour) runs.set(colour, `${runs.get(colour) ?? ""}M${x} ${y}h${end - x}v1h-${end - x}z`);
      x = end;
    }
  }
  const paths = [...runs].map(([colour, d]) => `  <path fill="${colour}" d="${d}"/>`).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g.width} ${g.height}" width="${g.width * 8}" height="${g.height * 8}" shape-rendering="crispEdges">\n${paths}\n</svg>\n`;
}

async function write(name, g) {
  writeFileSync(join(masters, `${name}.svg`), svg(g));
  await sharp(g.data, { raw: { width: g.width, height: g.height, channels: 4 } }).webp({ lossless: true, effort: 6 }).toFile(join(art, `${name}.webp`));
  console.log(`${name}: ${g.width} × ${g.height}`);
}

/** An SVG master read back onto its grid, one pixel per grid pixel. */
async function read(name, width, height) {
  const { data } = await sharp(join(masters, `${name}.svg`)).resize(width, height, { kernel: "nearest" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const g = grid(width, height);
  data.copy(g.data);
  return g;
}

// The background without its flat sky: fill from the top row through the sky's colours (and anything already clear).
const sky = new Set(["#90b6d5", "#faada5", "#fdd4a2", "#f8dcb7"]);
const background = await read("hero-bg", 305, 203);
const queue = [];
for (let x = 0; x < background.width; x++) queue.push([x, 0]);
const seen = new Uint8Array(background.width * background.height);
while (queue.length) {
  const [x, y] = queue.pop();
  if (x < 0 || y < 0 || x >= background.width || y >= background.height || seen[y * background.width + x]) continue;
  const colour = background.get(x, y);
  if (colour && !sky.has(colour)) continue;
  seen[y * background.width + x] = 1;
  background.clear(x, y);
  queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
}
await write("hero-bg", background);

// The sky bands: a bowl around the copy, flat under the scene and rising toward the edges, drawn across the page's
// full width. Each band is the curve moved 18 columns in from the one above it; above the first lies the page's paper,
// and the last (peach) runs down to the horizon.
const curve = (d) => 132 * (Math.max(d, 0) / 320) ** 4 - 2;
const bands = ["#e6eef7", "#c4d6ef", "#fccdc8", "#fee1b8"];
const skyBands = grid(640, 170);
for (let x = 0; x < skyBands.width; x++) {
  const d = Math.abs(x - 319.5);
  for (let y = 0; y < skyBands.height; y++) {
    const above = skyBands.height - y;
    if (above > curve(d)) continue;
    const band = bands.findIndex((_, k) => k === bands.length - 1 || above > curve(d - (k + 1) * 18));
    skyBands.set(x, y, bands[band]);
  }
}
await write("hero-sky", skyBands);

// The track icons, from Pixelarticons' path data, as 24 × 24 masks.
const iconSource = readFileSync(join(root, "src/components/pixel-icons.tsx"), "utf8");
async function icon(name) {
  const entry = iconSource.match(new RegExp(`\\n  "?${name}"?: \\[([^\\]]+)\\]`));
  if (!entry) throw new Error(`No icon ${name}`);
  const paths = [...entry[1].matchAll(/"([^"]+)"/g)].map(([, d]) => `<path d="${d}"/>`).join("");
  const { data } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges">${paths}</svg>`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return (x, y) => data[(y * 24 + x) * 4 + 3] > 127;
}

const ink = "#172d43", pole = "#e8ecf2", gold = "#fbbc05", goldLight = "#ffd84a";
/** A flagpole 116 pixels tall with a yellow flag, and a banner of `colour` carrying `mark` in `markColour` when given. */
async function flagpole({ colour, shade, mark, markColour } = {}) {
  const g = grid(36, 116);
  g.rect(3, 4, 2, 1, ink); g.rect(2, 5, 4, 2, ink); g.rect(3, 5, 2, 2, gold); g.rect(2, 7, 4, 1, ink);
  g.rect(2, 8, 1, 108, ink); g.rect(3, 8, 2, 108, pole); g.rect(5, 8, 1, 108, ink); g.rect(2, 115, 4, 1, ink);
  for (let y = 9; y <= 17; y++) for (let x = 6; x <= 19; x++) {
    const notch = y >= 12 && y <= 14 && x >= 17;
    if (notch) { if (x === 17) g.set(x, y, ink); continue; }
    g.set(x, y, y === 9 || y === 17 || x === 19 || (x === 18 && (y === 11 || y === 15)) ? ink : y === 10 ? goldLight : gold);
  }
  if (!colour) return g;
  g.rect(2, 20, 32, 1, ink); g.rect(3, 21, 30, 1, pole); g.rect(2, 22, 32, 1, ink); g.rect(33, 20, 1, 3, ink);
  for (let x = 7; x <= 32; x++) {
    const bottom = 66 + Math.min(10, Math.floor(Math.abs(x - 19.5) / 1.25));
    for (let y = 23; y <= bottom; y++) {
      const edge = x === 7 || x === 32 || y === 23 || y === bottom;
      g.set(x, y, edge ? ink : y === bottom - 2 ? gold : x === 31 ? shade : colour);
    }
  }
  const has = await icon(mark);
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) if (has(x, y)) g.set(8 + x, 31 + y, markColour);
  return g;
}

await write("banner-software", await flagpole({ colour: "#4285f4", shade: "#2f6fd8", mark: "code", markColour: "#ffffff" }));
await write("banner-business", await flagpole({ colour: "#34a853", shade: "#258a42", mark: "notebook", markColour: "#ffffff" }));
await write("banner-uiux", await flagpole({ colour: "#fbbc05", shade: "#d99e00", mark: "brush", markColour: ink }));
const flagOnly = await flagpole();
const narrow = grid(20, 116);
for (let y = 0; y < 116; y++) for (let x = 0; x < 20; x++) { const c = flagOnly.get(x, y); if (c) narrow.set(x, y, c); }
await write("pole-flag", narrow);

// Three rays pointing right, for the right of the main button; the left one is the same, mirrored in CSS.
const spark = grid(9, 14);
for (const [x, y] of [[0, 3], [1, 3], [2, 2], [3, 2], [4, 1], [5, 1], [6, 0], [7, 0]]) spark.rect(x, y, 1, 2, gold);
spark.rect(1, 6, 8, 2, gold);
for (const [x, y] of [[0, 9], [1, 9], [2, 10], [3, 10], [4, 11], [5, 11], [6, 12], [7, 12]]) spark.rect(x, y, 1, 2, gold);
await write("spark", spark);
