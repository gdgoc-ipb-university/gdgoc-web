"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { readableError } from "@/lib/draft-session";
import { documentKind, maxReasonLength, reviewLabels, type DocumentReview } from "@/lib/league-document";
import { megabytes, signedUrlSeconds } from "@/lib/league-submission";
import { jakartaStamp } from "@/lib/league-team";
import { LoadingPanel } from "../appreciation/shared";
import { DocumentDownload, reviewTone } from "../league/documents";
import { LoadedQueryScope, STAFF_RELOAD_MS, useLoadedQuery, useReloadLoaded } from "./loaded-query";
import { useDashboardViewer } from "./viewer";

type Row = FunctionReturnType<typeof api.leagueDocuments.queue>[number];
const filters: DocumentReview[] = ["waiting", "again", "accepted"];

/**
 * The review of Tech League registration documents (#520), for reviewers: owners, admins and members an owner granted
 * it. The longest-waiting document first; "Unduh" asks for a short-lived address and leaves a line in the access log,
 * "Terima" accepts, and "Minta ulang" needs a reason the team reads in Dokumen. A page of its own, since granted
 * reviewers are not staff and cannot open the Tech League staff page.
 */
export function LeagueDocumentsQueue() {
  return <LoadedQueryScope><Queue /></LoadedQueryScope>;
}

// The queue reads every document of the season, so it loads once, every minute while in view, and after each decision
// made here, instead of re-running on every upload and review (#471).
function Queue() {
  const viewer = useDashboardViewer();
  const rows = useLoadedQuery(api.leagueDocuments.queue, viewer.leagueDocumentReviewer ? {} : "skip", { everyMs: STAFF_RELOAD_MS });
  const [filter, setFilter] = useState<DocumentReview>("waiting");
  if (!viewer.leagueDocumentReviewer) return <div className="app-panel"><h2>Khusus pemeriksa dokumen Tech League.</h2><p>Halaman ini dibuka untuk admin dan anggota yang ditunjuk pemilik sebagai pemeriksa dokumen.</p></div>;
  if (rows === undefined) return <LoadingPanel label="Memuat dokumen…" />;
  const count = (review: DocumentReview) => rows.filter((row) => row.review === review).length;
  const shown = rows.filter((row) => row.review === filter);
  return <section aria-labelledby="league-documents-title">
    <div className="app-section-heading"><div><p className="eyebrow">TECH LEAGUE</p><h1 id="league-documents-title">Dokumen pendaftaran</h1></div></div>
    <p className="app-small">Dokumen ini data pribadi peserta. Buka seperlunya: tautan unduhan berlaku {signedUrlSeconds / 60} menit, dan setiap unduhan serta keputusan tercatat di riwayat akses. Yang paling lama menunggu ada di atas.</p>
    <div className="dash-league-doc-filter" role="group" aria-label="Saring menurut status">
      {filters.map((review) => <button key={review} type="button" className="button button-quiet" aria-pressed={filter === review} onClick={() => setFilter(review)}>{reviewLabels[review]} ({count(review)})</button>)}
    </div>
    {!shown.length ? <div className="app-empty"><h2>{filter === "waiting" ? "Tidak ada dokumen yang menunggu." : "Tidak ada dokumen di status ini."}</h2><p>Dokumen muncul di sini begitu kapten tim mengunggahnya di Dashboard Peserta.</p></div>
      : <ul className="dash-league-docs">{shown.map((row) => <Document key={row._id} row={row} />)}</ul>}
  </section>;
}

function Document({ row }: { row: Row }) {
  const decide = useMutation(api.leagueDocuments.decide);
  const reload = useReloadLoaded();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const what = `${documentKind(row.kind)?.label ?? row.kind} · ${row.member}`;
  const id = `league-document-${row._id}`;

  async function send(decision: "accepted" | "again") {
    if (decision === "again" && !reason.trim()) { setError("Tulis alasan supaya tim tahu apa yang perlu diperbaiki."); return; }
    setBusy(true); setError("");
    try { await decide({ documentId: row._id, decision, ...(decision === "again" ? { reason } : {}) }); setAsking(false); setReason(""); reload(); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }

  return <li className="app-panel dash-league-doc" aria-labelledby={id}>
    <div className="dash-league-doc-head">
      <h2 id={id}>{what}</h2>
      <span className="app-status" data-status={reviewTone[row.review]}>{reviewLabels[row.review]}</span>
    </div>
    <p className="app-small">{row.team.name} <span className="dash-league-code">{row.team.code}</span> · {row.team.trackName} · {row.team.paid ? "lunas" : "belum bayar"} · diunggah {jakartaStamp(row.uploadedAt)}</p>
    <p className="dash-league-doc-file"><span>{row.name} · {megabytes(row.size)}</span> <DocumentDownload documentId={row._id} label={what} /></p>
    {row.review !== "waiting" && <p className="app-small">{row.review === "accepted" ? "Diterima" : "Diminta ulang"}{row.reviewedBy && ` oleh ${row.reviewedBy}`}{row.reviewedAt && `, ${jakartaStamp(row.reviewedAt)}`}.{row.reason && ` Alasan: ${row.reason}`}</p>}
    {asking ? <form className="dash-league-doc-ask" onSubmit={(event) => { event.preventDefault(); void send("again"); }} noValidate>
      <label htmlFor={`${id}-reason`}>Alasan minta ulang</label>
      <textarea id={`${id}-reason`} rows={3} maxLength={maxReasonLength} value={reason} disabled={busy} onChange={(event) => { setReason(event.target.value); setError(""); }}
        aria-invalid={Boolean(error)} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`} />
      <p className="field-hint" id={`${id}-hint`}>Tim membaca alasan ini di menu Dokumen. Tulis apa yang perlu diperbaiki, maksimal {maxReasonLength} karakter.</p>
      <div className="app-actions">
        <button type="submit" className="button button-blue" disabled={busy}>{busy ? "Mengirim…" : "Kirim permintaan"}</button>
        <button type="button" className="button button-quiet" disabled={busy} onClick={() => { setAsking(false); setError(""); }}>Batal</button>
      </div>
    </form> : <div className="app-actions">
      {row.review !== "accepted" && <button type="button" className="button button-blue" disabled={busy} aria-label={`Terima ${what}`} onClick={() => void send("accepted")}>{busy ? "Menyimpan…" : "Terima"}</button>}
      {row.review !== "again" && <button type="button" className="button button-quiet" disabled={busy} aria-label={`Minta ulang ${what}`} onClick={() => setAsking(true)}>Minta ulang</button>}
    </div>}
    {error && <p className="field-error" id={`${id}-error`} role="alert">{error}</p>}
  </li>;
}
