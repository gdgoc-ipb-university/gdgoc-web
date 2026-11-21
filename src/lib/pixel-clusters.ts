/**
 * The landing's pixel clusters and the `< >` mark they form (#313, from the animatic of #310). Pure and deterministic,
 * so the prerendered page and the browser draw the same cells.
 */
export type PixelColor = "blue" | "red" | "yellow" | "green";
export type Cell = { x: number; y: number; color: PixelColor };

const palette: PixelColor[] = ["blue", "red", "yellow", "green"];
/** The corners in order: top left, top right, bottom left, bottom right. Each is led by one colour. */
export const cornerColors: PixelColor[] = ["blue", "green", "yellow", "red"];
export const clusterGrid = { columns: 12, rows: 9 };
export const markGrid = { columns: 16, rows: 9 };

export function hash(n: number) {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** One corner's cluster. Cells count from the corner inward, so `x: 0, y: 0` is the corner itself. */
export function cornerCluster(corner: number): Cell[] {
  const cells: Cell[] = [];
  for (let x = 0; x < clusterGrid.columns; x++) {
    for (let y = 0; y < clusterGrid.rows; y++) {
      // Dense at the corner, ragged towards the middle of the screen.
      if (x + y * 1.2 > 4.2 + hash(corner * 1000 + x * 37 + y * 11) * 6.2) continue;
      const lead = hash(corner * 77 + Math.floor(x / 2) * 5 + Math.floor(y / 2) * 3) < 0.7;
      cells.push({ x, y, color: lead ? cornerColors[corner] : palette[Math.floor(hash(corner * 9 + x * 3 + y) * 4)] });
    }
  }
  return cells;
}

export type MarkPixel = Cell & {
  /** The corner this pixel leaves from, and the cluster cell it starts on. */
  corner: number;
  from: { x: number; y: number };
  /** When it sets off, as a share of the stagger. */
  delay: number;
};

/**
 * The mark: two chevrons three pixels thick, red over blue on the left and green over yellow on the right. Each pixel
 * starts on a cell of its own colour in the corner that colour leads.
 */
export function markPixels(): MarkPixel[] {
  const waiting = cornerColors.map((color, corner) => cornerCluster(corner).filter((cell) => cell.color === color));
  const pixels: MarkPixel[] = [];
  const add = (x: number, y: number, color: PixelColor) => {
    const corner = cornerColors.indexOf(color);
    const from = waiting[corner].shift() ?? { x: 0, y: 0 };
    pixels.push({ x, y, color, corner, from: { x: from.x, y: from.y }, delay: hash(pixels.length * 17) });
  };
  for (let row = -4; row <= 4; row++) {
    for (let thick = 0; thick < 3; thick++) {
      add(Math.abs(row) + thick, row + 4, row < 0 ? "red" : "blue");
      add(9 + 4 - Math.abs(row) + thick, row + 4, row < 0 ? "green" : "yellow");
    }
  }
  return pixels;
}

/**
 * When each block of the loading screen's dissolve goes, as a share of the dissolve: scattered, and drifting from the
 * top left to the bottom right. Blocks are listed row by row.
 */
export function dissolveOrder(columns: number, rows: number) {
  return Array.from({ length: columns * rows }, (_, index) =>
    (hash(index * 7 + 3) * 0.8 + ((index % columns) / columns) * 0.35 + (Math.floor(index / columns) / rows) * 0.25) / 1.4);
}
