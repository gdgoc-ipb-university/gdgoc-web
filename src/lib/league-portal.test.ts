import { describe, expect, it } from "vitest";
import { createPush, portalBlocks, portalProgress, pushDistance } from "./league-portal";

describe("the portal's push (#512)", () => {
  it("opens the next page on a fresh push at the end of the page", () => {
    const push = createPush();
    expect(push.input(120, false, 0)).toBe(0);
    // The same wheel gesture carries on at the end: it brought the visitor here, so it does not count.
    expect(push.input(120, true, 50)).toBe(0);
    expect(push.input(120, true, 100)).toBe(0);
    // After a pause, a new push counts.
    expect(push.input(40, true, 400)).toBeCloseTo(40 / pushDistance);
    expect(push.input(60, true, 430)).toBe(1);
  });

  it("ignores momentum, however long it runs", () => {
    const push = createPush();
    push.input(80, false, 0);
    for (let time = 16; time < 1500; time += 16) expect(push.input(30, true, time)).toBe(0);
  });

  it("takes a push from a position restored at the end, as going back leaves it", () => {
    const push = createPush();
    expect(push.input(40, true, 0)).toBeCloseTo(0.4);
    expect(push.input(-300, false, 1000)).toBe(0);
    expect(push.input(300, true, 1050)).toBe(0);
    expect(push.input(pushDistance, true, 2000)).toBe(1);
  });

  it("counts a swipe only when the touch began at the end", () => {
    const push = createPush();
    push.touchStart(false);
    expect(push.input(90, false, 0)).toBe(0);
    expect(push.input(90, true, 16)).toBe(0);
    push.touchStart(true);
    expect(push.input(60, true, 600)).toBeCloseTo(0.6);
    expect(push.input(60, true, 616)).toBe(1);
  });

  it("starts again after scrolling up, and after a push left unfinished", () => {
    const push = createPush();
    push.input(10, false, 0);
    expect(push.input(60, true, 500)).toBeCloseTo(0.6);
    expect(push.input(-20, true, 520)).toBe(0);
    expect(push.input(60, true, 900)).toBeCloseTo(0.6);
    expect(push.input(60, true, 2200)).toBeCloseTo(0.6);
    push.left();
    expect(push.input(60, true, 2210)).toBe(0);
  });
});

describe("the portal's blocks (#512)", () => {
  const blocks = portalBlocks();
  const radius = (block: { x: number; y: number }) => Math.hypot(block.x, block.y);

  it("draws a fixed tunnel: nine rings of eight blocks, in the four colours", () => {
    expect(blocks).toHaveLength(72);
    expect(blocks).toEqual(portalBlocks());
    const colours = Object.fromEntries(["blue", "green", "red", "yellow"].map((color) => [color, blocks.filter((block) => block.color === color).length]));
    for (const count of Object.values(colours)) expect(count).toBeGreaterThanOrEqual(14);
    // Blocks stand all the way round the doorway, not in a few streams.
    const sides = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]) => blocks.filter((block) => Math.sign(block.x || 1) === x && Math.sign(block.y || 1) === y).length);
    for (const count of sides) expect(count).toBeGreaterThanOrEqual(12);
  });

  it("makes blocks small by the doorway and very large at the edges, where some are cropped", () => {
    const ordered = [...blocks].sort((a, b) => radius(a) - radius(b));
    const area = (block: { width: number; height: number }) => block.width * block.height;
    const mean = (list: typeof blocks) => list.reduce((sum, block) => sum + area(block), 0) / list.length;
    expect(mean(ordered.slice(48))).toBeGreaterThan(mean(ordered.slice(24, 48)) * 4);
    expect(mean(ordered.slice(24, 48))).toBeGreaterThan(mean(ordered.slice(0, 24)) * 4);
    // At rest on a 16:9 screen, 50vmax by 28vmax from the centre, several blocks straddle an edge and are cropped by it.
    const straddles = (at: number, size: number, edge: number) => Math.abs(at) - size / 2 < edge && Math.abs(at) + size / 2 > edge;
    expect(blocks.filter((block) => straddles(block.x * block.to, block.width * block.to, 50) || straddles(block.y * block.to, block.height * block.to, 28)).length).toBeGreaterThanOrEqual(8);
    expect(Math.max(...blocks.map((block) => block.width))).toBeGreaterThan(20);
    // The far blocks are dimmer than the near ones.
    expect(ordered[0].light).toBeLessThan(ordered[71].light);
  });

  it("moves every block toward the centre along its own line, the near ones furthest, and keeps the wall whole", () => {
    for (const block of blocks) expect(block.to > 0.3 && block.to < 1).toBe(true);
    const ordered = [...blocks].sort((a, b) => radius(a) - radius(b));
    expect(ordered.map((block) => block.to)).toEqual([...ordered.map((block) => block.to)].sort((a, b) => b - a));
    // No block overtakes another on the way in, and the outermost still reach the screen's corners at the end.
    const ends = ordered.map((block) => radius(block) * block.to);
    expect(ends).toEqual([...ends].sort((a, b) => a - b));
    const last = ordered[71];
    expect(radius(last) * last.to + (Math.max(last.width, last.height) * last.to) / 2).toBeGreaterThan(58);
    // The outermost ring starts beyond the corners and comes in.
    expect(radius(last) - Math.max(last.width, last.height) / 2).toBeGreaterThan(71);
  });
});

describe("the portal's progress (#512)", () => {
  it.each([
    { top: 900, height: 1500, progress: 0 },
    { top: 800, height: 1500, progress: 0 },
    { top: 50, height: 1500, progress: 0.5 },
    { top: -700, height: 1500, progress: 1 },
    { top: -900, height: 1500, progress: 1 },
    { top: 0, height: 0, progress: 0 },
  ])("runs from 0 as the portal's top enters the screen to 1 at its end: $progress at top $top, height $height", ({ top, height, progress }) => {
    expect(portalProgress(top, height, 800)).toBe(progress);
  });
});
