"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { readableError } from "@/lib/draft-session";
import { megabytes, signedUrlSeconds } from "@/lib/league-submission";
import { jakartaStamp } from "@/lib/league-team";
import { maxRefusalLength, withdrawalLabels } from "@/lib/league-withdrawal";
import { LoadingPanel } from "../appreciation/shared";
import { StatementDownload } from "../league/withdrawal";
import { STAFF_RELOAD_MS, useLoadedQuery, useReloadLoaded } from "./loaded-query";

type Row = FunctionReturnType<typeof api.leagueWithdrawals.staffList>[number];
const tone = { waiting: "submitted", confirmed: "done", refused: "missing" } as const;

/**
 * Tech League withdrawals for staff (#589), on the Tech League staff page: a member asking to leave a registered team,
 * a captain withdrawing the whole team, or a captain asking to remove a member, with their reason (#672). The waiting ones first, the oldest at the top. "Unduh" opens the signed
 * statement by a short-lived address and leaves a line in the access log; "Konfirmasi" asks once more and then acts,
 * and "Tolak" needs a reason the one who asked reads. No refund is made here.
 */
export function LeagueWithdrawals() {
  const rows = useLoadedQuery(api.leagueWithdrawals.staffList, {}, { everyMs: STAFF_RELOAD_MS });
  if (rows === undefined) return <LoadingPanel label="Memuat pengunduran diri…" />;
  const waiting = rows.filter((row) => row.state === "waiting").length;
  return <section aria-labelledby="league-withdrawals-title">
    <div className="app-section-heading"><div><p className="eyebrow">TIM TERDAFTAR</p><h2 id="league-withdrawals-title">Pengunduran diri</h2></div></div>
    <p className="app-small">{waiting ? `${waiting} pengajuan menunggu keputusan.` : "Tidak ada pengajuan yang menunggu."} Surat pernyataan adalah data pribadi peserta: tautan unduhan berlaku {signedUrlSeconds / 60} menit, dan setiap unduhan serta keputusan tercatat di riwayat akses. Biaya pendaftaran tidak dikembalikan.</p>
    {rows.length > 0 && <ul className="dash-league-docs">{rows.map((row) => <Withdrawal key={row._id} row={row} />)}</ul>}
  </section>;
}

function Withdrawal({ row }: { row: Row }) {
  const decide = useMutation(api.leagueWithdrawals.decide);
  const reload = useReloadLoaded();
  const [mode, setMode] = useState<"confirm" | "refuse" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const what = row.kind === "team" ? `Tim mengundurkan diri · ${row.team.name}` : row.kind === "removal" ? `Kapten mengeluarkan anggota · ${row.target}` : `Anggota mengundurkan diri · ${row.member}`;
  const id = `league-withdrawal-${row._id}`;

  async function send(decision: "confirmed" | "refused") {
    if (decision === "refused" && !reason.trim()) { setError("Tulis alasan supaya pengaju tahu kenapa ditolak."); return; }
    setBusy(true); setError("");
    try { await decide({ withdrawalId: row._id, decision, ...(decision === "refused" ? { reason } : {}) }); setMode(null); setReason(""); reload(); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }

  return <li className="app-panel dash-league-doc" aria-labelledby={id}>
    <div className="dash-league-doc-head">
      <h3 id={id}>{what}</h3>
      <span className="app-status" data-status={tone[row.state]}>{withdrawalLabels[row.state]}</span>
    </div>
    <p className="app-small">{row.team.name} <span className="dash-league-code">{row.team.code}</span> · {row.team.trackName} · {row.team.members} anggota · {row.team.paid ? "lunas" : "belum bayar"} · diajukan {row.member}{row.kind === "removal" && " (kapten)"}, {jakartaStamp(row.askedAt)}</p>
    {row.captainReason && <p className="app-small">Alasan kapten: {row.captainReason}</p>}
    <p className="dash-league-doc-file"><span>{row.name} · {megabytes(row.size)}</span> <StatementDownload withdrawalId={row._id} label={`surat ${what}`} /></p>
    {row.state !== "waiting" && <p className="app-small">{withdrawalLabels[row.state]}{row.decidedBy && ` oleh ${row.decidedBy}`}{row.decidedAt && `, ${jakartaStamp(row.decidedAt)}`}.{row.reason && ` Alasan: ${row.reason}`}</p>}
    {row.state === "waiting" && (mode === "refuse" ? <form className="dash-league-doc-ask" onSubmit={(event) => { event.preventDefault(); void send("refused"); }} noValidate>
      <label htmlFor={`${id}-reason`}>Alasan menolak</label>
      <textarea id={`${id}-reason`} rows={3} maxLength={maxRefusalLength} value={reason} disabled={busy} onChange={(event) => { setReason(event.target.value); setError(""); }}
        aria-invalid={Boolean(error)} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`} />
      <p className="field-hint" id={`${id}-hint`}>Pengaju membaca alasan ini di Dashboard Peserta dan boleh mengajukan lagi. Maksimal {maxRefusalLength} karakter.</p>
      <div className="app-actions">
        <button type="submit" className="button button-blue" disabled={busy}>{busy ? "Mengirim…" : "Kirim penolakan"}</button>
        <button type="button" className="button button-quiet" disabled={busy} onClick={() => { setMode(null); setError(""); }}>Batal</button>
      </div>
    </form> : mode === "confirm" ? <div className="dash-league-doc-ask" role="group" aria-label={`Konfirmasi ${what}`}>
      <p>{row.kind === "team" ? `${row.team.name} ditandai mengundurkan diri dan tidak bisa lagi mengumpulkan karya. Data, pembayaran, dan karyanya tetap tersimpan.` : `${row.kind === "removal" ? row.target : row.member} dikeluarkan dari ${row.team.name}, dan dokumen pendaftarannya dihapus.${row.kind === "removal" ? " Kode undangan tim diganti." : ""}`} Keputusan ini tidak bisa dibatalkan dari sini.</p>
      <div className="app-actions">
        <button type="button" className="button button-blue" disabled={busy} onClick={() => void send("confirmed")}>{busy ? "Menyimpan…" : "Ya, konfirmasi"}</button>
        <button type="button" className="button button-quiet" disabled={busy} onClick={() => setMode(null)}>Batal</button>
      </div>
    </div> : <div className="app-actions">
      <button type="button" className="button button-blue" aria-label={`Konfirmasi ${what}`} onClick={() => setMode("confirm")}>Konfirmasi</button>
      <button type="button" className="button button-quiet" aria-label={`Tolak ${what}`} onClick={() => setMode("refuse")}>Tolak</button>
    </div>)}
    {error && <p className="field-error" id={`${id}-error`} role="alert">{error}</p>}
  </li>;
}
