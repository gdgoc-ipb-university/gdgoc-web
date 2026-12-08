"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { readableError } from "@/lib/draft-session";
import { staffTabs, withdrawalFilterLabels, withdrawalFilters, type StaffTab, type WithdrawalFilter } from "@/lib/league-staff";
import { megabytes, signedUrlSeconds } from "@/lib/league-submission";
import { maxRefusalLength, withdrawalLabels } from "@/lib/league-withdrawal";
import { matchesSearch, pageOf, type ListSpec } from "@/lib/list-params";
import { LoadingPanel, dateLabel } from "../appreciation/shared";
import { StatementDownload } from "../league/withdrawal";
import { Pagination } from "./data-table";
import { ListEmpty, ListSearch, StateTabs, useListParams, useServerPage } from "./list-tools";
import { STAFF_RELOAD_MS, useLoadedQuery, useReloadLoaded } from "./loaded-query";

type Row = FunctionReturnType<typeof api.leagueWithdrawals.staffList>[number];
const tone = { waiting: "submitted", confirmed: "done", refused: "missing" } as const;
// The page's `?tab=` is in the spec so the list's own links keep the Pengunduran diri tab open.
const spec: ListSpec<{ tab: StaffTab; state: WithdrawalFilter }> = { tab: staffTabs, state: withdrawalFilters };
const emptyTabs: Record<Exclude<WithdrawalFilter, "all">, [string, string]> = {
  waiting: ["Tidak ada pengajuan yang menunggu.", "Pengajuan baru muncul di sini sampai dikonfirmasi atau ditolak."],
  confirmed: ["Belum ada pengajuan yang dikonfirmasi.", "Pengajuan pindah ke sini setelah dikonfirmasi."],
  refused: ["Belum ada pengajuan yang ditolak.", "Pengajuan pindah ke sini setelah ditolak, beserta alasannya."],
};

/**
 * Tech League withdrawals for staff (#589), on the Tech League staff page: a member asking to leave a registered team,
 * a captain withdrawing the whole team, or a captain asking to remove a member, with their reason (#672). The waiting ones first, the oldest at the top. "Unduh" opens the signed
 * statement by a short-lived address and leaves a line in the access log; "Konfirmasi" asks once more and then acts,
 * and "Tolak" needs a reason the one who asked reads. No refund is made here. The list loads at once, by state with
 * counts and found by team, code or name, a page at a time (#685), all in the URL; a decision that moves a request out
 * of the open tab is confirmed above the list, and focus returns to the heading.
 */
