import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { leagueArt } from "./league-art";

const folder = join(process.cwd(), "public/league/art");
/** A PNG's size, from its header. */
const size = (file: string) => {
  const png = readFileSync(join(folder, file));
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), bytes: png.length };
};

describe("the league's pixel art (#512)", () => {
  it("lists every file in public/league/art with its real size", () => {
    const listed = Object.values(leagueArt).map(({ src }) => src.replace("/league/art/", ""));
    expect(listed.sort()).toEqual(readdirSync(folder).sort());
    for (const { src, width, height } of Object.values(leagueArt)) expect([src, size(src.replace("/league/art/", ""))]).toEqual([src, expect.objectContaining({ width, height })]);
  });

  it("ships each piece at its natural grid, a few kilobytes at most", () => {
    for (const file of readdirSync(folder)) expect([file, size(file).bytes < 8 * 1024]).toEqual([file, true]);
    // Scenes are drawn on 160 × 128 and Gogo on 128 × 128 in Figma; a scene is cut to its drawn pixels.
    for (const scene of [leagueArt.sceneSoftware, leagueArt.sceneUiux, leagueArt.sceneBusiness]) expect(scene.width <= 160 && scene.height <= 128).toBe(true);
    expect([leagueArt.gogoRun.width, leagueArt.gogoPoses.width / 3, leagueArt.gogoPoses.height]).toEqual([128, 128, 128]);
  });
});
