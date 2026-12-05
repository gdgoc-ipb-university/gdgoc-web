"use client";

import { useSyncExternalStore } from "react";

/** A clock that ticks once a second, read in whole seconds so the snapshot stays the same within one. */
const subscribe = (tick: () => void) => {
  const timer = window.setInterval(tick, 1000);
  return () => window.clearInterval(timer);
};
const secondNow = () => Math.floor(Date.now() / 1000) * 1000;
const serverNow = () => null;

const units = [["hari", 86400], ["jam", 3600], ["menit", 60], ["detik", 1]] as const;

/**
 * The hero's countdown (#543): until team registration opens it counts to the opening, then to the closing, and after
 * that it says registration has closed. It is drawn for the eye only; the sentence beside it in the hero's status
 * says the same once for assistive tech, so the ticking is never read out. Before hydration the digits are dashes,
 * since the page is prerendered and its time is not the visitor's.
 */
export function LeagueCountdown({ opensAt, closesAt }: { opensAt: number; closesAt: number }) {
  const now = useSyncExternalStore(subscribe, secondNow, serverNow);
  if (now !== null && now > closesAt) return <p className="league-countdown-closed" aria-hidden="true">Pendaftaran sudah ditutup</p>;
  const opening = now !== null && now < opensAt;
  const left = now === null ? null : Math.max(0, Math.floor(((opening ? opensAt : closesAt) - now) / 1000));
  return <div className="league-countdown" aria-hidden="true">
    <span className="league-countdown-label">{opening ? "Pendaftaran dibuka dalam" : "Pendaftaran ditutup dalam"}</span>
    <span className="league-countdown-units">{units.map(([label, size], index) => {
      const value = left === null ? null : Math.floor(left / size) % (index === 0 ? Infinity : units[index - 1][1] / size);
      return <span key={label} className="league-countdown-unit">
        <b>{value === null ? "--" : String(value).padStart(2, "0")}</b>
        <small>{label}</small>
      </span>;
    })}</span>
  </div>;
}
