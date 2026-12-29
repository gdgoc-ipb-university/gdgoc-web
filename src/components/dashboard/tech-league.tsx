"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useBackend, useMutation } from "@/lib/backend/hooks";
import { api, type Answer } from "@/lib/backend/api";
import { readableError } from "@/lib/draft-session";
import { importLimits, parseDelimited } from "gdgoc-api/packages/shared/src/lib/enrolment-import";
import { NO_COLUMN, guessRegistrationColumns, planRegistrations, registrationBatch, type RegistrationColumns } from "gdgoc-api/packages/shared/src/lib/league-import";
import { registrationFilterLabels, registrationFilters, staffTabLabels, staffTabs, standingFilterLabels, standingFilters, type RegistrationFilter, type StaffTab, type StandingFilter } from "gdgoc-api/packages/shared/src/lib/league-staff";
import { leagueTeamSize, leagueTracks, priceLabel, registrationLabels, standingLabels, teamsCsv, teamsFileName, trackName, type LeagueTrack, type RegistrationState, type TeamStanding } from "gdgoc-api/packages/shared/src/lib/league-team";
import { withdrawnLabel } from "gdgoc-api/packages/shared/src/lib/league-withdrawal";
import type { ListSpec } from "gdgoc-api/packages/shared/src/lib/list-params";
import { waveOf } from "gdgoc-api/packages/shared/src/lib/tech-league";
import { LoadingPanel, dateLabel } from "../appreciation/shared";
import { PixelIcon } from "../pixel-icons";
import { Select } from "../select";
import { DashboardDialog, DialogContent, DialogFooter, Pagination, useKeptResult } from "./data-table";
import { LeaguePaymentLog } from "./league-payment-log";
import { ExtendAllPayBy, ExtendPayBy, LeaguePayments, MarkPaid, downloadCsv } from "./league-payments";
import { LeagueWithdrawals } from "./league-withdrawals";
import { LeagueWorks } from "./league-works";
import { ListEmpty, ListSearch, StateTabs, useListParams, useServerPage } from "./list-tools";
import { LoadedQueryScope, STAFF_RELOAD_MS, useLoadedQuery, useReloadLoaded } from "./loaded-query";
import { NoAccess } from "./no-access";
import { can, useDashboardViewer } from "./viewer";

export const techLeaguePath = "/dashboard/tech-league";

type Row = Answer<typeof api.leagueStaff.teams>["rows"][number];
type Summary = Answer<typeof api.leagueStaff.summary>;
type Filters = { tab: StaffTab; registration: RegistrationFilter; track: "all" | LeagueTrack; standing: StandingFilter };
type List = ReturnType<typeof useListParams<Filters>>;
const spec: ListSpec<Filters> = { tab: staffTabs, registration: registrationFilters, track: ["all", ...leagueTracks.map((track) => track.key)], standing: standingFilters };
const tracks = [{ value: "all" as const, label: "Semua" }, ...leagueTracks.map((track) => ({ value: track.key, label: track.name }))];
const standings = standingFilters.map((value) => ({ value, label: standingFilterLabels[value] }));
const standingTone: Record<TeamStanding, string> = { complete: "done", forming: "missing", flagged: "late" };
const registrationTone: Record<RegistrationState, string> = { paid: "done", pending: "missing", lapsed: "late", none: "closed" };
const count = new Intl.NumberFormat("id-ID");

/** What an empty registration tab says when no search or filter hides anything. */
const emptyTabs: Record<RegistrationFilter, [string, string]> = {
  all: ["Belum ada tim.", "Tim muncul di sini begitu peserta membentuknya di halaman Daftar Tech League."],
  pending: ["Tidak ada tim yang menunggu pembayaran.", "Tim muncul di sini setelah kaptennya menekan Daftar, sampai pembayarannya lunas atau batas bayarnya lewat."],
  lapsed: ["Tidak ada tim yang lewat batas bayar.", "Tim muncul di sini kalau batas bayarnya lewat sebelum lunas."],
  paid: ["Belum ada tim yang terdaftar.", "Tim muncul di sini begitu pembayarannya lunas, lewat Ngonlenin, Tandai lunas, atau impor pendaftaran."],
  none: ["Setiap tim sudah mendaftar.", "Tim muncul di sini selama kaptennya belum menekan Daftar."],
};

