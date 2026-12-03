"use client";

import { useSyncExternalStore, type CSSProperties } from "react";
import { useExperience } from "@/components/experience-provider";
import type { LeagueTheme } from "@/lib/league-theme";
import { reducedMotionQuery } from "@/lib/motion";

function subscribe(notify: () => void) {
  const query = window.matchMedia(reducedMotionQuery);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}
const reduced = () => window.matchMedia(reducedMotionQuery).matches;

/**
 * The theme's sprite loop over its hero scene (#463). It plays only while the site's motion is on and the system does
 * not ask for reduced motion, even when the visitor turned motion on; otherwise it holds its first frame. The server
 * renders it still.
 */
export function ThemeSprite({ sprite, scene }: { sprite: NonNullable<LeagueTheme["sprite"]>; scene: { width: number; height: number } }) {
  const { animated } = useExperience();
  const still = useSyncExternalStore(subscribe, reduced, () => true);
  const style = {
    left: `${(sprite.x / scene.width) * 100}%`,
    top: `${(sprite.y / scene.height) * 100}%`,
    width: `${(sprite.width / scene.width) * 100}%`,
    aspectRatio: `${sprite.width} / ${sprite.height}`,
    "--sprite": `url(${sprite.src})`,
    "--sprite-frames": sprite.frames,
    "--sprite-duration": `${sprite.frames / sprite.fps}s`,
  } as CSSProperties;
  return <span className="league-sprite" style={style} data-play={animated && !still ? "" : undefined} aria-hidden="true" />;
}
