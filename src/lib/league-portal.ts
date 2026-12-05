/**
 * The pure parts of the league's portal footer (#512): where its blocks sit, and when scrolling on past the end of
 * the page counts as a push into the next page.
 */

export type PortalBlock = { x: number; y: number; size: number; color: "blue" | "green" | "red" | "yellow" };

/**
 * The portal's blocks: four streams, one per Google colour, each running from a corner toward the doorway. `x` and `y`
 * are fractions of half the portal's width and height from its centre, and `size` is in pixels on a 12 px grid: blocks
 * grow toward the corners, as if nearer. The streams come in flatter than the diagonal, which leaves the heading and
 * the link clear. The spread is fixed, so the server and the browser draw the same blocks.
 */
export function portalBlocks(perStream = 11): PortalBlock[] {
  const streams = [{ color: "blue", x: -1, y: -0.62 }, { color: "green", x: 1, y: -0.62 }, { color: "red", x: -1, y: 0.62 }, { color: "yellow", x: 1, y: 0.62 }] as const;
  return streams.flatMap((stream, s) => Array.from({ length: perStream }, (_, index) => {
    const reach = 0.16 + (index / (perStream - 1)) ** 1.25 * 0.98;
    // Each block steps off its stream's diagonal by a fixed amount, wider the further out it is.
    const drift = (((index * 7 + s * 3) % 5) - 2) * 0.05 * (0.6 + reach);
    return { color: stream.color, x: stream.x * (reach + drift), y: stream.y * (reach - drift), size: 12 * Math.round(1 + index * 0.3 + (index / 5) ** 2) };
  }));
}

/** Scrolling on by this many pixels, from a fresh gesture at the end of the page, opens the next page. */
export const pushDistance = 100;
/** A gesture is fresh when no scrolling input came for this long: momentum and held wheels never count. */
const quiet = 160;
/** A push left unfinished for this long starts again. */
const lapse = 1200;

/**
 * Whether scrolling on at the end of the page has become a push. Feed it every wheel, touch and key input with how far
 * it asks to scroll down (pixels, negative for up), whether the page was already at its end, and the time. It returns
 * the push so far from 0 to 1; at 1 the portal navigates. It counts only a gesture that starts at the end of the page:
 * the scroll that arrives there and its momentum never navigate, and neither does a held key or the End key that
 * brought the visitor down.
 */
export function createPush() {
  let fresh = false, sum = 0, last = -Infinity;
  return {
    /** A touch began: a new gesture, whatever came before. */
    touchStart(atEnd: boolean) { fresh = atEnd; sum = 0; },
    input(amount: number, atEnd: boolean, now: number) {
      const gap = now - last;
      last = now;
      if (!atEnd) { fresh = false; sum = 0; return 0; }
      if (gap >= quiet) fresh = true;
      if (gap >= lapse || amount < 0) sum = 0;
      if (fresh && amount > 0) sum += amount;
      return Math.min(1, sum / pushDistance);
    },
    /** The page left its end without an input the push saw, such as a dragged scrollbar. */
    left() { fresh = false; sum = 0; },
  };
}
