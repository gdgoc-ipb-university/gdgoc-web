"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button } from "react-aria-components/Button";
import type { CardScene, CardSide } from "@/lib/card-3d/scene";
import { useExperience } from "../experience-provider";
import { MemberCard, passFont, type CardFace } from "../member-card-face";
import { PixelIcon } from "../pixel-icons";
import { cardFaceRenderer, type CardFaceImage, type DrawCardFaces } from "./card-image";
import "./card-stage.css";

/** The faces are drawn at twice the trim size, so the text stays sharp on a 2× screen. */
const faceScale = 2;
/** A stalled download or GPU gives way to the flat card. */
const patience = 12_000;

const never = () => () => {};
/** Whether to try the 3D card at all; `?webgl=off` shows the flat one, as on the landing. */
const canDraw = () => typeof WebGL2RenderingContext !== "undefined" && new URLSearchParams(window.location.search).get("webgl") !== "off";

/**
 * The stage at the top of the card page (#980): the card in 3D on its lanyard, or the flat pair where that cannot be
 * drawn. The flat pair is always in the page, hidden visually behind the 3D card, as its text for screen readers, so
 * `back` must hold nothing focusable. `url` is null on a blocked card, which then never reaches the scene with a QR.
 */
export function CardStage({ card, url, intro, back, children }: { card: CardFace | null; url: string | null; intro: ReactNode; back: ReactNode; children?: ReactNode }) {
  const { animated } = useExperience();
  const supported = useSyncExternalStore(never, canDraw, () => true);
  const host = useRef<HTMLDivElement>(null), spot = useRef<HTMLDivElement>(null), motion = useRef(animated);
  const [scene, setScene] = useState<CardScene | null>(null);
  const [drawn, setDrawn] = useState<boolean | null>(null);
  const [broken, setBroken] = useState(false);
  const [side, setSide] = useState<CardSide>("front");
  const faces = useRef<Promise<DrawCardFaces> | null>(null);
  const mode = !supported || broken || drawn === false ? "flat" : drawn ? "3d" : "loading";
  const wanted = Boolean(card) && supported && !broken;

  useEffect(() => {
    const area = host.current, place = spot.current;
    if (!wanted || !area || !place) return;
    let gone = false, mounted: CardScene | null = null;
    const giveUp = () => { if (!gone) setBroken(true); };
    const watchdog = setTimeout(giveUp, patience);
    import("@/lib/card-3d/scene").then(async ({ mountCard }) => {
      // The strap's lettering is drawn once, so its font comes first.
      await document.fonts?.load(`400 54px ${passFont.family}`).catch(() => {});
      if (gone) return;
      mounted = mountCard(area, {
        spot: place, font: passFont.family, animated: motion.current,
        onReady: () => { clearTimeout(watchdog); setDrawn(true); },
        onFailure: () => setDrawn(false),
        onTap: () => setSide((now) => now === "front" ? "back" : "front"),
      });
      setScene(mounted);
    }).catch(giveUp);
    return () => { gone = true; clearTimeout(watchdog); mounted?.dispose(); setScene(null); };
  }, [wanted]);

  useEffect(() => { motion.current = animated; scene?.setAnimated(animated); }, [scene, animated]);
  useEffect(() => { scene?.setSide(side); }, [scene, side]);

  // Only what is printed: a new object with the same facts from the server draws nothing.
  const print = card && JSON.stringify({
    name: card.name, photo: card.photo, campus: card.campus, studyProgram: card.studyProgram, number: card.number, period: card.period,
    memberType: card.memberType, division: card.division, url,
  } satisfies CardFaceImage);
  useEffect(() => {
    if (!scene || !print) return;
    let stale = false;
    (faces.current ??= cardFaceRenderer(faceScale)).then((draw) => draw(JSON.parse(print)))
      .then((next) => { if (!stale) scene.setFaces(next); })
      .catch(() => { if (!stale) setBroken(true); });
    return () => { stale = true; };
  }, [scene, print]);

  return <div className="card-stage-frame"><div className="card-stage" data-mode={mode} data-blocked={Boolean(card) && url === null}>
    <div ref={host} className="card-stage-backdrop" aria-hidden="true" />
    {intro}
    <div ref={spot} className="card-stage-spot">
      {!card ? <p role="status">Menyiapkan kartu anggotamu…</p> : mode === "loading" && <p aria-hidden="true">Memasang tali kartu…</p>}
    </div>
    {card && <div className={mode === "flat" ? "card-stage-flat" : "sr-only"}><MemberCard card={card} back={back} /></div>}
    <div className="card-stage-dock">{card && <>
      {children}
      {mode !== "flat" && <Button className="button button-quiet" isDisabled={mode === "loading"} onPress={() => setSide(side === "front" ? "back" : "front")}>
        <PixelIcon name="redo" size={18} />{side === "front" ? "Lihat belakang" : "Lihat depan"}
      </Button>}
      {mode === "3d" && <p className="card-stage-hint" aria-hidden="true">{animated ? "Tarik kartunya biar berayun, ketuk untuk membalik." : "Ketuk kartunya untuk membalik."}</p>}
    </>}</div>
  </div></div>;
}
