import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { leagueLogo, markShapes } from "./league-logo";

const folder = join(process.cwd(), "public/league/logo");
const file = (src: string) => readFileSync(join(process.cwd(), "public", src), "utf8");

describe("the Tech League logo (#512)", () => {
  it("lists every file in public/league/logo with its view box", () => {
    expect(Object.values(leagueLogo).map(({ src }) => src.replace("/league/logo/", "")).sort()).toEqual(readdirSync(folder).sort());
    for (const { src, width, height } of Object.values(leagueLogo)) expect(file(src)).toContain(`<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"`);
  });

  it("ships without Figma's canvas, layer names or fonts, in a few kilobytes", () => {
    for (const { src } of Object.values(leagueLogo)) {
      const svg = file(src);
      expect([src, svg.length < 9 * 1024, /#1E1E1E|<text|<image|font-family/.test(svg)]).toEqual([src, true, false]);
      expect([src, [...svg.matchAll(/ id="([^"]+)"/g)].every(([, id]) => svg.includes(`url(#${id})`))]).toEqual([src, true]);
    }
  });

  it("lists the mark's shapes exactly as the file draws them, in order", () => {
    const drawn = [...file(leagueLogo.mark.src).matchAll(/<(path|rect) ([^>]*)\/>/g)].map(([, tag, attributes]) => ({ tag, ...Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value])) }));
    expect(markShapes).toEqual(drawn);
    expect(markShapes.length).toBe(49);
    // The four Google colours and the letter's shaded faces, and nothing else.
    expect(new Set(markShapes.map((shape) => shape.fill)).size).toBeLessThanOrEqual(10);
  });
});
