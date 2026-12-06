// Writes the league's pixel art to public/league/art/ from the chapter's Figma exports (#512, docs/DESIGN.md).
//
//   node design/league-art.mjs <folder of Figma PNG exports>
//
// The exports are pixel art stored enlarged: scenes, the mascot and places at 6×, objects at 12×. Each piece is brought
// down to its natural grid by reading one pixel per cell, and the script stops if that would lose anything. Pages scale
// the result back up in CSS at whole multiples (`image-rendering: pixelated`). Places that the site already holds as
// SVG are drawn from those files, which came from the same Figma nodes. The lettermark is not on a pixel grid, so it is
// only resized. `src/lib/league-art.ts` lists every file with its Figma node and size; keep the two in step.
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const refs = process.argv[2];
if (!refs) throw new Error("Pass the folder of Figma exports.");
const out = join(root, "public/league/art");
mkdirSync(out, { recursive: true });

/** An image as raw RGBA; an SVG is drawn at `density` dots per inch (72 is its own size). */
async function raw(file, density) {
  const { data, info } = await sharp(file, density ? { density } : {}).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** One pixel per `cell` × `cell` block, failing if any block is not one flat colour. */
function toGrid({ data, width, height }, cell, name) {
  if (width % cell || height % cell) throw new Error(`${name}: ${width}×${height} is not a multiple of ${cell}`);
  const w = width / cell, h = height / cell, grid = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const at = ((y * cell) * width + x * cell) * 4;
    for (let dy = 0; dy < cell; dy++) for (let dx = 0; dx < cell; dx++) {
      if (data.compare(data, at, at + 4, at + (dy * width + dx) * 4, at + (dy * width + dx) * 4 + 4)) throw new Error(`${name}: cell ${x},${y} is not flat at ${cell}×`);
    }
    data.copy(grid, (y * w + x) * 4, at, at + 4);
  }
  return { data: grid, width: w, height: h };
}

/** The image cut to its drawn pixels. */
function trim({ data, width, height }) {
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const w = x1 - x0 + 1, h = y1 - y0 + 1, cut = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) data.copy(cut, y * w * 4, ((y + y0) * width + x0) * 4, ((y + y0) * width + x0 + w) * 4);
  return { data: cut, width: w, height: h };
}

/** Images side by side with `gap` pixels between them, standing on one ground line. */
function row(images, gap = 0) {
  const width = images.reduce((sum, image) => sum + image.width, 0) + gap * (images.length - 1);
  const height = Math.max(...images.map((image) => image.height));
  const data = Buffer.alloc(width * height * 4);
  let left = 0;
  for (const image of images) {
    for (let y = 0; y < image.height; y++) image.data.copy(data, ((y + height - image.height) * width + left) * 4, y * image.width * 4, (y + 1) * image.width * 4);
    left += image.width + gap;
  }
  return { data, width, height };
}

async function write(name, { data, width, height }) {
  const file = join(out, `${name}.png`);
  await sharp(data, { raw: { width, height, channels: 4 } }).png({ compressionLevel: 9, effort: 10, palette: true, colours: 256, dither: 0 }).toFile(file);
  // The palette must hold every colour: read the file back and compare.
  const back = await raw(file);
  for (let at = 0; at < data.length; at += 4) if (data[at + 3] && data.compare(back.data, at, at + 4, at, at + 4)) throw new Error(`${name}: a colour was lost in the palette`);
  console.log(`${name}.png ${width}×${height}`);
}

const ref = (name, cell = 6) => raw(join(refs, `${name}.png`)).then((image) => toGrid(image, cell, name));
/** A place the site already holds as SVG: its file is the natural size over a 6× view box, so it is drawn at 6× first. */
const svg = (path) => raw(join(root, "public", path), 72 * 6).then((image) => toGrid(image, 6, path));

// Gogo: three poses for the hero (wave, then heart on hover and thumbs up on press), and the run for the road.
await write("gogo-poses", row(await Promise.all(["mascot-pixel-03-wave", "mascot-pixel-04-heart", "mascot-pixel-05-thumbs-up"].map((name) => ref(name)))));
await write("gogo-run", await ref("mascot-pixel-01-run"));

// One scene per category and the trophy on the stage, each cut to its drawn pixels.
await write("scene-software", trim(await ref("scene-arena-kompetisi")));
await write("scene-uiux", trim(await ref("scene-studio-prototipe-ui-ux")));
await write("scene-business", trim(await ref("scene-panggung-pitching")));
await write("trophy", trim(await ref("object-piala", 12)));

// Dashboard Peserta: Gogo for waiting, success, a problem and help, and one object per section, each cut to its drawn pixels.
for (const [name, source] of [["gogo-idle", "mascot-pixel-02-idle"], ["gogo-thumbs-up", "mascot-pixel-05-thumbs-up"], ["gogo-detective", "mascot-pixel-07-detective"], ["gogo-megaphone", "mascot-pixel-06-megaphone"]]) await write(name, trim(await ref(source)));
for (const [name, source] of [["object-ticket", "object-tiket"], ["object-clipboard", "object-clipboard-review"], ["object-rocket", "object-roket"], ["object-hourglass", "object-jam-pasir"]]) await write(name, trim(await ref(source, 12)));

// One scene to open the Jadwal page, cut to its drawn pixels; the questions open with Gogo the detective, above.
await write("scene-calendar", trim(await ref("scene-kalender-hitung-mundur")));

// The skyline, in two halves that stand either side of the stage.
const place = async (image) => trim(await image);
await write("skyline-left", row(await Promise.all([place(svg("landing/stasiun-bogor.svg")), place(svg("landing/istana-bogor.svg")), place(svg("cards/tugu-kujang.svg"))]), 10));
await write("skyline-right", row(await Promise.all([place(ref("place-gedung-ahn")), place(ref("place-gerbang-ipb-dramaga")), place(svg("landing/graha-widya-wisuda.svg"))]), 10));

// The lettermark, drawn at up to 106 × 100 CSS pixels, so stored at twice that.
await sharp(join(refs, "logo-tech-league-mark-tight.png")).trim().resize({ height: 200 }).png({ compressionLevel: 9, effort: 10, palette: true, colours: 64 }).toFile(join(out, "lettermark.png"));
console.log("lettermark.png", await sharp(join(out, "lettermark.png")).metadata().then(({ width, height }) => `${width}×${height}`));
