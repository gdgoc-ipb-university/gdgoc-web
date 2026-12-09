"use client";

import { Fragment, useRef, useState, type RefObject } from "react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  logActorLabels, logDays, logEventText, logKindLabels, logKinds, logMethods, logProblemFilters, logProblemLabels, logSourceLabels, logStatusLabels, logStatuses,
  logTimeLabel, logTracks, logViewLabels, logViews, logWaveLabel, logWaves, type LogFilters, type LogStatus, type LogView,
} from "@/lib/league-payment-log";
import { staffTabs, type StaffTab } from "@/lib/league-staff";
import { priceLabel } from "@/lib/league-team";
import type { ListSpec } from "@/lib/list-params";
import { LoadingPanel } from "../appreciation/shared";
import { PixelIcon } from "../pixel-icons";
import { CopyIconButton, Pagination, useKeptResult } from "./data-table";
import { LogFilterDialog, dialogChips, noDialogFilters, type DialogFilters } from "./league-payment-log-filters";
import { ListChips, ListEmpty, ListSearch, StateTabs, useListParams, useServerPage } from "./list-tools";
import { STAFF_RELOAD_MS, useLoadedQuery } from "./loaded-query";
import { FilterButton } from "./member-filters";

type Filters = Omit<LogFilters, "search"> & { tab: StaffTab; view: LogView };
type TeamRow = FunctionReturnType<typeof api.leaguePaymentLog.teams>["rows"][number];
type EventRow = FunctionReturnType<typeof api.leaguePaymentLog.events>["rows"][number];

// The page's `?tab=` is in the spec so the list's own links keep this tab open.
const spec: ListSpec<Filters> = {
  tab: staffTabs, view: logViews, status: logStatuses, kind: ["all", ...logKinds], method: logMethods, wave: logWaves, track: logTracks, from: logDays, to: logDays, problems: logProblemFilters,
};
const statusTone: Record<Exclude<LogStatus, "all">, string> = { paid: "done", waiting: "missing", expired: "closed", failed: "late", none: "closed" };
const count = new Intl.NumberFormat("id-ID");

/**
 * Staff (#838): every change to a team's payment, from "Daftar" to paid, expired or withdrawn, grouped by team (the
 * default) or as one list of every event, newest first. Both views share the search, the filter dialog (what happened,
 * how it was paid, wave, category and WIB dates), the team status tabs and "Hanya masalah", all in the URL, and page on
 * the server. Opening a team loads its own timeline. Events rebuilt from rows stored before the log are marked.
 */
