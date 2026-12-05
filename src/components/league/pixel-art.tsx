import type { CSSProperties } from "react";
import { preload } from "react-dom";
import type { LeagueArt } from "@/lib/league-art";

/**
 * A piece of the league's pixel art (#512), shown at a whole multiple of its natural size: its width is `--w` art
 * pixels times `--u`, the screen's pixel scale, set in `globals.css`. `alt` is empty unless the piece is the one
 * description of its scene. Pieces below the first screen load lazily. `priority` is for the hero's pieces, which load
 * at once; `priority="high"` is for the one piece that is the page's largest paint, which is also preloaded from the
 * document's head, ahead of the scripts, so that it does not wait a round trip behind them on a phone.
 */
export function PixelArt({ art, alt = "", className, priority = false }: { art: LeagueArt; alt?: string; className?: string; priority?: boolean | "high" }) {
  const high = priority === "high";
  if (high) preload(art.src, { as: "image", fetchPriority: "high" });
  // eslint-disable-next-line @next/next/no-img-element -- pixel art at its natural grid, scaled nearest-neighbour, which the optimiser would smooth
  return <img className={className ? `pixel-art ${className}` : "pixel-art"} src={art.src} width={art.width} height={art.height} alt={alt}
    style={{ "--w": art.width } as CSSProperties} loading={priority ? undefined : "lazy"} fetchPriority={high ? "high" : undefined} decoding={high ? undefined : "async"} />;
}
