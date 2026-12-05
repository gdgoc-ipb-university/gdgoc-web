/**
 * The pure parts of the league's portal footer (#512): where its blocks sit and how far they travel, how far the
 * visitor has scrolled through it, and when scrolling on past the end of the page counts as a push into the next page.
 */

export type PortalBlock = { x: number; y: number; width: number; height: number; to: number; light: number; color: "blue" | "green" | "red" | "yellow" };

const colors = ["blue", "red", "yellow", "green"] as const;
/** How far the tunnel recedes over the scroll: a block at radius r ends at r / (1 + recede × r). */
const recede = 0.011;

/**
 * The portal's blocks: a tunnel seen from inside, with the doorway at its far end. They stand in rings around the
 * centre of the stage, twelve places to a ring with eight filled, and each ring is 1.42 times the radius of the one
 * inside it with blocks as much larger, so blocks are small by the doorway and very large at the screen's edges,
 * where the edge crops them. `x`, `y`, `width` and `height` are in `vmax` from the centre. As the visitor scrolls,
 * each block travels along its own line toward the centre and shrinks by `to`, the share of its radius and size it
 * keeps at the end: near blocks, the outer ones, travel furthest, as they would in a real tunnel. The outermost ring
 * starts off the screen and comes in, so the wall stays whole. `light` dims the far blocks. The spread is fixed, so
 * the server and the browser draw the same blocks.
 */
export function portalBlocks(rings = 9, places = 12): PortalBlock[] {
  return Array.from({ length: rings }, (_, ring) => {
    const radius = 8 * 1.42 ** ring;
    return Array.from({ length: places }, (_, place) => place).filter((place) => (place * 5 + ring * 7) % 3 !== 0).map((place) => {
      // Each block steps off its ring and its place by a fixed amount, so the rings do not read as circles.
      const drift = (((place * 7 + ring * 3) % 5) - 2) / 2;
      const reach = radius * (1 + drift * 0.09);
      const angle = ((place + (ring % 2) / 2 + drift * 0.12) / places) * Math.PI * 2;
      const size = reach * 0.4;
      // One block in four is a slab, wide or tall.
      const slab = (place + ring * 2) % 4 === 0 ? ((place + ring) % 2 ? 1.5 : 0.66) : 1;
      const round = (value: number) => Math.round(value * 100) / 100;
      return {
        x: round(Math.cos(angle) * reach), y: round(Math.sin(angle) * reach), width: round(size * slab), height: round(size / slab),
        to: round(1 / (1 + recede * reach)), light: round(Math.min(1, 0.3 + ring * 0.14)), color: colors[(place * 3 + ring + (place >> 2)) % 4],
      };
    });
  }).flat();
}

/**
 * How far the visitor has scrolled through the portal, from 0 as its top edge enters the screen to 1 at its end:
 * the same range the scroll-driven animation runs over, for browsers that are driven from script instead.
 */
export const portalProgress = (top: number, height: number, viewport: number) => (height > 0 ? Math.min(1, Math.max(0, (viewport - top) / height)) : 0);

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
