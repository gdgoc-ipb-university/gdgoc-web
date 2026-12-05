import { describe, expect, it } from "vitest";
import { createPush, portalBlocks, pushDistance } from "./league-portal";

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
  it("draws four streams, one per colour, each from its own corner, growing toward the corner", () => {
    const blocks = portalBlocks();
    expect(blocks).toHaveLength(44);
    expect(blocks).toEqual(portalBlocks());
    for (const [color, x, y] of [["blue", -1, -1], ["green", 1, -1], ["red", -1, 1], ["yellow", 1, 1]] as const) {
      const stream = blocks.filter((block) => block.color === color);
      expect(stream).toHaveLength(11);
      expect(stream.every((block) => Math.sign(block.x) === x && Math.sign(block.y) === y)).toBe(true);
      expect(stream.map((block) => block.size)).toEqual([...stream.map((block) => block.size)].sort((a, b) => a - b));
      expect(stream.every((block) => block.size % 12 === 0)).toBe(true);
    }
  });
});
