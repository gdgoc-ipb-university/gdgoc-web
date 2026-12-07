"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { readableError } from "@/lib/draft-session";
import { amountDue, statusLabels, type PaymentStatus } from "@/lib/league-payment";
import { confirmedText, paymentMethodText, paymentsCsv, paymentsFileName } from "@/lib/league-payment-csv";
import { jakartaStamp, priceLabel } from "@/lib/league-team";
import { waveOf } from "@/lib/tech-league";
import { LoadingPanel } from "../appreciation/shared";
import { PixelIcon } from "../pixel-icons";
import { DialogContent, DialogFooter } from "./data-table";
import { STAFF_RELOAD_MS, useLoadedQuery } from "./loaded-query";

/** The team "Tandai lunas" marks, from the Tim tab. */
type Team = Pick<FunctionReturnType<typeof api.leagueStaff.teams>["rows"][number], "_id" | "name" | "lock">;
const statusTone: Record<PaymentStatus, string> = { claimed: "missing", pending: "missing", paid: "done", expired: "closed", failed: "late" };

/** Saves `text` as a CSV file from the browser. */
export function downloadCsv(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = name;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Staff (#461): every payment attempt of the season, newest first, and the paid payments Ngonlenin reported that match
 * no attempt or not its total, or that paid a team twice (an expired QR paid after "Tandai lunas", say), to refund by
 * hand. Amounts are registration fees, what reaches the chapter, with the payment service fee the team paid on top
 * (#611). Downloading the CSV is logged for owners.
 */
export function LeaguePayments() {
  const data = useLoadedQuery(api.leaguePayments.staffPayments, {}, { everyMs: STAFF_RELOAD_MS });
  const exportPayments = useMutation(api.leaguePayments.exportPayments);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (data === undefined) return <LoadingPanel label="Memuat pembayaran…" />;
  const { attempts, unmatched } = data;
  const paid = attempts.filter((row) => row.status === "paid");
  const paidTwice = (team: { _id: string } | null) => team !== null && paid.filter((row) => row.team?._id === team._id).length > 1;
  const twice = [...new Map(paid.filter((row) => paidTwice(row.team)).map((row) => [row.team!._id, row.team!])).values()];
  async function download() {
    setBusy(true); setError("");
    try { await exportPayments({}); downloadCsv(paymentsCsv(attempts), paymentsFileName(Date.now())); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  return <section aria-labelledby="league-payments-title">
    <div className="app-section-heading"><div><p className="eyebrow">LEWAT NGONLENIN</p><h2 id="league-payments-title">Pembayaran</h2></div>
      <div className="dash-submissions-summary"><span className="app-small">{paid.length} lunas · {priceLabel(paid.reduce((sum, row) => sum + row.price, 0))} · {attempts.length} percobaan</span>
        <button type="button" className="button button-quiet" disabled={busy || !attempts.length} onClick={() => void download()}><PixelIcon name="download" size={18} />Unduh CSV pembayaran</button></div>
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
    {unmatched.length + twice.length > 0 && <div className="app-notice dash-league-check">
      <h3>Perlu dicek ({unmatched.length + twice.length})</h3>
      {unmatched.length > 0 && <p>Ngonlenin melaporkan pembayaran lunas ini, tetapi tidak cocok dengan percobaan mana pun atau jumlahnya berbeda. Cek di dasbor Ngonlenin, lalu tandai tim yang membayar dengan “Tandai lunas” beserta alasannya.</p>}
      {twice.length > 0 && <p>Tim ini membayar lebih dari sekali, misalnya kode yang kedaluwarsa tetap dibayar setelah ditandai lunas. Kembalikan kelebihannya secara manual.</p>}
      <ul className="dash-league-preview">{twice.map((team) => <li key={team._id}>{team.name} <span className="dash-league-code">{team.code}</span> · dibayar dua kali, perlu refund manual</li>)}{unmatched.map((event) => <li key={event._id}>
        <span className="dash-league-code">{event.paymentTransactionId}</span> · {event.amount === null ? "jumlah tidak terbaca" : priceLabel(event.amount)} · diterima {jakartaStamp(event.receivedAt)}
        {event.outcome === "mismatch" ? ` · ${event.team?.name ?? "tim yang sudah dihapus"}, seharusnya ${priceLabel(event.expected)}` : " · tanpa percobaan"}
      </li>)}</ul>
    </div>}
    {!attempts.length ? <div className="app-empty"><h2>Belum ada pembayaran.</h2><p>Percobaan bayar muncul di sini begitu kapten menekan Bayar pendaftaran di Dashboard Peserta.</p></div>
      : <div className="dash-table-wrap" role="region" aria-labelledby="league-payments-caption" tabIndex={0}>
        <table className="dash-table dash-table-cards">
          <caption id="league-payments-caption" className="sr-only">Pembayaran Tech League, terbaru dulu</caption>
          <thead><tr><th scope="col">Tim</th><th scope="col">Jumlah</th><th scope="col">Cara bayar</th><th scope="col">Status</th><th scope="col">Waktu</th><th scope="col">ID Ngonlenin</th></tr></thead>
          <tbody>{attempts.map((row) => <tr key={row._id}>
            <th scope="row"><span className="dash-table-stack">{row.team?.name ?? "Tim yang sudah dihapus"}{row.team && <small className="dash-league-code">{row.team.code}</small>}</span></th>
            <td data-label="Jumlah"><span className="dash-table-stack">{priceLabel(row.price)}<small>{row.fee ? `+ biaya layanan ${priceLabel(row.fee)} · ` : ""}{waveOf(row.wave).label}</small></span></td>
            <td data-label="Cara bayar"><span className="dash-table-stack">{paymentMethodText(row)}<small className="dash-league-code dash-league-id">{row.reference}</small></span></td>
            <td data-label="Status"><div><span className="app-status dash-status" data-status={statusTone[row.status]}>{statusLabels[row.status]}</span>
              {(row.confirmedVia || row.error) && <small className="dash-league-lock">{row.confirmedVia ? `Dikonfirmasi: ${confirmedText(row)}${row.reason ? `. ${row.reason}` : ""}` : row.error}</small>}
              {row.status === "paid" && paidTwice(row.team) && <strong className="dash-league-lock dash-league-twice">Dibayar dua kali, perlu refund manual</strong>}</div></td>
            <td data-label="Waktu"><span className="dash-table-stack">{jakartaStamp(row.createdAt)}<small>{row.paidAt ? `lunas ${jakartaStamp(row.paidAt)}` : row.expiresAt ? `berlaku sampai ${jakartaStamp(row.expiresAt)}` : ""}</small></span></td>
            <td data-label="ID Ngonlenin">{row.paymentTransactionId ? <span className="dash-league-code dash-league-id">{row.paymentTransactionId}</span> : <span className="app-small">—</span>}</td>
          </tr>)}</tbody>
        </table>
      </div>}
  </section>;
}

/** "Tandai lunas" (#461): a backup bank transfer, with the amount received (the team's price unless changed) and a required reason. */
export function MarkPaid({ team, onDone }: { team: Team; onDone: () => void }) {
  const markPaid = useMutation(api.leaguePayments.markPaid);
  const due = team.lock ? amountDue(team.lock) : null;
  const [amount, setAmount] = useState(due === null ? "" : String(due));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    const value = Number(amount.replace(/\D/g, ""));
    if (!value) { setError("Isi jumlah yang diterima dalam rupiah."); return; }
    if (!reason.trim()) { setError("Tulis alasannya, misalnya bukti transfer yang diterima."); return; }
    setBusy(true); setError("");
    try { await markPaid({ teamId: team._id, amount: value, reason }); onDone(); } catch (cause) { setError(readableError(cause)); setBusy(false); }
  }
  return <>
    <DialogContent>
      <p className="dash-dialog-body">Untuk pembayaran cadangan lewat transfer bank. {team.name} langsung terdaftar, kaptennya tidak bisa membayar lagi lewat Ngonlenin, dan alasannya tercatat di riwayat akses.</p>
      <div className="app-field"><label htmlFor="league-paid-amount">Jumlah diterima (Rp)</label>
        <input id="league-paid-amount" inputMode="numeric" autoComplete="off" value={amount} disabled={busy} onChange={(event) => setAmount(event.target.value)} /></div>
      <div className="app-field"><label htmlFor="league-paid-reason">Alasan</label>
        <textarea id="league-paid-reason" data-lenis-prevent rows={3} maxLength={500} required value={reason} disabled={busy} onChange={(event) => setReason(event.target.value)} placeholder="Misalnya: transfer BCA 10 Des dari kapten, bukti di grup panitia." /></div>
      {error && <p className="field-error" role="alert">{error}</p>}
    </DialogContent>
    <DialogFooter>
      <button className="dash-dialog-button" type="button" disabled={busy} onClick={onDone}>Batal</button>
      <button className="dash-dialog-button" data-primary type="button" disabled={busy} onClick={() => void submit()}>{busy ? "Menyimpan…" : "Tandai lunas"}</button>
    </DialogFooter>
  </>;
}
