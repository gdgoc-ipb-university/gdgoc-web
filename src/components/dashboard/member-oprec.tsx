"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { readableError } from "@/lib/draft-session";
import { closedMessage, normalizeOprecMessage, oprecMessageMax, oprecMessageProblem } from "@/lib/member-oprec";
import { dateLabel } from "../appreciation/shared";
import { ConfirmDialog } from "./data-table";

type Panel = FunctionReturnType<typeof api.memberOprec.panel>;
type Save = (args: { open: boolean; message: string }) => Promise<unknown>;

/**
 * The member oprec on Anggota (#464): owners get the switch, admins a line saying where it stands. Owners alone change
 * it; the server checks too (memberOprec.set).
 */
export function MemberOprec({ owner }: { owner: boolean }) {
  return owner ? <OwnerSwitch /> : <StaffLine />;
}

function StaffLine() {
  const status = useQuery(api.memberOprec.status);
  if (!status) return null;
  return <p className="dash-oprec-line"><OprecState open={status.open} /> Oprec member {status.open ? "sedang dibuka" : "sedang ditutup"}. Hanya pemilik yang bisa membuka atau menutupnya.</p>;
}

function OwnerSwitch() {
  const panel = useQuery(api.memberOprec.panel);
  const set = useMutation(api.memberOprec.set);
  if (!panel) return <section className="app-panel dash-oprec-panel" aria-busy="true"><p className="app-small" role="status">Memuat oprec member…</p></section>;
  return <OprecSwitch panel={panel} save={set} />;
}

function OprecState({ open }: { open: boolean }) {
  return <span className="dash-oprec-state" data-open={open}>{open ? "Dibuka" : "Ditutup"}</span>;
}

/** The switch itself, given the setting and the save, so tests and previews need no backend. */
export function OprecSwitch({ panel, save }: { panel: Panel; save: Save }) {
  const [message, setMessage] = useState(panel.message ?? "");
  // Another owner's change, or this one's once saved, replaces the field's text.
  const [shown, setShown] = useState(panel.message);
  if (shown !== panel.message) { setShown(panel.message); setMessage(panel.message ?? ""); }
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const clean = normalizeOprecMessage(message);
  const problem = oprecMessageProblem(clean);
  const changed = clean !== (panel.message ?? "");
  const next = !panel.open;

  async function run(open: boolean) {
    setBusy(true); setError(""); setNotice("");
    try {
      await save({ open, message: clean });
      setConfirming(false);
      setNotice(open === panel.open ? "Pesan tersimpan." : open ? "Oprec member dibuka." : "Oprec member ditutup.");
    } catch (cause) { setError(readableError(cause)); }
    finally { setBusy(false); }
  }
  function saveMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!problem && changed) void run(panel.open);
  }

  return <section className="app-panel dash-oprec-panel" aria-labelledby="oprec-title">
    <div className="dash-oprec-head"><h2 id="oprec-title">Oprec member</h2><OprecState open={panel.open} /></div>
    <p>{panel.open
      ? "Akun baru bisa menyelesaikan perkenalan dan menjadi member."
      : "Akun baru tidak bisa menyelesaikan perkenalan, kecuali lewat Tech League selama pendaftaran timnya. Member yang sudah ada tidak terpengaruh."}</p>
    <p className="app-small">{panel.updatedAt ? <>Terakhir diubah oleh {panel.updatedBy}, {dateLabel(panel.updatedAt)}.</> : "Belum pernah diubah. Tanpa pengaturan, oprec tertutup."}</p>
    <form className="dash-oprec-form" onSubmit={saveMessage} noValidate>
      <label htmlFor="oprec-message">Pesan di halaman publik <span className="app-small">(opsional)</span></label>
      <textarea id="oprec-message" rows={2} value={message} disabled={busy} maxLength={oprecMessageMax + 40} aria-invalid={Boolean(problem)}
        aria-describedby="oprec-message-hint" placeholder="Batch berikutnya dibuka sekitar Februari." onChange={(event) => { setMessage(event.target.value); setError(""); setNotice(""); }} />
      <small id="oprec-message-hint" className="app-small" data-invalid={Boolean(problem) || undefined}>
        {problem ?? `Tampil di onboarding, /bergabung, /twibbon, dan landing. ${clean.length}/${oprecMessageMax} karakter.`}
      </small>
      <div className="dash-photo-buttons">
        <button type="button" className="button button-blue" disabled={busy || Boolean(problem)} onClick={() => { setError(""); setNotice(""); setConfirming(true); }}>{next ? "Buka oprec" : "Tutup oprec"}</button>
        <button type="submit" className="button button-quiet" disabled={busy || !changed || Boolean(problem)}>{busy && !confirming ? "Menyimpan…" : "Simpan pesan"}</button>
      </div>
      {error && !confirming && <p className="field-error" role="alert">{error}</p>}
      {notice && <p className="app-small dash-oprec-notice" role="status">{notice}</p>}
    </form>
    <ConfirmDialog open={confirming} title={next ? "Buka oprec member?" : "Tutup oprec member?"} confirmLabel={next ? "Ya, buka oprec" : "Ya, tutup oprec"} danger={!next}
      busy={busy} error={confirming ? error : ""} onClose={() => { setConfirming(false); setError(""); }} onConfirm={() => void run(next)}
      message={next
        ? "Siapa pun yang masuk dengan Google bisa menyelesaikan perkenalan dan menjadi member, sampai oprec ditutup lagi."
        : `Akun baru tidak bisa lagi menyelesaikan perkenalan, kecuali lewat Tech League selama pendaftaran timnya. Halaman publik akan menulis: “${closedMessage(clean)}”`} />
  </section>;
}
