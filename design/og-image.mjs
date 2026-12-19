// From the repository root: node design/og-image.mjs. Offline, one card at a time.
// Keep the original brand/og-image.jpg for links shared before the route-specific cards.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import fontkit from "next/dist/compiled/@next/font/dist/fontkit/index.js";
import sharp from "sharp";

sharp.concurrency(1);
sharp.cache(false);
const output = "public/brand/share";
const width = 1200, height = 630;
const ink = "#172d43", blue = "#2464e8", red = "#d93428", yellow = "#fbbc05", green = "#168447";
const vcr = fontkit.default(await readFile("src/fonts/vcr-osd-mono.woff2"));
const poppins = fontkit.default(await readFile("node_modules/@fontsource/poppins/files/poppins-latin-700-normal.woff"));

// Outline the repository fonts with Next's bundled font reader; no system fonts or browser.
function lettering(font, text, cap, maxWidth, color = ink) {
  const { glyphs, positions, bbox } = font.layout(text);
  const scale = Math.min(cap / bbox.height, maxWidth / bbox.width);
  let x = -bbox.minX;
  const paths = glyphs.map((glyph, i) => {
    const { xAdvance, xOffset, yOffset } = positions[i];
    const path = `<path transform="translate(${x + xOffset} ${bbox.maxY - yOffset}) scale(1 -1)" d="${glyph.path.toSVG()}"/>`;
    x += xAdvance;
    return path;
  });
  return { w: bbox.width * scale, h: bbox.height * scale, svg: `<g fill="${color}" transform="scale(${scale})">${paths.join("")}</g>` };
}

