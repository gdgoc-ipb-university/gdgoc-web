// Writes the Tech League logo to public/league/logo/ and its shapes to src/lib/league-logo.ts from the chapter's Figma
// SVG exports (#512, docs/DESIGN.md): the lettermark (node 2350:89889) and the lockup with the outlined wordmark (node
// 2460:109574).
//
//   node design/league-logo.mjs <folder holding logo-tech-league-mark.svg and logo-tech-league-lockup.svg>
//
// Every path and rectangle is kept exactly as Figma wrote it. The script only removes what the export adds around
// them: the canvas background (a full-size #1E1E1E rectangle), the layer names, the groups that held only a name, and
// the gradients whose stops are one colour, which become that colour. The view box is cut to the drawn bounds, so the
// mark sits centred in its own box. The result is compared with the export pixel by pixel in the last step.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const refs = process.argv[2];
if (!refs) throw new Error("Pass the folder of Figma SVG exports.");
const out = join(root, "public/league/logo");
mkdirSync(out, { recursive: true });

/** The drawn bounds of an SVG in its own units, from a render at its own size. */
async function bounds(svg) {
  const { info } = await sharp(Buffer.from(svg)).trim({ threshold: 0 }).toBuffer({ resolveWithObject: true });
  return { x: -info.trimOffsetLeft, y: -info.trimOffsetTop, width: info.width, height: info.height };
}

async function optimise(name) {
  let svg = readFileSync(join(refs, `logo-tech-league-${name}.svg`), "utf8");
  const canvas = svg.match(/<rect width="[\d.]+" height="[\d.]+" fill="#1E1E1E"\/>\n/);
  if (!canvas) throw new Error(`${name}: no canvas background to remove`);
  svg = svg.replace(canvas[0], "");
  // A gradient with one colour is that colour.
  for (const [whole, id, stops] of svg.matchAll(/<linearGradient id="([^"]+)"[^>]*>\n((?:<stop[^>]*\/>\n)+)<\/linearGradient>\n/g)) {
    const colours = new Set([...stops.matchAll(/stop-color="([^"]+)"/g)].map((stop) => stop[1]));
    if (colours.size !== 1 || /stop-opacity/.test(stops)) throw new Error(`${name}: ${id} is a real gradient`);
    svg = svg.replace(whole, "").replaceAll(`url(#${id})`, [...colours][0]);
  }
  // Layer names are ids nothing refers to; a group left with no attribute held only its name.
  svg = svg.replace(/ id="([^"]+)"/g, (whole, id) => (svg.includes(`url(#${id})`) ? whole : ""));
  let depth = 0;
  const bare = [];
  svg = svg.replace(/<g>\n|<g [^>]*>\n|<\/g>\n/g, (tag) => {
    if (tag.startsWith("</")) return bare.includes(depth--) ? (bare.pop(), "") : tag;
    depth++;
    return tag === "<g>\n" ? (bare.push(depth), "") : tag;
  });
  svg = svg.replace(/<defs>\n<\/defs>\n/, "");
  const box = await bounds(svg);
  // A filter draws inside its own region, so the box keeps every filter's region whole.
  for (const [, x, y, width, height] of svg.matchAll(/<filter id="[^"]+" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)) {
    box.width = Math.max(box.width, Math.ceil(Number(x) + Number(width)) - box.x);
    box.height = Math.max(box.height, Math.ceil(Number(y) + Number(height)) - box.y);
  }
  svg = svg.replace(/<svg width="[\d.]+" height="[\d.]+" viewBox="[^"]+"/, `<svg width="${box.width}" height="${box.height}" viewBox="${box.x} ${box.y} ${box.width} ${box.height}"`);
  writeFileSync(join(out, `${name}.svg`), svg.replace(/\n/g, ""));
  console.log(`${name}.svg ${box.width}×${box.height}, ${svg.replace(/\n/g, "").length} bytes`);
  return { svg, box };
}

const mark = await optimise("mark");
const lockup = await optimise("lockup");

// The mark's shapes in drawing order, for the hero, which draws them one by one. The first thirteen are the letter's
// lower copy, which the upper one covers.
const shapes = [...mark.svg.matchAll(/<(path|rect) ([^>]*)\/>/g)].map(([, tag, attributes]) => ({ tag, ...Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value])) }));
const entry = (name, { box }, source) => `  ${name}: { src: "/league/logo/${name}.svg", width: ${box.width}, height: ${box.height}, source: "${source}" },`;
writeFileSync(join(root, "src/lib/league-logo.ts"), `/**
 * The Tech League logo (#512, \`docs/DESIGN.md\`): the lettermark and the lockup with its wordmark, as the chapter drew
 * them in Figma. \`design/league-logo.mjs\` writes this file and the two SVGs in \`public/league/logo/\` from the Figma
 * exports; change the logo there, never here. Sizes are the view boxes, cut to the drawn bounds.
 */
export const leagueLogo = {
${entry("mark", mark, "Tech League lettermark 2350:89889")}
${entry("lockup", lockup, "Tech League lockup 2460:109574")}
} as const;

export type MarkShape = { tag: "path" | "rect"; fill: string; d?: string; x?: string; y?: string; width?: string; height?: string; transform?: string };

/** The lettermark's shapes in drawing order, exactly as in \`mark.svg\`: the letter's faces, then the loose blocks. */
export const markShapes: readonly MarkShape[] = [
${shapes.map((shape) => `  ${JSON.stringify(shape).replace(/"([\w-]+)":/g, "$1: ").replace(/,/g, ", ").replace(/^\{/, "{ ").replace(/\}$/, " }")},`).join("\n")}
];
`);
console.log(`league-logo.ts: ${shapes.length} shapes`);

// Nothing drawn may change: each file, rendered at its own size, must match the export without its canvas.
for (const name of ["mark", "lockup"]) {
  const source = readFileSync(join(refs, `logo-tech-league-${name}.svg`), "utf8").replace(/<rect width="[\d.]+" height="[\d.]+" fill="#1E1E1E"\/>\n/, "");
  const pixels = (svg) => sharp(svg).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const [before, after] = await Promise.all([pixels(Buffer.from(source)), pixels(join(out, `${name}.svg`))]);
  for (let y = 0; y < before.info.height; y++) for (let x = 0; x < before.info.width; x++) {
    const inside = x < after.info.width && y < after.info.height;
    const from = before.data.subarray((y * before.info.width + x) * 4, (y * before.info.width + x) * 4 + 4);
    if (inside ? from.compare(after.data, (y * after.info.width + x) * 4, (y * after.info.width + x) * 4 + 4) : from[3]) throw new Error(`${name}: differs from the export at ${x},${y}`);
  }
}
console.log("Both files match the exports.");
