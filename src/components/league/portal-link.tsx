"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useExperience } from "@/components/experience-provider";
import { createPush, portalProgress } from "@/lib/league-portal";
import { reducedMotionQuery } from "@/lib/motion";

function subscribe(notify: () => void) {
  const query = window.matchMedia(reducedMotionQuery);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}
const reduced = () => window.matchMedia(reducedMotionQuery).matches;

/** Keys that scroll the page down. */
const downKeys = new Set(["ArrowDown", "PageDown", " ", "End"]);
const atEnd = () => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
const typing = (target: EventTarget | null) => target instanceof HTMLElement && target.closest("a, button, input, textarea, select, summary, [contenteditable]") !== null;

/**
 * The portal's link (#512). It is a plain link to the next page. While the site's motion is on and the system does not
 * ask for reduced motion, scrolling on past the end of the page also opens it: `createPush` decides when a wheel, a
 * swipe or a key that scrolls down has become a push, and `--push` on the footer shows how far it is. Both ways then
 * navigate with the "portal" transition type, which the pages' view transition reads. The listeners are passive and
 * never stop a scroll, so the visitor can always scroll back up.
 *
 * The blocks follow the scroll through a scroll-driven animation in CSS. A browser without those gets the same motion
 * from here: `--p`, how far the visitor is through the portal, written once per frame while it is on screen, which
 * the stylesheet uses to place the same animation (`data-scrub`).
 */
export function PortalLink({ href, children }: { href: string; children: ReactNode }) {
  const router = useRouter();
  const { animated } = useExperience();
  const still = useSyncExternalStore(subscribe, reduced, () => true);
  const moving = animated && !still;
  const link = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!moving) return;
    const push = createPush();
    let touchY: number | null = null, gone = false;
    const portal = link.current?.closest<HTMLElement>(".league-portal") ?? null;
    const show = (pushed: number) => portal?.style.setProperty("--push", String(pushed));
    // Scroll-driven animations where the browser has them; otherwise the same animation, placed from here.
    const scrub = portal !== null && typeof CSS !== "undefined" && typeof CSS.supports === "function" && !CSS.supports("animation-timeline", "view()");
    let frame = 0;
    const place = () => {
      frame = 0;
      const { top, height } = portal!.getBoundingClientRect();
      portal!.style.setProperty("--p", portalProgress(top, height, window.innerHeight).toFixed(4));
    };
    if (scrub) { portal.dataset.scrub = ""; place(); }
    const feed = (amount: number, end = atEnd()) => {
      if (gone) return;
      const pushed = push.input(amount, end, performance.now());
      show(pushed);
      if (pushed < 1) return;
      gone = true;
      router.push(href, { transitionTypes: ["portal"] });
    };
    const wheel = (event: WheelEvent) => feed(event.deltaY * (event.deltaMode === 1 ? 16 : 1));
    const touchStart = (event: TouchEvent) => { touchY = event.touches[0].clientY; push.touchStart(atEnd()); };
    const touchMove = (event: TouchEvent) => {
      const y = event.touches[0].clientY;
      if (touchY !== null) feed(touchY - y);
      touchY = y;
    };
    const key = (event: KeyboardEvent) => { if (downKeys.has(event.key) && !event.shiftKey && !typing(event.target)) feed(120); };
    const scroll = () => {
      if (!atEnd()) { push.left(); show(0); }
      if (scrub && !frame) frame = requestAnimationFrame(place);
    };
    const options = { passive: true } as const;
    window.addEventListener("wheel", wheel, options);
    window.addEventListener("touchstart", touchStart, options);
    window.addEventListener("touchmove", touchMove, options);
    window.addEventListener("keydown", key);
    window.addEventListener("scroll", scroll, options);
    if (scrub) window.addEventListener("resize", scroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", scroll);
      if (scrub) { delete portal.dataset.scrub; portal.style.removeProperty("--p"); }
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("touchstart", touchStart);
      window.removeEventListener("touchmove", touchMove);
      window.removeEventListener("keydown", key);
      window.removeEventListener("scroll", scroll);
    };
  }, [moving, href, router]);

  return <Link ref={link} className="league-portal-link" href={href} transitionTypes={moving ? ["portal"] : undefined}>{children}</Link>;
}
