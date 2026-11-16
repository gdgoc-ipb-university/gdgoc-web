/**
 * The landing's on-screen display (#316): what a video recorder would print over the tape. Pure helpers; `OsdBar`
 * reads the page and writes the result.
 */
export type OsdMode = "play" | "ff" | "rew" | "stop" | "pause";

/** Scrolling faster than this, in px per ms, reads as winding the tape. */
export const windSpeed = 2.4;

/**
 * PAUSE while the site's motion is off; STOP at the end of the page; FF or REW while the page scrolls fast, down or
 * up; PLAY otherwise. `speed` is signed: positive is down.
 */
export function osdMode({ animated, atEnd, speed }: { animated: boolean; atEnd: boolean; speed: number }): OsdMode {
  if (!animated) return "pause";
  if (atEnd) return "stop";
  if (Math.abs(speed) >= windSpeed) return speed > 0 ? "ff" : "rew";
  return "play";
}

/** The tape counter for a scroll position: 96 px is one second of tape, at 30 frames a second. */
export function tapeCounter(scrollY: number) {
  const frames = Math.max(0, Math.round((scrollY / 96) * 30));
  const pad = (value: number) => String(value).padStart(2, "0");
  const seconds = Math.floor(frames / 30);
  return `SP ${Math.floor(seconds / 3600)}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}:${pad(frames % 30)}`;
}