export function LeaguePaymentLog() {
  const list = useListParams(spec, { keep: ["tab"] });
  const { search, filters, page, pageSize } = list.state;
  const { view } = filters;
  const args = { search, status: filters.status, kind: filters.kind, method: filters.method, wave: filters.wave, track: filters.track, from: filters.from, to: filters.to, problems: filters.problems, page, pageSize };
  const teams = useKeptResult(useLoadedQuery(api.leaguePaymentLog.teams, view === "tim" ? args : "skip", { everyMs: STAFF_RELOAD_MS }));
  const events = useKeptResult(useLoadedQuery(api.leaguePaymentLog.events, view === "semua" ? args : "skip", { everyMs: STAFF_RELOAD_MS }));
  const { data, reloading } = view === "tim" ? teams : events;
  useServerPage(list, data && !reloading ? data.page : undefined);
  const top = useRef<HTMLDivElement>(null);
  const [filtering, setFiltering] = useState(false);
  const dialog: DialogFilters = { kind: filters.kind, method: filters.method, wave: filters.wave, track: filters.track, from: filters.from, to: filters.to };
  const applyDialog = (next: Partial<DialogFilters>) => list.go({ filters: next, page: 1 });
  const chips = dialogChips(dialog, applyDialog);
  const problemsOnly = filters.problems === "only";
  const narrowed = Boolean(search) || chips.length > 0 || filters.status !== "all" || problemsOnly;
  const tabs = logStatuses.map((value) => ({ value, label: logStatusLabels[value], count: data?.counts[value] }));

  return <section aria-labelledby="league-log-title">
    <div className="app-section-heading dash-log-heading"><h2 id="league-log-title">Log pembayaran</h2>
      {data && <p className="app-small">{count.format(data.totals.events)} kejadian · {count.format(data.totals.teams)} tim{data.totals.unmatched > 0 && ` · ${data.totals.unmatched} webhook tanpa percobaan`}</p>}</div>
    <p className="app-small dash-log-intro">Setiap perubahan pembayaran tim tercatat satu kali, dari Daftar sampai lunas, kedaluwarsa, atau mundur. Kejadian bertanda “dibangun ulang” disusun dari data yang tersimpan sebelum log ini ada.</p>
    <div className="dash-log-views" role="group" aria-label="Tampilan log">
      {logViews.map((value) => <button key={value} type="button" aria-pressed={view === value} onClick={() => list.go({ filters: { view: value }, page: 1 })}>{logViewLabels[value]}</button>)}
    </div>
    <div className="dash-toolbar dash-review-toolbar" role="search" aria-label="Cari dan saring log pembayaran">
      <ListSearch id="league-log-search" label="Cari tim, kode, email, referensi, atau ID" value={list.input} onChange={list.setInput} />
      <FilterButton active={chips.length} onPress={() => setFiltering(true)} />
      <button type="button" className="dash-tool-button dash-filter-button" data-active={problemsOnly} aria-pressed={problemsOnly} aria-label={data ? `Hanya masalah, ${count.format(data.problems)} tim` : "Hanya masalah"}
        onClick={() => list.filter("problems", problemsOnly ? "all" : "only")}>
        Hanya masalah{data && <span className="dash-state-count" aria-hidden="true">{count.format(data.problems)}</span>}
      </button>
    </div>
    <ListChips chips={chips} onClearAll={() => applyDialog(noDialogFilters)} />
    <LogFilterDialog open={filtering} value={dialog} onClose={() => setFiltering(false)} onApply={(next) => { applyDialog(next); setFiltering(false); }} />
    <StateTabs label="Status pembayaran tim" tabs={tabs} value={filters.status} onChange={(value) => list.filter("status", value)} />
    {data?.capped && <p className="app-notice dash-log-capped" role="status">Filter ini cocok dengan lebih dari 2.000 kejadian, jadi yang terbaca hanya 2.000 terbaru. Persempit tanggalnya atau cari tim tertentu untuk melihat sisanya.</p>}
    {!data ? <LoadingPanel label="Memuat log pembayaran…" />
      : !data.totals.events ? <ListEmpty title="Belum ada kejadian pembayaran.">Log terisi begitu kapten menekan Daftar di Dashboard Peserta.</ListEmpty>
      : !data.total ? <ListEmpty title={view === "tim" ? "Tidak ada tim yang cocok." : "Tidak ada kejadian yang cocok."} onReset={narrowed ? list.reset : undefined}>
        {search ? `Tidak ada tim, kode, email kapten, referensi, atau ID Ngonlenin yang cocok dengan “${search}” dengan filter ini.` : "Tidak ada yang cocok dengan filter ini."}
      </ListEmpty>
      : <>
        {view === "tim" ? <TeamTable rows={teams.data!.rows} reloading={reloading} top={top} /> : <EventTable rows={events.data!.rows} reloading={reloading} top={top} />}
        <Pagination label="Halaman log pembayaran" noun={view === "tim" ? "tim" : "kejadian"} page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
          onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
      </>}
  </section>;
}

