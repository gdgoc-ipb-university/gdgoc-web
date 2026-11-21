"use client";

import { useEffect, useRef } from "react";
import { chapterAt } from "@/lib/journey";
import { osdMode, tapeCounter } from "@/lib/osd";
import { useExperience } from "./experience-provider";

/** The reader's eye line, as a share of the viewport's height: the journey's own. */
const eyeLine = 0.55;
/** How long FF or REW stays on after the page last scrolled fast (ms). */
const windHold = 260;

/**
 * The landing's on-screen display (#316), in place of the scroll progress bar: PLAY, FF or STOP, the chapter being
 * read, one square per chapter and a tape counter, along the bottom of the screen. It reads the chapters from the
 * page (`[data-chapter]`, their badges and colours), so it has no list of its own. Decoration only: hidden from
 * assistive tech and never in the way of a tap. `globals.css` hides it while Bogor Run is being played, from the
 * game's own `data-playing`. Scrolling writes straight to the DOM, so it never re-renders.
 */
export function OsdBar() {
  const bar = useRef<HTMLDivElement>(null);
  const { animated } = useExperience();
  useEffect(() => {
    const node = bar.current;
    if (!node) return;
    const chip = node.querySelector<HTMLElement>(".osd-chip")!;
    const name = node.querySelector<HTMLElement>(".osd-name")!;
    const count = node.querySelector<HTMLElement>(".osd-count")!;
    const squares = Array.from(node.querySelectorAll<HTMLElement>(".osd-squares i"));
    let frame = 0;
    let wind = 0;
    let woundAt = -windHold;
    let last = { y: window.scrollY, at: performance.now() };
    let shown: number | undefined;
    const paint = () => {
      frame = 0;
      const chapters = Array.from(document.querySelectorAll<HTMLElement>("[data-chapter]"));
      const line = window.innerHeight * eyeLine;
      const ended = (document.getElementById("join")?.getBoundingClientRect().top ?? Infinity) <= line;
      const index = chapterAt(chapters.map((chapter) => chapter.getBoundingClientRect().top), line);
      const now = performance.now();
      const speed = now > last.at ? (window.scrollY - last.y) / (now - last.at) : 0;
      last = { y: window.scrollY, at: now };
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      const mode = osdMode({ animated, atEnd, speed });
      // FF and REW hold for a moment, so the word does not flicker back to PLAY between scroll events.
      if (mode === "ff" || mode === "rew") {
        woundAt = now;
        clearTimeout(wind);
        wind = window.setTimeout(schedule, windHold);
        node.dataset.mode = mode;
      } else if (mode !== "play" || now - woundAt >= windHold) {
        node.dataset.mode = mode;
      }
      const at = ended ? chapters.length : index;
      if (at !== shown) {
        const chapter = chapters[index];
        node.dataset.at = at < 0 ? "start" : ended ? "end" : "chapter";
        chip.dataset.color = ended ? "green" : chapter?.dataset.color ?? "blue";
        chip.textContent = ended ? "END" : `CH ${chapter?.querySelector(".chapter-number")?.textContent ?? ""}`;
        name.textContent = ended ? "Giliranmu" : chapter?.querySelector(".chapter-label")?.textContent ?? "";
        squares.forEach((square, each) => {
          if (each <= index) square.dataset.color = chapters[each]?.dataset.color ?? "blue";
          else delete square.dataset.color;
        });
      }
      // With motion off the counter only moves when the chapter does.
      if (animated || at !== shown) count.textContent = tapeCounter(window.scrollY);
      shown = at;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    paint();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(wind);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [animated]);

  return (
    <div ref={bar} className="osd" aria-hidden="true" data-mode="pause" data-at="start">
      <span className="osd-side">
        <span className="osd-icon"><i /></span>
        <span className="osd-mode" />
        <span className="osd-chip" />
        <span className="osd-name" />
      </span>
      <span className="osd-side">
        <span className="osd-squares"><i /><i /><i /><i /><i /></span>
        <span className="osd-count">{tapeCounter(0)}</span>
      </span>
    </div>
  );
}
