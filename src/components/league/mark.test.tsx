// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { markShapes } from "@/lib/league-logo";
import { markFlight } from "./mark";

describe("the hero's lettermark (#512)", () => {
  it("gives every face and block a start and a delay, and leaves the covered copy where it is", () => {
    const flights = markShapes.map(markFlight);
    expect(flights.map(({ part }) => part).join(" ")).toMatch(/^(under ){13}((face|block) )*(block ?)+$/);
    expect(flights.filter(({ part }) => part === "face")).toHaveLength(12);
    expect(flights.filter(({ part }) => part === "block")).toHaveLength(24);
    for (const { part, from, delay } of flights) {
      if (part === "under") expect([from, delay]).toEqual([[0, 0], 0]);
      else expect(from.every(Number.isFinite) && Math.hypot(from[0], from[1]) > 0).toBe(true);
      // The whole assembly is done within a second of the page showing.
      expect(delay).toBeLessThanOrEqual(700);
    }
    // The loose blocks trail to the left of the letter, so they arrive from the left.
    expect(flights.filter(({ part }) => part === "block").every(({ from }) => from[0] < 0)).toBe(true);
  });
});