function titles(first, second, color, showLeagueName, artLeft) {
  // Leave a gutter between even the widest illustration and the tilted slab's shadow.
  const top = lettering(vcr, first.toUpperCase(), 120, Math.min(535, artLeft - 116));
  const stamp = lettering(vcr, second.toUpperCase(), 116, Math.min(510, artLeft - 170), color === yellow ? ink : "white");
  const w = stamp.w + 44, h = stamp.h + 36;
  const brand = showLeagueName
    ? `<g transform="translate(198 68)">${lettering(poppins, "Tech League", 47, 364).svg}</g>
       <g transform="translate(198 125)">${lettering(poppins, "GDGoC IPB", 29, 260).svg}</g>`
    : `<g transform="translate(198 87)">${lettering(poppins, "GDGoC IPB", 43, 370).svg}</g>`;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    ${brand}
    <g transform="translate(76 ${355 - (top.h + h + 38) / 2})">
      ${top.svg}
      <g transform="translate(-6 ${top.h + 38}) rotate(-1.5)">
        <rect x="10" y="12" width="${w + 6}" height="${h + 6}" fill="${ink}"/>
        <rect width="${w}" height="${h}" fill="${color}" stroke="white" stroke-width="8"/>
        <g transform="translate(22 18)">${stamp.svg}</g>
      </g>
    </g>
  </svg>`);
}

// Placement is the centre of the drawn pixels. Landing scenes are exported at 6×.
const art = (file, scale, x = 880, y = 319, frame) => ({ file, scale, x, y, frame });
const landing = (name) => ({ ...art(`landing/${name}.svg`, 3), density: 12 });
const trackScene = (name) => art(`scene-${name}.webp`, 2, 872);
const wave = (x, y, scale = 4) => art("gogo-poses.png", scale, x, y, 0);
const heart = art("gogo-poses.png", 4, 880, 319, 1);
async function layer({ file, scale, x, y, frame, density = 72 }) {
  const path = file.includes("/") ? file : `league/art/${file}`;
  let source = sharp(`public/${path}`, { density });
  if (frame !== undefined) {
    const pose = await source.extract({ left: frame * 128, top: 0, width: 128, height: 128 }).png().toBuffer();
    source = sharp(pose);
  }
  const { data, info } = await source.trim({ threshold: 0 }).png().toBuffer({ resolveWithObject: true });
  const input = await sharp(data).resize({ width: info.width * scale, kernel: "nearest" }).png().toBuffer();
  return { input, left: Math.round(x - info.width * scale / 2), top: Math.round(y - info.height * scale / 2) };
}

const chapter = {
  home: ["Belajar", "teknologi", blue, "Gogo melambai di depan Gedung AHN", art("cards/gedung-ahn.svg", 4, 894, 295), wave(790, 393, 3)],
  tentang: ["Tentang", "kami", green, "Angkot Bogor di depan gerbang IPB dan Gedung AHN", art("skyline-campus.png", 2, 880, 265), art("landing/angkot-bogor.svg", 2, 816, 427)],
  tim: ["Kenali", "tim kami", red, "Tim berdiskusi di meja proyek", landing("meja-proyek-tim")],
  bergabung: ["Cara", "bergabung", blue, "Gogo berlari sambil melambaikan tangan", art("gogo-run.png", 4)],
  twibbon: ["Twibbon", "member", yellow, "Gogo membentuk hati dengan tangannya", heart],
  program: ["Program", "kami", blue, "Roket meluncur", art("object-rocket.png", 7)],
  catalyst: ["GDGoC", "Catalyst", green, "Mentor dan peserta meninjau proyek", landing("sesi-review-mentor")],
  "tech-support": ["Tech", "Support", yellow, "Dua orang menyambungkan jembatan", landing("jembatan-kolaborasi")],
  privasi: ["Kebijakan", "privasi", blue, "Gogo memegang kaca pembesar", art("gogo-detective.png", 4)],
  ketentuan: ["Syarat", "penggunaan", red, "Papan catatan dengan tanda centang", art("object-clipboard.png", 7)],
  dashboard: ["Dashboard", "member", green, "Gogo mengacungkan jempol", art("gogo-thumbs-up.png", 4)],
};
const competition = {
  league: ["Tech", "League", blue, "Gogo melambai di samping piala", wave(780, 311), art("trophy.png", 3, 1060, 450)],
  jadwal: ["Jadwal", "lomba", red, "Jam pasir", art("object-hourglass.png", 7)],
  faq: ["Tanya", "jawab", yellow, "Gogo detektif memegang kaca pembesar", art("gogo-detective.png", 4)],
  "software-development": ["Software", "Development", blue, "Tim menguji aplikasi di laptop dan ponsel", trackScene("software")],
  "ui-ux-design": ["UI/UX", "Design", yellow, "Desainer membandingkan sketsa dan tampilan aplikasi", trackScene("uiux")],
  "business-plan": ["Business", "Plan", green, "Tim mempresentasikan grafik pertumbuhan", trackScene("business")],
  partner: ["Partner &", "Sponsor", blue, "Gogo membawa megafon", art("gogo-megaphone.png", 4)],
  "league-twibbon": ["Twibbon", "peserta", red, "Gogo membentuk hati dengan tangannya", heart],
  daftar: ["Daftar", "lomba", green, "Tiket masuk", art("object-ticket.png", 7)],
  peserta: ["Dashboard", "peserta", blue, "Gogo berdiri dengan kostum biru", art("gogo-idle.png", 4)],
};

const paper = await sharp("public/cards/card-background.webp").rotate(90).resize(width, height).png().toBuffer();
// Frame the League with its sky bands and the empty lanes left of the podium.
const sky = await sharp("public/league/art/hero-sky.webp").resize(1280, 510, { fit: "fill", kernel: "nearest" }).extract({ left: 40, top: 0, width, height: 510 }).png().toBuffer();
const track = await sharp("public/league/art/hero-arena.webp").extract({ left: 0, top: 139, width: 100, height: 36 }).resize(width, 72, { fit: "fill", kernel: "nearest" }).png().toBuffer();
const stage = await sharp(paper).composite([{ input: sky, left: 0, top: 48 }, { input: track, left: 0, top: 558 }]).png().toBuffer();
const alt = {};
await mkdir(output, { recursive: true });
for (const group of [chapter, competition]) {
  const league = group === competition;
  const logo = await sharp(league ? "public/league/logo/mark.svg" : "public/cards/gdgoc-mark.svg", { density: 144 }).resize(105).png().toBuffer();
  for (const [key, [first, second, color, subject, ...scene]] of Object.entries(group)) {
    const showLeagueName = league && key !== "league";
    const layers = [];
    for (const piece of scene) layers.push(await layer(piece));
    const artLeft = Math.min(...layers.map(({ left }) => left));
    layers.push({ input: logo, left: 72, top: league ? 59 : 76 }, { input: titles(first, second, color, showLeagueName, artLeft) });
    await sharp(league ? stage : paper).composite(layers).jpeg({ quality: 85, chromaSubsampling: "4:4:4", mozjpeg: true }).toFile(`${output}/${key}.jpg`);
    const brand = showLeagueName ? "Tech League, GDGoC IPB" : "GDGoC IPB";
    alt[key] = `${first} ${second} — ${brand}. ${subject}.`;
  }
}
await writeFile("src/lib/share-alt.json", `${JSON.stringify(alt, null, 2)}\n`);
