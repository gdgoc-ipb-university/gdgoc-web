"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { PixelIcon } from "@/components/pixel-icons";
import { pausedAt, pausedLabel } from "@/lib/league-maintenance";
import { countdownLabel, wibLabel } from "@/lib/league-time";
import { useMinute } from "./clock";

/**
 * The maintenance popup on Daftar and Dashboard Peserta: while the deployment's switch (`league.maintenance`) pauses
 * team registration or payment, a modal says what is paused and when it comes back, with a countdown. "Mengerti"
 * closes it for the rest of the browser session; a new pause (other parts or another end) shows it again. It closes
 * by itself when the end passes on this browser's clock. The server refuses the paused actions anyway.
 */
export function LeagueMaintenance() {
  const maintenance = useQuery(api.league.maintenance, {});
  const now = useMinute(null);
  const parts = now === null || !maintenance ? [] : pausedAt(maintenance, now);
  const key = maintenance ? `league-maintenance:${maintenance.parts.join(",")}:${maintenance.until ?? "open"}` : null;
  const [dismissed, setDismissed] = useState<string | null>(null);
  const open = parts.length > 0 && key !== null && dismissed !== key && !seen(key);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  function close() {
    if (!key) return;
    try { window.sessionStorage.setItem(key, "1"); } catch { /* private mode: closes for this page only */ }
    setDismissed(key);
  }

  if (!maintenance || !parts.length) return null;
  const until = maintenance.until;
  const countdown = until !== null && now !== null ? countdownLabel(until, now) : null;
  const what = pausedLabel(parts);
  return <dialog ref={dialog} className="league-maintenance" aria-labelledby="league-maintenance-title" aria-describedby="league-maintenance-body"
    onCancel={(event) => { event.preventDefault(); close(); }}>
    <div className="league-maintenance-sign" aria-hidden="true"><PixelIcon name="clock" size={28} /></div>
    <h2 id="league-maintenance-title">Sedang pemeliharaan</h2>
    <p id="league-maintenance-body">{what.charAt(0).toUpperCase() + what.slice(1)} Tech League dijeda sebentar selama kami merapikan sistem. Bagian lain tetap bisa dibuka seperti biasa.</p>
    {until !== null ? <div className="league-maintenance-until">
      <span>Dibuka lagi</span>
      <strong>{wibLabel(until)}</strong>
      {countdown && <small>{countdown}</small>}
    </div> : <p className="league-maintenance-until"><span>Dibuka lagi</span><strong>Segera, pantau halaman ini</strong></p>}
    <button type="button" className="button button-blue" onClick={close} autoFocus>Mengerti</button>
  </dialog>;
}

function seen(key: string) {
  try { return window.sessionStorage.getItem(key) === "1"; } catch { return false; }
}