/**
 * Staff (#684): Tech League in five tabs, each with its count and its own link (`?tab=`): the teams a page at a time,
 * the payments (#461), the payment log (#838), the works (#180) and the withdrawals (#589), the last for those who decide them. Above the tabs,
 * what needs a person: paid payments to check and withdrawals waiting.
 */
export function TechLeagueTeams() {
  return <LoadedQueryScope><TechLeague /></LoadedQueryScope>;
}

// The lists read the season on the server, so they load once, again every minute while in view, and after a change
// made here, instead of re-running on every team's write (#471).
function TechLeague() {
  const viewer = useDashboardViewer();
  const list = useListParams<Filters>(spec);
  const allowed = can(viewer, "league.view");
  const summary = useLoadedQuery(api.leagueStaff.summary, allowed ? {} : "skip", { everyMs: STAFF_RELOAD_MS });
  if (!allowed) return <NoAccess permission="league.view" />;
  const { tab } = list.state.filters;
  const decides = can(viewer, "league.withdrawals.review");
  // A tab opens on its plain list: the teams' search and filters stay with the Tim tab.
  const tabHref = (next: StaffTab) => list.href({ search: "", filters: { tab: next, registration: "all", track: "all", standing: "all" }, page: 1 });
  const counts: Record<StaffTab, number | undefined> = { tim: summary?.teams, pembayaran: summary?.payments.attempts, log: summary?.payments.log, karya: summary?.works, pengunduran: summary?.withdrawals?.all };
  return <>
    <div className="dash-intro"><h1>Tech League.</h1>
      <p>Tim dibentuk peserta di halaman Tech League; ukuran tim {leagueTeamSize.min}–{leagueTeamSize.max} orang. Kapten satu-satunya kontak tim untuk panitia.</p>
      <NeedsAction summary={summary} href={tabHref} /></div>
    <nav className="dash-tabs dash-league-tabs" aria-label="Bagian Tech League">
      {staffTabs.filter((key) => key !== "pengunduran" || decides).map((key) => <Link key={key} className="dash-tab" href={tabHref(key)} scroll={false} aria-current={tab === key ? "page" : undefined}>
        {staffTabLabels[key]}{counts[key] !== undefined && <> <span className="dash-state-count">{count.format(counts[key])}</span></>}
      </Link>)}
    </nav>
    <div className="dash-league-panel">
      {tab === "tim" ? <Teams list={list} removalsHref={decides ? tabHref("pengunduran") : null} manages={can(viewer, "league.manage")} />
        : tab === "pembayaran" ? <LeaguePayments />
        : tab === "log" ? <LeaguePaymentLog />
        : tab === "karya" ? <LeagueWorks />
        : decides ? <LeagueWithdrawals /> : <NoAccess permission="league.withdrawals.review" />}
    </div>
  </>;
}

/** What needs a person, each a link to its tab: paid payments to check, and withdrawals waiting for those who decide them. */
function NeedsAction({ summary, href }: { summary: Summary | undefined; href: (tab: StaffTab) => string }) {
  if (summary === undefined) return <p className="dash-league-needs" role="status">Memeriksa yang perlu ditangani…</p>;
  const { payments, withdrawals } = summary;
  const items = [
    payments.check > 0 && <Link key="pembayaran" href={href("pembayaran")} scroll={false}>{payments.check} pembayaran perlu dicek</Link>,
    withdrawals && withdrawals.waiting > 0 && <Link key="pengunduran" href={href("pengunduran")} scroll={false}>
      {withdrawals.waiting} pengunduran diri menunggu keputusan{withdrawals.removals > 0 && `, termasuk ${withdrawals.removals} pengeluaran anggota`}</Link>,
  ].filter(Boolean);
  if (!items.length) return <p className="dash-league-needs" role="status"><span className="status-dot" /><span>Tidak ada pembayaran yang perlu dicek{withdrawals ? " atau pengunduran diri yang menunggu keputusan" : ""}.</span></p>;
  return <p className="dash-league-needs" data-state="action" role="status"><span className="status-dot" /><span>Perlu ditangani: {items.flatMap((item, index) => index ? [" · ", item] : [item])}.</span></p>;
}

