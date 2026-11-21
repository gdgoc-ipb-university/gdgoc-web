// Bogor Run's one haptic: a short buzz on a crash, for phones played with the sound off or in a noisy room.
// Nothing here reads browser globals at import time: the landing page renders on the server too.

/** Milliseconds. Long enough to feel as a bump, far too short to feel like an alarm. */
export const CRASH_BUZZ = 60;

/**
 * Vibrates once where the browser can (Chrome on Android; Safari on iOS has no Vibration API). Returns whether the
 * browser took it, and never throws: a missing or blocked API must never break the game.
 */
export function buzz(ms: number) {
  try {
    return typeof navigator !== "undefined" && typeof navigator.vibrate === "function" && navigator.vibrate(ms);
  } catch { return false; }
}