/** One row per team, the latest activity first; "Riwayat" opens the team's timeline under its row. */
function TeamTable({ rows, reloading, top }: { rows: TeamRow[]; reloading: boolean; top: RefObject<HTMLDivElement | null> }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (teamId: string) => setOpen((current) => { const next = new Set(current); if (!next.delete(teamId)) next.add(teamId); return next; });
  return <div ref={top} className="dash-table-wrap" role="region" aria-labelledby="league-log-caption" tabIndex={0}>
    <table className="dash-table dash-table-cards dash-log-table" aria-busy={reloading}>
      <caption id="league-log-caption" className="sr-only">Log pembayaran per tim, aktivitas terakhir dulu</caption>
      <thead><tr><th scope="col">Tim</th><th scope="col">Status</th><th scope="col">Jumlah</th><th scope="col">Percobaan</th><th scope="col">Terakhir</th><th scope="col"><span className="sr-only">Riwayat</span></th></tr></thead>
      <tbody>{rows.map((row) => {
        const expanded = open.has(row.teamId);
        const name = row.name ?? "Tim yang sudah dihapus";
        return <Fragment key={row.teamId}>
          <tr data-open={expanded || undefined}>
            <th scope="row"><span className="dash-table-stack">{name}{row.code && <small className="dash-league-code">{row.code}</small>}{row.track && <small>{row.track}</small>}</span></th>
            <td data-label="Status"><div className="dash-log-badges">
              {/* A latest attempt that failed or expired, unpaid, is itself the problem: its status turns red instead of repeating. */}
              <span className="app-status dash-status" data-status={(row.problems as string[]).includes(row.status) ? "late" : statusTone[row.status]}>{logStatusLabels[row.status]}</span>
              {row.problems.filter((problem) => problem !== row.status).map((problem) => <span key={problem} className="app-status dash-status" data-status="late">{logProblemLabels[problem]}</span>)}
              {row.withdrawn && <span className="app-status dash-status" data-status="closed">Mundur</span>}
              {row.imported && <small>Lunas lewat impor pendaftaran</small>}
            </div></td>
            <td data-label="Jumlah"><span className="dash-table-stack">{row.amount === null ? "—" : priceLabel(row.amount)}<small>{[row.amount !== null && (row.status === "paid" ? "dibayar" : "tagihan"), row.wave && logWaveLabel(row.wave)].filter(Boolean).join(" · ")}</small></span></td>
            <td data-label="Percobaan"><span className="dash-table-stack">{row.attempts ? `${count.format(row.attempts)} percobaan` : "Belum ada percobaan"}<small>{count.format(row.events)} kejadian{row.matches !== null && ` · ${count.format(row.matches)} cocok dengan filter`}</small></span></td>
            <td data-label="Terakhir"><span className="dash-table-stack">{logTimeLabel(row.lastAt)}<small>{logKindLabels[row.lastKind]}</small></span></td>
            <td className="dash-log-toggle-cell">
              <button type="button" className="dash-tool-button dash-log-toggle" aria-label={`Riwayat ${name}`} aria-expanded={expanded} aria-controls={expanded ? `league-log-${row.teamId}` : undefined} onClick={() => toggle(row.teamId)}>
                Riwayat<PixelIcon name={expanded ? "chevron-up" : "chevron-down"} size={18} />
              </button>
            </td>
          </tr>
          {expanded && <tr className="dash-log-detail" id={`league-log-${row.teamId}`}><td colSpan={6}><TeamTimeline teamId={row.teamId} name={name} /></td></tr>}
        </Fragment>;
      })}</tbody>
    </table>
  </div>;
}

/** One team's events, newest first, ten at a time unless staff pick more. */
function TeamTimeline({ teamId, name }: { teamId: Id<"leagueTeams">; name: string }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const { data, reloading } = useKeptResult(useLoadedQuery(api.leaguePaymentLog.timeline, { teamId, page, pageSize }, { everyMs: STAFF_RELOAD_MS }));
  if (!data) return <LoadingPanel label={`Memuat riwayat ${name}…`} />;
  // An attempt's reference and Ngonlenin's id show where they first appear, its oldest event on the page, not on every one.
  const shown = new Set<string>();
  const fresh = new Map([...data.rows].reverse().map((event) => {
    const ids = [event.reference, event.transactionId, event.requestId].filter((id) => id !== null && !shown.has(`${event.paymentId}:${id}`)) as string[];
    for (const id of ids) shown.add(`${event.paymentId}:${id}`);
    return [event._id as string, new Set(ids)];
  }));
  return <div className="dash-log-timeline-wrap">
    <ol className="dash-log-timeline" aria-label={`Riwayat pembayaran ${name}, terbaru dulu`} aria-busy={reloading}>
      {data.rows.map((event) => <li key={event._id}>
        <time dateTime={new Date(event.at).toISOString()}>{logTimeLabel(event.at)}</time>
        <div><EventSummary event={event} only={fresh.get(event._id)} /><EventActor event={event} /></div>
      </li>)}
    </ol>
    {data.total > 10 && <Pagination label={`Halaman riwayat ${name}`} noun="kejadian" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
      onPage={setPage} onPageSize={(size) => { setPageSize(size); setPage(1); }} />}
  </div>;
}

