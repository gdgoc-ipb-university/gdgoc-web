import { describe, expect, it } from "vitest";
import { clusterGrid, cornerCluster, cornerColors, markGrid, markPixels } from "./pixel-clusters";

describe("corner clusters", () => {
  it("draws the same cells every time, inside the grid, with the corner itself filled", () => {
    for (const corner of [0, 1, 2, 3]) {
      const cells = cornerCluster(corner);
      expect(cells).toEqual(cornerCluster(corner));
      expect(cells.some((cell) => cell.x === 0 && cell.y === 0)).toBe(true);
      expect(cells.every((cell) => cell.x >= 0 && cell.x < clusterGrid.columns && cell.y >= 0 && cell.y < clusterGrid.rows)).toBe(true);
      expect(new Set(cells.map((cell) => `${cell.x},${cell.y}`)).size).toBe(cells.length);
    }
  });

  it("leads each corner with its own colour", () => {
    for (const [corner, color] of cornerColors.entries()) {
      const cells = cornerCluster(corner);
      expect(cells.filter((cell) => cell.color === color).length).toBeGreaterThan(cells.length / 2);
    }
  });
});

describe("the mark", () => {
  const pixels = markPixels();

  it("is two mirrored chevrons, red over blue and green over yellow", () => {
    expect(pixels).toHaveLength(54);
    expect(pixels.every((pixel) => pixel.x >= 0 && pixel.x < markGrid.columns && pixel.y >= 0 && pixel.y < markGrid.rows)).toBe(true);
    expect(new Set(pixels.map((pixel) => `${pixel.x},${pixel.y}`)).size).toBe(54);
    for (const pixel of pixels) {
      const left = pixel.x < markGrid.columns / 2, top = pixel.y < 4;
      expect(pixel.color).toBe(left ? (top ? "red" : "blue") : top ? "green" : "yellow");
      // The mirror image of every pixel is part of the mark too.
      expect(pixels.some((other) => other.x === markGrid.columns - 1 - pixel.x && other.y === pixel.y)).toBe(true);
    }
    // The "<" points left: its middle row starts at the left edge.
    expect(pixels.filter((pixel) => pixel.y === 4 && pixel.x < 8).map((pixel) => pixel.x)).toEqual([0, 1, 2]);
  });

  it("starts every pixel on its own cell of its colour's corner", () => {
    const starts = new Set<string>();
    for (const pixel of pixels) {
      expect(cornerColors[pixel.corner]).toBe(pixel.color);
      expect(cornerCluster(pixel.corner)).toContainEqual({ ...pixel.from, color: pixel.color });
      starts.add(`${pixel.corner}:${pixel.from.x},${pixel.from.y}`);
      expect(pixel.delay).toBeGreaterThanOrEqual(0);
      expect(pixel.delay).toBeLessThan(1);
    }
    expect(starts.size).toBe(54);
  });
});
