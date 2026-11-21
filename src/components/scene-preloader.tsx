"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { armDecode, playDecode } from "@/lib/decode";
import { dissolveOrder } from "@/lib/pixel-clusters";
import { DecodeText } from "./decode-text";
import { useExperience } from "./experience-provider";
import { PixelDino } from "./icons";
import { PixelClusters, PixelMark } from "./pixel-clusters";
import type { SceneStatus } from "./campus-environment";

/** A scene that is ready this soon after the page hydrates skips the intro (ms). A cached visit usually is. */
const grace = 600;
/** How long the intro takes to form the mark, and the dissolve to clear (ms). `globals.css` times its keyframes to match. */
const introTime = 1300;
const dissolveTime = 640;
/** The dissolve when the intro was skipped: the scene was ready, so the screen should not linger. */
const quickDissolveTime = 380;

type Blocks = { columns: number; delays: number[] };

/**
 * The loading screen (#313): pixel clusters in the corners converge into the `< >` mark, the name decodes in, and on
 * release the screen dissolves in blocks into the hero. A native modal dialog, so the page stays out of the focus
 * order. Releases on a rendered WebGL frame, or a settled static-image fallback; `onFinish` runs once it has closed.
 * With motion off it is a still screen that closes at once.
 */
export function ScenePreloader({ status, onFinish }: { status: SceneStatus; onFinish?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { animated } = useExperience();
  const [finished, setFinished] = useState(false);
  // Whether the intro plays or is skipped; undecided until the page knows motion is on.
  const [play, setPlay] = useState<"intro" | "skip" | null>(null);
  const [blocks, setBlocks] = useState<Blocks | null>(null);
  const [revealing, setRevealing] = useState(false);
  const introAt = useRef(0);
  const loading = status === "loading";

  useEffect(() => {
    if (finished) return;
    const node = dialog.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Native modal behavior keeps the page out of the keyboard focus order.
    node?.showModal();
    return () => {
      node?.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [finished]);

  useEffect(() => {
    if (finished) onFinish?.();
  }, [finished, onFinish]);

  // Decide the intro: skipped when the scene is already ready, played once it is clear there is something to wait for.
  useEffect(() => {
    const node = dialog.current;
    if (!animated || finished || play || !node) return;
    const timer = window.setTimeout(() => {
      // Where the mark sits, so its pixels can start on the corner clusters.
      const mark = node.querySelector(".pixel-mark")?.getBoundingClientRect();
      for (const [name, value] of [["mark-x", mark?.left], ["mark-y", mark?.top], ["view-w", node.clientWidth], ["view-h", node.clientHeight]] as const)
        node.style.setProperty(`--${name}`, `${value ?? 0}px`);
      // The first decision stands: a scene that turns ready a moment later must not cut a started intro short.
      setPlay((decided) => decided ?? (loading ? "intro" : "skip"));
    }, loading ? grace : 0);
    return () => clearTimeout(timer);
  }, [animated, finished, play, loading]);

  // Before the paint that starts the intro, so the name is never seen whole and then typed out.
  useLayoutEffect(() => {
    const node = dialog.current;
    if (play !== "intro" || !node) return;
    introAt.current = performance.now();
    const [name, state] = Array.from(node.querySelectorAll<HTMLElement>("[data-decode]"));
    armDecode(name);
    const stops = [playDecode(state, { delay: 150, duration: 600 }), playDecode(name, { delay: 800, duration: 320 })];
    return () => stops.forEach((stop) => stop());
  }, [play]);

  useEffect(() => {
    if (loading || finished || (animated && !play)) return;
    let timer = 0;
    const frame = requestAnimationFrame(() => {
      const release = () => {
        const node = dialog.current;
        const time = play === "intro" ? dissolveTime : quickDissolveTime;
        if (animated && node) {
          const size = node.clientWidth < 760 ? 65 : 80;
          const columns = Math.ceil(node.clientWidth / size);
          setBlocks({ columns, delays: dissolveOrder(columns, Math.ceil(node.clientHeight / size)).map((share) => Math.round(share * (time - 120))) });
        }
        setRevealing(true);
        timer = window.setTimeout(() => setFinished(true), animated ? time : 0);
      };
      // Let the mark finish forming before the screen goes.
      const wait = animated && play === "intro" ? introAt.current + introTime - performance.now() : 0;
      if (wait > 0) timer = window.setTimeout(release, wait);
      else release();
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [loading, animated, finished, play]);

  if (finished) return null;
  return (
    <>
      <dialog
        ref={dialog}
        className={`scene-preloader${revealing ? " is-revealing" : ""}`}
        data-scene-preloader={revealing ? "revealing" : "loading"}
        data-play={play ?? undefined}
        aria-labelledby="preloader-heading"
        aria-describedby="preloader-status"
        onCancel={(event) => event.preventDefault()}
      >
        {blocks && (
          <div className="preloader-cells" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${blocks.columns}, 1fr)` }}>
            {blocks.delays.map((delay, index) => <i key={index} style={{ animationDelay: `${delay}ms` }} />)}
          </div>
        )}
        <PixelClusters />
        <div className="preloader-content">
          <div className="preloader-stage" aria-hidden="true">
            <PixelMark />
            <span className="preloader-dino">
              <PixelDino />
            </span>
          </div>
          <p className="eyebrow">GOOGLE DEVELOPER GROUP ON CAMPUS</p>
          <h2 id="preloader-heading"><DecodeText>GDGoC</DecodeText> <span className="slab">IPB</span></h2>
          <div className="preloader-blocks" aria-hidden="true">
            <i /><i /><i /><i />
          </div>
          <p id="preloader-status" role="status" aria-live="polite">
            <DecodeText>{status === "fallback" ? "Menyiapkan tampilan kampus" : "Menyiapkan kampus 3D"}</DecodeText>
          </p>
        </div>
        <span className="preloader-caption">TEMPAT BELAJAR & BIKIN KARYA BARENG</span>
      </dialog>
      <noscript><style>{`.scene-preloader { display: none !important; }`}</style></noscript>
    </>
  );
}