/** Every event, newest first, each with its team. */
function EventTable({ rows, reloading, top }: { rows: EventRow[]; reloading: boolean; top: RefObject<HTMLDivElement | null> }) {
  return <div ref={top} className="dash-table-wrap" role="region" aria-labelledby="league-log-caption" tabIndex={0}>
    <table className="dash-table dash-table-cards dash-log-table" aria-busy={reloading}>
      <caption id="league-log-caption" className="sr-only">Semua kejadian pembayaran, terbaru dulu</caption>
      <thead><tr><th scope="col">Waktu</th><th scope="col">Tim</th><th scope="col">Kejadian</th><th scope="col">Oleh</th></tr></thead>
      <tbody>{rows.map((event) => <tr key={event._id}>
        <th scope="row"><time className="dash-log-when" dateTime={new Date(event.at).toISOString()}>{logTimeLabel(event.at)}</time></th>
        <td data-label="Tim">{event.team ? <span className="dash-table-stack">{event.team.name ?? "Tim yang sudah dihapus"}{event.team.code && <small className="dash-league-code">{event.team.code}</small>}</span>
          : <span className="app-small">Tanpa tim</span>}</td>
        <td data-label="Kejadian" className="dash-log-wide"><EventSummary event={event} /></td>
        <td data-label="Oleh"><EventActor event={event} stacked /></td>
      </tr>)}</tbody>
    </table>
  </div>;
}

/** What happened in a line, why it needs a person or its reason, and the ids to look it up by (`only` those), each copyable. */
function EventSummary({ event, only }: { event: EventRow; only?: ReadonlySet<string> }) {
  const ids = [{ label: "Referensi", value: event.reference }, { label: "ID Ngonlenin", value: event.transactionId }, { label: "ID permintaan", value: event.requestId }]
    .filter((id): id is { label: string; value: string } => Boolean(id.value) && (!only || only.has(id.value!)));
  return <div className="dash-log-event">
    <p className="dash-log-text">{logEventText(event)}</p>
    {(event.problem || event.reason) && <p className="dash-log-reason">
      {event.problem && <span className="app-status dash-status" data-status="late">{logProblemLabels[event.problem]}</span>}{event.reason && <span>{event.reason}</span>}
    </p>}
    {ids.length > 0 && <dl className="dash-log-ids">{ids.map(({ label, value }) => <div key={label}><dt>{label}</dt>
      <dd><span className="dash-league-code dash-league-id">{value}</span><CopyIconButton text={value} label={`Salin ${label.toLowerCase()}`} /></dd>
    </div>)}</dl>}
  </div>;
}

/** Who acted, by name for a captain or staff member, where it came from, and whether it was rebuilt. */
function EventActor({ event, stacked = false }: { event: EventRow; stacked?: boolean }) {
  const who = event.actorName ? `${logActorLabels[event.actor]} · ${event.actorName}` : logActorLabels[event.actor];
  const rebuilt = event.rebuilt && <span className="dash-log-rebuilt">dibangun ulang</span>;
  return stacked
    ? <span className="dash-table-stack">{who}<small>{logSourceLabels[event.source]}</small>{rebuilt}</span>
    : <p className="dash-log-meta">{who} · {logSourceLabels[event.source]}{rebuilt}</p>;
}