/**
 * The season's teams a page at a time (#684): by registration state, each with its count, in a track and of a standing,
 * found by name, code, member or the captain's email. A team whose captain asked to remove a member comes first.
 * The CSV and the import read every team when asked.
 */
function Teams({ list, removalsHref, manages }: { list: List; removalsHref: string | null; manages: boolean }) {
  const { search, filters, page, pageSize } = list.state;
  const result = useLoadedQuery(api.leagueStaff.teams, { search, track: filters.track, standing: filters.standing, registration: filters.registration, page, pageSize }, { everyMs: STAFF_RELOAD_MS });
  const { data, reloading } = useKeptResult(result);
  useServerPage(list, data && !reloading ? data.page : undefined);
  const reload = useReloadLoaded();
  const [importing, setImporting] = useState(false);
  const [marking, setMarking] = useState<Row | null>(null);
  const [extending, setExtending] = useState<Row | null>(null);
  const [extendingAll, setExtendingAll] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const narrowed = Boolean(search) || filters.track !== "all" || filters.standing !== "all";
  const tabs = registrationFilters.map((value) => ({ value, label: registrationFilterLabels[value], count: data && (value === "all" ? data.all : data.counts[value]) }));
  const where = [filters.track !== "all" && trackName(filters.track), filters.standing !== "all" && standingLabels[filters.standing].toLowerCase()].filter(Boolean).join(", ");

  return <section aria-labelledby="league-teams-title">
    <div className="app-section-heading"><div><h2 id="league-teams-title">Tim</h2>
      {data && <p className="app-small">{count.format(data.season.teams)} tim, {count.format(data.season.people)} peserta.</p>}</div>
      <div className="dash-roster-actions">
        <ExportTeams disabled={!data?.season.teams} />
        {/* "Perpanjang batas bayar" for every team that qualifies (#835), for those who manage the league. */}
        {manages && <button type="button" className="button button-quiet" disabled={!data?.season.teams} onClick={() => setExtendingAll(true)}><PixelIcon name="calendar" size={18} />Perpanjang semua batas bayar</button>}
        <button type="button" className="button button-blue" disabled={!data?.season.teams} onClick={() => setImporting(true)}><PixelIcon name="upload" size={18} />Impor pendaftaran</button>
      </div>
    </div>
    {data && <ul className="dash-league-tracks" aria-label="Tim per kategori">{data.season.tracks.map((item) => <li key={item.track} className="app-panel">
      <span className="app-small">{item.name}</span><strong>{count.format(item.teams)}</strong>
      <span className="app-small">{item.paid} lunas · {item.forming} belum lengkap</span>
    </li>)}</ul>}

    <div className="dash-toolbar dash-review-toolbar" role="search" aria-label="Cari dan saring tim">
      <ListSearch id="league-search" label="Cari tim, kode, anggota, atau email kapten" value={list.input} onChange={list.setInput} />
      <Select variant="inline" label="Kategori" value={filters.track} onChange={(track) => list.filter("track", track)} options={tracks} />
      <Select variant="inline" label="Status" value={filters.standing} onChange={(standing) => list.filter("standing", standing)} options={standings} />
    </div>
    <StateTabs label="Pendaftaran tim" tabs={tabs} value={filters.registration} onChange={(registration) => list.filter("registration", registration)} />

    {!data ? <LoadingPanel label="Memuat tim…" />
      : !data.total ? (narrowed
        ? <ListEmpty title="Tidak ada tim yang cocok." onReset={list.reset}>{search ? `Tidak ada tim, kode, anggota, atau email kapten yang cocok dengan “${search}”${where ? ` (${where})` : ""}` : `Tidak ada tim ${where}`} di tab “{registrationFilterLabels[filters.registration]}”.</ListEmpty>
        : <ListEmpty title={emptyTabs[filters.registration][0]}>{emptyTabs[filters.registration][1]}</ListEmpty>)
      : <>
        <div ref={top} className="dash-table-wrap" role="region" aria-labelledby="league-caption" tabIndex={0}>
          <table className="dash-table dash-table-cards dash-league-table" aria-busy={reloading}>
            <caption id="league-caption" className="sr-only">Tim Tech League, {registrationFilterLabels[filters.registration]}, halaman {data.page} dari {data.pageCount}</caption>
            <thead><tr><th scope="col">Tim</th><th scope="col">Kategori</th><th scope="col">Anggota</th><th scope="col">Kapten</th><th scope="col">Status</th></tr></thead>
            <tbody>{data.rows.map((row) => <TeamRow key={row.id} row={row} removalsHref={removalsHref} onMarkPaid={() => setMarking(row)} onExtend={manages ? () => setExtending(row) : null} />)}</tbody>
          </table>
        </div>
        <Pagination label="Halaman tim" noun="tim" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
          onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
      </>}

    <DashboardDialog open={Boolean(marking)} onClose={() => setMarking(null)} title={`Tandai ${marking?.name ?? "tim"} lunas`}>
      {marking && <MarkPaid team={marking} onDone={() => { setMarking(null); reload(); }} />}
    </DashboardDialog>
    <DashboardDialog open={Boolean(extending)} onClose={() => setExtending(null)} title={`Perpanjang batas bayar ${extending?.name ?? "tim"}`}>
      {extending && <ExtendPayBy team={extending} onDone={() => { setExtending(null); reload(); }} />}
    </DashboardDialog>
    <ExtendAllPayBy open={extendingAll} onClose={() => setExtendingAll(false)} onDone={() => { setExtendingAll(false); reload(); }} />
    <DashboardDialog open={importing} onClose={() => setImporting(false)} title="Impor pendaftaran Tech League" wide>
      {importing && <ImportRegistrations onDone={() => { setImporting(false); reload(); }} />}
    </DashboardDialog>
  </section>;
}

