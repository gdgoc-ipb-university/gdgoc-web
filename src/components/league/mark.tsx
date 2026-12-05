import type { CSSProperties } from "react";
import { leagueLogo, markShapes, type MarkShape } from "@/lib/league-logo";

/** The first shapes are the letter's lower copy, which the upper one covers; then its faces; then the loose blocks. */
const UNDER = 13;
const { width, height } = leagueLogo.mark;

/** The middle of a shape's box in the mark's units. The mark's paths use only M, L, H, V and Z, in absolute form. */
function middle(shape: MarkShape) {
  if (shape.tag === "rect") {
    const matrix = shape.transform?.match(/-?[\d.]+/g)?.map(Number);
    return matrix ? [matrix[4] + 18, matrix[5] + 32] : [Number(shape.x ?? 0) + 37, Number(shape.y ?? 0) + 37];
  }
  const xs: number[] = [], ys: number[] = [];
  for (const [, command, numbers] of shape.d!.matchAll(/([MLHV])([^MLHVZ]*)/g)) {
    const values = numbers.trim().split(/[ ,]+/).map(Number);
    if (command === "H") xs.push(...values);
    else if (command === "V") ys.push(...values);
    else values.forEach((value, index) => (index % 2 ? ys : xs).push(value));
  }
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/**
 * How each shape arrives when the mark assembles (`globals.css`, with motion on): `from` is where it starts, as an
 * offset in the mark's units, and `delay` is in milliseconds. The letter's faces close in from outside along the line
 * from the mark's middle, one after another; the loose blocks then arrive from the left, the way they trail. The lower
 * copy never moves: it shows when the letter is whole.
 */
export function markFlight(shape: MarkShape, index: number) {
  if (index < UNDER) return { part: "under" as const, delay: 0, from: [0, 0] };
  const [x, y] = middle(shape);
  if (shape.tag === "rect") {
    const block = markShapes.slice(0, index).filter((other, at) => at >= UNDER && other.tag === "rect").length;
    return { part: "block" as const, delay: 260 + block * 18, from: [-240 - (block % 4) * 60, ((block % 3) - 1) * 40] };
  }
  const face = markShapes.slice(UNDER, index).filter((other) => other.tag === "path").length;
  return { part: "face" as const, delay: face * 30, from: [Math.round((x - width / 2) * 0.55), Math.round((y - height / 2) * 0.55 - 60)] };
}

/**
 * The Tech League lettermark in the hero (#512): the logo's own shapes, drawn inline so that each can move. It is
 * decoration, since the title beside it says the name. Still, it is simply the mark.
 */
export function LeagueMark() {
  return <svg className="league-mark" viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">
    {markShapes.map(({ tag: Shape, ...shape }, index) => {
      const { part, delay, from } = markFlight({ tag: Shape, ...shape }, index);
      return <Shape key={index} {...shape} data-part={part} style={part === "under" ? undefined : { "--d": delay, "--fx": from[0], "--fy": from[1] } as CSSProperties} />;
    })}
  </svg>;
}