export function LeagueWithdrawals() {
  const rows = useLoadedQuery(api.leagueWithdrawals.staffList, {}, { everyMs: STAFF_RELOAD_MS });
  const list = useListParams(spec, { keep: ["tab"] });
  const { search, filters: { state }, page, pageSize } = list.state;
  const found = rows?.filter((row) => matchesSearch(search, row.team.name, row.team.code, row.member, row.target));
  const shown = found && pageOf(found.filter((row) => state === "all" || row.state === state), page, pageSize);
  useServerPage(list, shown?.page);
  const top = useRef<HTMLUListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const where = `${search}|${state}|${page}|${pageSize}`;
  const [moved, setMoved] = useState<{ id: string; message: string; where: string } | null>(null);
  const left = moved && moved.where === where && shown && !shown.rows.some((row) => row._id === moved.id) ? moved.message : "";
  useEffect(() => {
    if (left && (!document.activeElement || document.activeElement === document.body)) heading.current?.focus();
  }, [left]);
  if (rows === undefined || !found || !shown) return <LoadingPanel label="Memuat pengunduran diri…" />;
  const waiting = rows.filter((row) => row.state === "waiting").length;
  const tabs = withdrawalFilters.map((value) => ({ value, label: withdrawalFilterLabels[value], count: value === "all" ? found.length : found.filter((row) => row.state === value).length }));
  return <section aria-labelledby="league-withdrawals-title">
    <div className="app-section-heading"><div><p className="eyebrow">TIM TERDAFTAR</p><h2 id="league-withdrawals-title" ref={heading} tabIndex={-1}>Pengunduran diri</h2></div></div>
    <p className="app-small">{waiting ? `${waiting} pengajuan menunggu keputusan.` : "Tidak ada pengajuan yang menunggu."} Surat pernyataan adalah data pribadi peserta: tautan unduhan berlaku {signedUrlSeconds / 60} menit, dan setiap unduhan serta keputusan tercatat di riwayat akses. Biaya pendaftaran tidak dikembalikan.</p>
    {!rows.length ? <ListEmpty title="Belum ada pengajuan.">Pengajuan anggota, kapten, dan tim terdaftar muncul di sini begitu dikirim dari Dashboard Peserta.</ListEmpty> : <>
      <div className="dash-toolbar dash-review-toolbar" role="search" aria-label="Cari pengunduran diri">
        <ListSearch id="withdrawal-search" label="Cari tim, kode, atau nama anggota" value={list.input} onChange={list.setInput} />
      </div>
      <StateTabs label="Keadaan pengajuan" tabs={tabs} value={state} onChange={(value) => list.filter("state", value)} />
      <p className="app-small dash-list-moved" role="status">{left}</p>
      {!shown.total ? (search || state === "all"
        ? <ListEmpty title="Tidak ada pengajuan yang cocok." onReset={list.reset}>Tidak ada tim, kode, atau nama anggota yang cocok dengan “{search}”{state !== "all" && ` di tab “${withdrawalFilterLabels[state]}”`}.</ListEmpty>
        : <ListEmpty title={emptyTabs[state][0]}>{emptyTabs[state][1]}</ListEmpty>)
        : <>
          <ul ref={top} className="dash-league-docs">{shown.rows.map((row) => <Withdrawal key={row._id} row={row}
            onDecided={state === "all" ? undefined : (message) => setMoved({ id: row._id, message, where })} />)}</ul>
          <Pagination label="Halaman pengunduran diri" noun="pengajuan" page={shown.page} pageCount={shown.pageCount} pageSize={shown.pageSize} total={shown.total}
            onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
        </>}
    </>}
  </section>;
}

function Withdrawal({ row, onDecided }: { row: Row; onDecided?: (message: string) => void }) {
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
    try {
      await decide({ withdrawalId: row._id, decision, ...(decision === "refused" ? { reason } : {}) });
      setMode(null); setReason(""); reload();
      onDecided?.(`“${what}” ${decision === "confirmed" ? "dikonfirmasi" : "ditolak"} dan pindah ke tab “${withdrawalFilterLabels[decision]}”.`);
    } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }

  return <li className="app-panel dash-league-doc" aria-labelledby={id}>
    <div className="dash-league-doc-head">
      <h3 id={id}>{what}</h3>
      <span className="app-status" data-status={tone[row.state]}>{withdrawalLabels[row.state]}</span>
    </div>
    <p className="app-small">{row.team.name} <span className="dash-league-code">{row.team.code}</span> · {row.team.trackName} · {row.team.members} anggota · {row.team.paid ? "lunas" : "belum bayar"} · diajukan {row.member}{row.kind === "removal" && " (kapten)"}, {dateLabel(row.askedAt)}</p>
    {row.captainReason && <p className="app-small">Alasan kapten: {row.captainReason}</p>}
    <p className="dash-league-doc-file"><span>{row.name} · {megabytes(row.size)}</span> <StatementDownload withdrawalId={row._id} label={`surat ${what}`} /></p>
    {row.state !== "waiting" && <p className="app-small">{withdrawalLabels[row.state]}{row.decidedBy && ` oleh ${row.decidedBy}`}{row.decidedAt && `, ${dateLabel(row.decidedAt)}`}.{row.reason && ` Alasan: ${row.reason}`}</p>}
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