/** "Unduh CSV": every team of the season, read from the server when pressed. */
function ExportTeams({ disabled }: { disabled: boolean }) {
  const backend = useBackend();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function download() {
    setBusy(true); setError("");
    try {
      const teams = await backend.query(api.leagueStaff.exportTeams, {});
      const now = Date.now();
      downloadCsv(teamsCsv(teams, now), teamsFileName(now));
    } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  return <>
    <button type="button" className="button button-quiet" disabled={disabled || busy} onClick={() => void download()}><PixelIcon name="download" size={18} />{busy ? "Menyiapkan CSV…" : "Unduh CSV"}</button>
    {error && <p className="field-error" role="alert">{error}</p>}
  </>;
}

function TeamRow({ row, removalsHref, onMarkPaid, onExtend }: { row: Row; removalsHref: string | null; onMarkPaid: () => void; onExtend: (() => void) | null }) {
  return <tr>
    <th scope="row" className="dash-table-member"><span className="dash-table-stack">{row.name}<small className="dash-league-code">{row.code}</small></span>
      {/* A captain's request to remove a member (#672) waits for staff, so the team comes first. */}
      {row.pendingRemovals.map((removal) => <p key={removal.withdrawalId} className="dash-league-pending">
        Kapten minta mengeluarkan {removal.member}, diajukan {dateLabel(removal.askedAt)}.{" "}
        {removalsHref ? <Link href={removalsHref} scroll={false}>Putuskan di Pengunduran diri</Link> : "Menunggu keputusan panitia."}
      </p>)}</th>
    <td data-label="Kategori">{row.trackName}</td>
    <td data-label="Anggota"><span className="dash-table-stack">{row.members.length} dari {leagueTeamSize.max}
      <small>{row.members.map((member, index) => <span key={member.ownerId}>{index > 0 && ", "}{member.member ? <Link href={`/dashboard/anggota/${encodeURIComponent(member.ownerId)}`}>{member.name}</Link> : member.name}</span>)}</small></span></td>
    <td data-label="Kapten">{row.captain ? <span className="dash-table-stack">{row.captain.name}{row.captain.email && <small title={row.captain.email}>{row.captain.email}</small>}</span> : <span className="app-small">Tanpa kapten</span>}</td>
    <td data-label="Status"><div><span className="dash-league-badges">
      <span className="app-status dash-status" data-status={standingTone[row.standing]}>{standingLabels[row.standing]}</span>
      <span className="app-status dash-status" data-status={registrationTone[row.registration]}>{registrationLabels[row.registration]}</span>
      {/* Registration documents (#520): "Diterima" once paid and all accepted, else how many are. */}
      <span className="app-status dash-status" data-status={row.accepted ? "done" : "missing"}>{row.accepted ? "Diterima" : `Dokumen ${row.documents.accepted}/${row.documents.needed}`}</span>
      {/* The committee confirmed the team's withdrawal (#589). */}
      {row.withdrawnAt && <span className="app-status dash-status" data-status="missing" title={`Dikonfirmasi ${dateLabel(row.withdrawnAt)}`}>{withdrawnLabel}</span>}
    </span>
    {/* "Daftar"'s lock (#459): the wave and price it locked, when (and whether before the guidebook), and the deadline to pay. */}
    {row.lock && <small className="dash-league-lock">{waveOf(row.lock.wave).label} · {priceLabel(row.lock.price)} · didaftarkan {dateLabel(row.lock.lockedAt)}{row.lock.guidebookAccepted === false && ", sebelum guidebook terbit"} · bayar sebelum {dateLabel(row.lock.payBy)}</small>}
    {row.lock && row.registration !== "paid" && <span className="dash-league-row-actions">
      <button type="button" className="text-button" aria-label={`Tandai ${row.name} lunas`} onClick={onMarkPaid}>Tandai lunas</button>
      {/* A team that withdrew keeps its record, but its deadline stays (#835). */}
      {onExtend && !row.withdrawnAt && <button type="button" className="text-button" aria-label={`Perpanjang batas bayar ${row.name}`} onClick={onExtend}>Perpanjang batas bayar</button>}
    </span>}</div></td>
  </tr>;
}

/**
 * Program & Development's registration results into teams (#183): paste or upload, pick the captain-email and payment
 * columns, see each row matched to a team or listed as unmatched, then save. Nothing is written before "Simpan".
 */
function ImportRegistrations({ onDone }: { onDone: () => void }) {
  const teams = useLoadedQuery(api.leagueStaff.exportTeams, {});
  const importRows = useMutation(api.league.importRegistrations);
  const [text, setText] = useState("");
  const [table, setTable] = useState<string[][] | null>(null);
  const [columns, setColumns] = useState<RegistrationColumns>({ email: NO_COLUMN, payment: NO_COLUMN });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ registered: number; updated: number; unmatched: string[] } | null>(null);
  const headers = table?.[0] ?? [];
  const byCaptain = useMemo(() => (teams ?? []).map((team) => ({ code: team.code, name: team.name, captainEmail: team.captain?.email ?? null, registration: team.registration })), [teams]);
  const plan = useMemo(() => table && columns.email !== NO_COLUMN ? planRegistrations(table.slice(1), columns, byCaptain) : null, [table, columns, byCaptain]);
  const changes = plan?.matched.filter((row) => row.change !== "same") ?? [];

  function read(source: string) {
    const parsed = parseDelimited(source);
    if (parsed.length < 2) { setError("Butuh baris judul dan setidaknya satu baris pendaftar."); return; }
    if (parsed.length - 1 > importLimits.rows) { setError(`Maksimal ${importLimits.rows} baris sekali impor.`); return; }
    setError(""); setTable(parsed); setColumns(guessRegistrationColumns(parsed[0]));
  }
  async function readFile(file: File | undefined) {
    if (!file) return;
    try { const content = await file.text(); setText(content); read(content); } catch { setError("File tidak bisa dibaca. Simpan ulang sebagai CSV lalu coba lagi."); }
  }
  async function submit() {
    setBusy(true); setError("");
    const total = { registered: 0, updated: 0, unmatched: [] as string[] };
    try {
      for (let start = 0; start < changes.length; start += registrationBatch) {
        const done = await importRows({ rows: changes.slice(start, start + registrationBatch).map((row) => ({ email: row.email, ...(columns.payment === NO_COLUMN ? {} : { paid: row.paid }) })) });
        total.registered += done.registered; total.updated += done.updated; total.unmatched.push(...done.unmatched);
      }
      setResult(total);
    } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }

  if (result) return <>
    <DialogContent><p className="dash-dialog-body" role="status">Impor selesai: {result.registered} tim baru terdaftar, {result.updated} diperbarui.{result.unmatched.length ? ` ${result.unmatched.length} email tidak lagi cocok dengan kapten mana pun: ${result.unmatched.join(", ")}.` : ""}</p></DialogContent>
    <DialogFooter><button className="dash-dialog-button" data-primary type="button" onClick={onDone}>Selesai</button></DialogFooter>
  </>;

  if (teams === undefined) return <DialogContent><LoadingPanel label="Memuat tim dan email kapten…" /></DialogContent>;
  const columnOptions = (none: string) => [{ value: NO_COLUMN, label: none }, ...headers.map((header, index) => ({ value: index, label: header || `Kolom ${index + 1}` }))];
  return <>
    <DialogContent>
      {!table ? <div className="dash-import-source">
        <p className="dash-dialog-body">Pakai hasil form pendaftaran Program &amp; Development dengan baris judul. Setiap baris dicocokkan ke tim lewat email kapten; tim yang cocok ditandai terdaftar. Belum ada yang disimpan sebelum kamu melihat pratinjaunya.</p>
        <div className="app-field"><label htmlFor="league-import-file">File CSV</label>
          <input id="league-import-file" type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" disabled={busy} onChange={(event) => void readFile(event.target.files?.[0])} /></div>
        <div className="app-field"><label htmlFor="league-import-paste">Atau tempel sel dari Google Sheets</label>
          <textarea id="league-import-paste" data-lenis-prevent rows={6} value={text} disabled={busy} onChange={(event) => setText(event.target.value)} placeholder={"Email Ketua\tStatus Pembayaran\nrania@gmail.com\tLunas"} /></div>
      </div> : <div className="dash-import-map">
        <p className="dash-dialog-body">{table.length - 1} baris terbaca. Pilih kolom email kapten dan, kalau ada, status pembayaran. Jawaban seperti “Lunas”, “Sudah”, atau “Terverifikasi” dibaca lunas.</p>
        <fieldset className="dash-import-columns"><legend>Kolom</legend>
          <Select id="league-import-email" label="Email kapten" value={columns.email} onChange={(index) => setColumns({ ...columns, email: index })} options={columnOptions("Pilih kolom")} disabled={busy} />
          <Select id="league-import-payment" label="Status pembayaran" value={columns.payment} onChange={(index) => setColumns({ ...columns, payment: index })} options={columnOptions("Tidak ada (status tetap)")} disabled={busy} />
        </fieldset>
        {plan && <div className="dash-import-summary" role="status">
          <p><strong>{plan.matched.filter((row) => row.change === "register").length}</strong> tim baru terdaftar · <strong>{plan.matched.filter((row) => row.change === "update").length}</strong> diperbarui · <strong>{plan.matched.filter((row) => row.change === "same").length}</strong> sudah sama · <strong>{plan.unmatched.length}</strong> tidak cocok</p>
          {plan.matched.length > 0 && <ul className="dash-league-preview">{plan.matched.map((row) => <li key={row.line}><span className="dash-league-code">{row.code}</span> {row.team} <span className="app-small">· baris {row.line} · {row.paid ? "lunas" : "belum lunas"}{row.change === "same" ? " · tidak berubah" : ""}</span></li>)}</ul>}
          {plan.unmatched.length > 0 && <><h3 className="dash-league-unmatched">Tidak cocok ({plan.unmatched.length})</h3>
            <ul className="dash-league-preview">{plan.unmatched.map((row) => <li key={row.line}>Baris {row.line}{row.email && `, ${row.email}`}: {row.reason}</li>)}</ul>
            <p className="app-small">Baris ini tidak disimpan. Biasanya pendaftar memakai email lain dari akun kaptennya, atau timnya belum dibentuk di halaman Tech League.</p></>}
        </div>}
      </div>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </DialogContent>
    <DialogFooter>
      <button className="dash-dialog-button" type="button" disabled={busy} onClick={table ? () => { setTable(null); setError(""); } : onDone}>{table ? "Ganti data" : "Batal"}</button>
      {table ? <button className="dash-dialog-button" data-primary type="button" disabled={busy || !changes.length} onClick={() => void submit()}>{busy ? "Menyimpan…" : changes.length ? `Simpan ${changes.length} tim` : "Tidak ada perubahan"}</button>
        : <button className="dash-dialog-button" data-primary type="button" disabled={busy || !text.trim()} onClick={() => read(text)}>Baca data</button>}
    </DialogFooter>
  </>;
}
