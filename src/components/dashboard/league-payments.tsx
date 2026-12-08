"use client";

import { useRef, useState } from "react";
import { useConvex, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { readableError } from "@/lib/draft-session";
import { amountDue, statusLabels, type PaymentStatus } from "@/lib/league-payment";
import { confirmedText, paymentMethodText, paymentsCsv, paymentsFileName } from "@/lib/league-payment-csv";
import { paymentFilterLabels, paymentFilters, staffTabs, type PaymentFilter, type StaffTab } from "@/lib/league-staff";
import { priceLabel } from "@/lib/league-team";
import type { ListSpec } from "@/lib/list-params";
import { waveOf } from "@/lib/tech-league";
import { LoadingPanel, dateLabel } from "../appreciation/shared";
import { PixelIcon } from "../pixel-icons";
import { DialogContent, DialogFooter, Pagination, useKeptResult } from "./data-table";
import { ListEmpty, ListSearch, StateTabs, useListParams, useServerPage } from "./list-tools";
import { STAFF_RELOAD_MS, useLoadedQuery } from "./loaded-query";

/** The team "Tandai lunas" marks, from the Tim tab. */
type Team = Pick<FunctionReturnType<typeof api.leagueStaff.teams>["rows"][number], "_id" | "name" | "lock">;
const statusTone: Record<PaymentStatus, string> = { claimed: "missing", pending: "missing", paid: "done", expired: "closed", failed: "late" };
// The page's `?tab=` is in the spec so the list's own links keep the Pembayaran tab open.
const spec: ListSpec<{ tab: StaffTab; status: PaymentFilter }> = { tab: staffTabs, status: paymentFilters };
const emptyTabs: Record<Exclude<PaymentFilter, "all">, [string, string]> = {
  paid: ["Belum ada pembayaran yang lunas.", "Percobaan pindah ke sini begitu Ngonlenin atau panitia mengonfirmasinya."],
  waiting: ["Tidak ada pembayaran yang menunggu.", "Percobaan ada di sini sejak kapten menekan Bayar pendaftaran sampai lunas, kedaluwarsa, atau gagal."],
  expired: ["Tidak ada pembayaran yang kedaluwarsa.", "Kode bayar yang lewat batas waktunya tanpa dibayar pindah ke sini."],
  failed: ["Tidak ada pembayaran yang gagal.", "Percobaan yang gagal dibuat atau dibatalkan Ngonlenin pindah ke sini, dengan catatannya."],
};

/** Saves `text` as a CSV file from the browser. */
export function downloadCsv(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = name;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Staff (#461): the season's payment attempts, newest first, and the paid payments Ngonlenin reported that match no
 * attempt or not its total, or that paid a team twice (an expired QR paid after "Tandai lunas", say), to refund by
 * hand. Amounts are registration fees, what reaches the chapter, with the payment service fee the team paid on top
 * (#611). By status with counts and found by team, code, reference or Ngonlenin ID, a page at a time from the server
 * (#787), all in the URL. Downloading the CSV reads every attempt when pressed and is logged for owners.
 */
export function LeaguePayments() {
  const list = useListParams(spec, { keep: ["tab"] });
  const { search, filters: { status }, page, pageSize } = list.state;
  const result = useLoadedQuery(api.leaguePayments.staffPayments, { search, status, page, pageSize }, { everyMs: STAFF_RELOAD_MS });
  const { data, reloading } = useKeptResult(result);
  useServerPage(list, data && !reloading ? data.page : undefined);
  const top = useRef<HTMLDivElement>(null);
  const convex = useConvex();
  const exportPayments = useMutation(api.leaguePayments.exportPayments);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!data) return <LoadingPanel label="Memuat pembayaran…" />;
  const { summary, unmatched, twice } = data;
  async function download() {
    setBusy(true); setError("");
    try {
      await exportPayments({});
      downloadCsv(paymentsCsv(await convex.query(api.leaguePayments.exportAttempts, {})), paymentsFileName(Date.now()));
    } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  const tabs = paymentFilters.map((value) => ({ value, label: paymentFilterLabels[value], count: data.counts[value] }));
  return <section aria-labelledby="league-payments-title">
    <div className="app-section-heading"><div><p className="eyebrow">LEWAT NGONLENIN</p><h2 id="league-payments-title">Pembayaran</h2></div>
      <div className="dash-submissions-summary"><span className="app-small">{summary.paid} lunas · {priceLabel(summary.price)} · {summary.attempts} percobaan</span>
        <button type="button" className="button button-quiet" disabled={busy || !summary.attempts} onClick={() => void download()}><PixelIcon name="download" size={18} />{busy ? "Menyiapkan CSV…" : "Unduh CSV pembayaran"}</button></div>
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
    {unmatched.length + twice.length > 0 && <div className="app-notice dash-league-check">
      <h3>Perlu dicek ({unmatched.length + twice.length})</h3>
      {unmatched.length > 0 && <p>Ngonlenin melaporkan pembayaran lunas ini, tetapi tidak cocok dengan percobaan mana pun atau jumlahnya berbeda. Cek di dasbor Ngonlenin, lalu tandai tim yang membayar dengan “Tandai lunas” beserta alasannya.</p>}
      {twice.length > 0 && <p>Tim ini membayar lebih dari sekali, misalnya kode yang kedaluwarsa tetap dibayar setelah ditandai lunas. Kembalikan kelebihannya secara manual.</p>}
      <ul className="dash-league-preview">{twice.map((team) => <li key={team._id}>{team.name} <span className="dash-league-code">{team.code}</span> · dibayar dua kali, perlu refund manual</li>)}{unmatched.map((event) => <li key={event._id}>
        <span className="dash-league-code">{event.paymentTransactionId}</span> · {event.amount === null ? "jumlah tidak terbaca" : priceLabel(event.amount)} · diterima {dateLabel(event.receivedAt)}
        {event.outcome === "mismatch" ? ` · ${event.team?.name ?? "tim yang sudah dihapus"}, seharusnya ${priceLabel(event.expected)}` : " · tanpa percobaan"}
      </li>)}</ul>
    </div>}
    {!summary.attempts ? <div className="app-empty"><h2>Belum ada pembayaran.</h2><p>Percobaan bayar muncul di sini begitu kapten menekan Bayar pendaftaran di Dashboard Peserta.</p></div> : <>
      <div className="dash-toolbar dash-review-toolbar" role="search" aria-label="Cari pembayaran">
        <ListSearch id="payment-search" label="Cari tim, kode, referensi, atau ID Ngonlenin" value={list.input} onChange={list.setInput} />
      </div>
      <StateTabs label="Status pembayaran" tabs={tabs} value={status} onChange={(value) => list.filter("status", value)} />
      {!data.total ? (search || status === "all"
        ? <ListEmpty title="Tidak ada pembayaran yang cocok." onReset={list.reset}>Tidak ada tim, kode, referensi, atau ID Ngonlenin yang cocok dengan “{search}”{status !== "all" && ` di tab “${paymentFilterLabels[status]}”`}.</ListEmpty>
        : <ListEmpty title={emptyTabs[status][0]}>{emptyTabs[status][1]}</ListEmpty>)
        : <>
          <div ref={top} className="dash-table-wrap" role="region" aria-labelledby="league-payments-caption" tabIndex={0}>
            <table className="dash-table dash-table-cards" aria-busy={reloading}>
              <caption id="league-payments-caption" className="sr-only">Pembayaran Tech League, terbaru dulu</caption>
              <thead><tr><th scope="col">Tim</th><th scope="col">Jumlah</th><th scope="col">Cara bayar</th><th scope="col">Status</th><th scope="col">Waktu</th><th scope="col">ID Ngonlenin</th></tr></thead>
              <tbody>{data.rows.map((row) => <tr key={row._id}>
                <th scope="row"><span className="dash-table-stack">{row.team?.name ?? "Tim yang sudah dihapus"}{row.team && <small className="dash-league-code">{row.team.code}</small>}</span></th>
                <td data-label="Jumlah"><span className="dash-table-stack">{priceLabel(row.price)}<small>{row.fee ? `+ biaya layanan ${priceLabel(row.fee)} · ` : ""}{waveOf(row.wave).label}</small></span></td>
                <td data-label="Cara bayar"><span className="dash-table-stack">{paymentMethodText(row)}<small className="dash-league-code dash-league-id">{row.reference}</small></span></td>
                <td data-label="Status"><div><span className="app-status dash-status" data-status={statusTone[row.status]}>{statusLabels[row.status]}</span>
                  {(row.confirmedVia || row.error) && <small className="dash-league-lock">{row.confirmedVia ? `Dikonfirmasi: ${confirmedText(row)}${row.reason ? `. ${row.reason}` : ""}` : row.error}</small>}
                  {row.paidTwice && <strong className="dash-league-lock dash-league-twice">Dibayar dua kali, perlu refund manual</strong>}</div></td>
                <td data-label="Waktu"><span className="dash-table-stack">{dateLabel(row.createdAt)}<small>{row.paidAt ? `lunas ${dateLabel(row.paidAt)}` : row.expiresAt ? `berlaku sampai ${dateLabel(row.expiresAt)}` : ""}</small></span></td>
                <td data-label="ID Ngonlenin">{row.paymentTransactionId ? <span className="dash-league-code dash-league-id">{row.paymentTransactionId}</span> : <span className="app-small">—</span>}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <Pagination label="Halaman pembayaran" noun="percobaan" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
            onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
        </>}
    </>}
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
