import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { leagueArt } from "./league-art";

const folder = join(process.cwd(), "public/league/art");
/** A PNG's or a lossless WebP's size, from its header. */
const size = (file: string) => {
  const data = readFileSync(join(folder, file));
  if (file.endsWith(".webp")) {
    expect([file, data.toString("ascii", 12, 16)]).toEqual([file, "VP8L"]);
    const bits = data.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, bytes: data.length };
  }
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), bytes: data.length };
};

describe("the league's pixel art (#512)", () => {
  it("lists every file in public/league/art with its real size", () => {
    const listed = Object.values(leagueArt).map(({ src }) => src.replace("/league/art/", ""));
    expect(listed.sort()).toEqual(readdirSync(folder).sort());
    for (const { src, width, height } of Object.values(leagueArt)) expect([src, size(src.replace("/league/art/", ""))]).toEqual([src, expect.objectContaining({ width, height })]);
  });

  it("ships each piece in a few kilobytes at most", () => {
    for (const file of readdirSync(folder)) expect([file, size(file).bytes < 8 * 1024]).toEqual([file, true]);
  });
});
