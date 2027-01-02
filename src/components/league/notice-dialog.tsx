"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { PixelIcon, type PixelIconName } from "@/components/pixel-icons";
import { countdownLabel, wibLabel } from "gdgoc-api/packages/shared/src/lib/league-time";

/**
 * The league's popup (#757, #825): a modal sign that says what waits and when it opens again (`until`, null while
 * unknown), with a countdown. It shows while `storageKey` is set; "Mengerti" or Escape closes it for the rest of the
 * browser session, and another key shows it again. The caller sets the key from this browser's clock, so the popup
 * closes by itself when its moment passes.
 */
export function LeagueNoticeDialog({ storageKey, icon, title, body, label, until, now, children }: {
  storageKey: string | null; icon: PixelIconName; title: string; body: ReactNode; label: string; until: number | null; now: number | null; children?: ReactNode;
}) {
  const [dismissed, setDismissed] = useState<string | null>(null);
  const open = storageKey !== null && dismissed !== storageKey && !seen(storageKey);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  function close() {
    if (!storageKey) return;
    try { window.sessionStorage.setItem(storageKey, "1"); } catch { /* private mode: closes for this page only */ }
    setDismissed(storageKey);
  }

  if (storageKey === null) return null;
  const countdown = until !== null && now !== null ? countdownLabel(until, now) : null;
  return <dialog ref={dialog} className="league-maintenance" aria-labelledby={`${id}-title`} aria-describedby={`${id}-body`}
    onCancel={(event) => { event.preventDefault(); close(); }}>
    <div className="league-maintenance-sign" aria-hidden="true"><PixelIcon name={icon} size={28} /></div>
    <h2 id={`${id}-title`}>{title}</h2>
    <p id={`${id}-body`}>{body}</p>
    {until !== null ? <div className="league-maintenance-until">
      <span>{label}</span>
      <strong>{wibLabel(until)}</strong>
      {countdown && <small>{countdown}</small>}
    </div> : <p className="league-maintenance-until"><span>{label}</span><strong>Segera, pantau halaman ini</strong></p>}
    {children}
    <button type="button" className="button button-blue" onClick={close} autoFocus>Mengerti</button>
  </dialog>;
}

function seen(key: string) {
  try { return window.sessionStorage.getItem(key) === "1"; } catch { return false; }
}
