"use client";

import { useEffect, useId, useRef, useState } from "react";
import { elysia } from "@/lib/backend/config";
import { backendNotice, backendNoticeDue } from "@/lib/backend-notice";
import { communityLinks } from "@/lib/community";
import { Arrow } from "./icons";
import "./backend-notice.css";

function closedBefore() {
  try { return localStorage.getItem(backendNotice.seenKey) !== null; } catch { return false; }
}

function rememberClosed() {
  try { localStorage.setItem(backendNotice.seenKey, "1"); } catch { /* storage blocked: it shows again on the next page load */ }
}

/**
 * Tells visitors once that the site moved to the Elysia backend (#878). Only an Elysia build renders it: on switch night
 * a Convex build of the same commit serves until the switch, and must say nothing. Mounted once in the root layout, so
 * it covers both hosts and every page; `challengeUrl` defaults to `backendNotice.challengeUrl`.
 */
export function BackendNotice({ challengeUrl = backendNotice.challengeUrl }: { challengeUrl?: string | null }) {
  return elysia ? <Notice challengeUrl={challengeUrl} /> : null;
}

/**
 * A card in the corner, decided in the browser after hydration from the clock and localStorage, so the prerendered page
 * never contains it and nothing moves when it appears. Not modal: the page stays usable around it (payments, uploads,
 * forms). It takes focus only when nothing else has it; Escape inside it or "Mengerti" closes it for good in this
 * browser, and focus goes back to where it came from.
 */
function Notice({ challengeUrl }: { challengeUrl: string | null }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const card = useRef<HTMLElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (backendNoticeDue(Date.now()) && !closedBefore()) setOpen(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    const active = document.activeElement;
    if (open && (!active || active === document.body)) card.current?.focus({ preventScroll: true });
  }, [open]);

  if (!open) return null;
  const close = () => {
    rememberClosed();
    if (card.current?.contains(document.activeElement) && returnTo.current?.isConnected) returnTo.current.focus({ preventScroll: true });
    setOpen(false);
  };

  return <section
    ref={card}
    className="backend-notice"
    role="dialog"
    aria-labelledby={`${id}-title`}
    aria-describedby={`${id}-body`}
    tabIndex={-1}
    onFocus={(event) => {
      const from = event.relatedTarget;
      if (from instanceof HTMLElement && !event.currentTarget.contains(from)) returnTo.current = from;
    }}
    onKeyDown={(event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
    }}
  >
    <p className="eyebrow">GDGoC IPB · Pembaruan situs</p>
    <h2 id={`${id}-title`} className="backend-notice-title">Situs kami pindah ke backend baru</h2>
    <p id={`${id}-body`} className="backend-notice-text">
      Situs GDGoC IPB sekarang berjalan di backend baru yang dibangun dengan Elysia, Bun, dan PostgreSQL, supaya halaman terbuka dan data tersimpan lebih cepat dan lebih efisien.
    </p>
    <p className="backend-notice-text">
      Kalau ada yang terasa janggal, kabari kami di <a href={communityLinks.discord} target="_blank" rel="noreferrer">Discord<span className="sr-only"> (buka tab baru)</span></a>.
    </p>
    <div className="backend-notice-actions">
      <button type="button" className="button button-blue" onClick={close}>Mengerti</button>
      {challengeUrl && <a className="text-link" href={challengeUrl} target="_blank" rel="noreferrer">Ikut Challenge-nya <Arrow external size={18} /><span className="sr-only"> (buka tab baru)</span></a>}
    </div>
  </section>;
}
