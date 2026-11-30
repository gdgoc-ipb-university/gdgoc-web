"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Arrow } from "./icons";
import { playDecode } from "@/lib/decode";
import { CampusEnvironment, type SceneStatus } from "./campus-environment";
import { useExperience } from "./experience-provider";
import { MemberIntakePopup } from "./member-intake-popup";
import { ScenePreloader } from "./scene-preloader";
import { SlabTitle } from "./slab-title";

/** How long the hero's entrance takes with motion on (ms); the member intake popup waits for it. */
const entranceTime = 1500;

/** `oprecOpen`: whether the member oprec is open (#464); while closed the button leads to the ways to join instead. */
export function Hero({ oprecOpen }: { oprecOpen: boolean }) {
  const [sceneStatus, setSceneStatus] = useState<SceneStatus>("loading");
  // The member intake popup opens only once the loading screen, a native modal dialog of its own, has closed and the
  // hero has made its entrance.
  const [revealed, setRevealed] = useState(false);
  const [settled, setSettled] = useState(false);
  const reveal = useCallback(() => setRevealed(true), []);
  // Once the loading screen has gone, the two slabs stamp in while their text decodes (#314); the CSS does the stamps.
  const copy = useRef<HTMLDivElement>(null);
  const { animated } = useExperience();
  useLayoutEffect(() => {
    if (!revealed || !animated || !copy.current) return;
    const stops = Array.from(copy.current.querySelectorAll<HTMLElement>("h1 [data-decode]"), (text, index) => playDecode(text, { delay: 80 + index * 300 }));
    return () => stops.forEach((stop) => stop());
  }, [revealed, animated]);
  useEffect(() => {
    if (!revealed) return;
    const timer = window.setTimeout(() => setSettled(true), animated ? entranceTime : 0);
    return () => clearTimeout(timer);
  }, [revealed, animated]);
  return (
    <>
      <ScenePreloader status={sceneStatus} onFinish={reveal} />
      <MemberIntakePopup ready={settled && oprecOpen} />
      <section
        className="hero"
        aria-labelledby="hero-heading"
        data-campus-interactive
        data-revealed={revealed ? "" : undefined}
      >
        <div className="hero-art">
          <CampusEnvironment onStatusChange={setSceneStatus} />
        </div>
        <div className="hero-wash" />
        <div ref={copy} className="hero-copy">
          <SlabTitle as="h1" id="hero-heading" lead="Belajar teknologi" leadColor="blue" accent="bareng GDGoC IPB" color="red" decode />
          <p className="hero-description">
            Komunitas mahasiswa Bogor untuk belajar coding, UI/UX, dan AI lewat sesi praktik,
            proyek tim, dan diskusi bersama mentor
          </p>
          <Link className="button button-blue" href={oprecOpen ? "/dashboard" : "/bergabung"}>
            {oprecOpen ? "Gabung member" : "Cara bergabung"} <Arrow />
          </Link>
        </div>
        <a href="#community" className="hero-scroll" aria-label="Jelajahi komunitas">
          <Arrow down />
        </a>
      </section>
    </>
  );
}
