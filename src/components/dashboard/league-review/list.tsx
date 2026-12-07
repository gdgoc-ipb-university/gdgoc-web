"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import { listParamsString, type ListSpec } from "@/lib/list-params";
import { reviewFilterLabels, reviewFilters, waitedLabel, type ReviewFilter } from "@/lib/league-review";
import { leagueTracks, trackName, type LeagueTrack } from "@/lib/league-team";
import { dateLabel, LoadingPanel } from "../../appreciation/shared";
import { Select } from "../../select";
import { Pagination, useKeptResult } from "../data-table";
import { ListEmpty, ListSearch, StateTabs, useListParams, useServerPage } from "../list-tools";
import { LoadedQueryScope, STAFF_RELOAD_MS, useLoadedQuery } from "../loaded-query";
import { useNow } from "../shared";
import { can, useDashboardViewer } from "../viewer";
import { rememberReviewList, ReviewStateBadge, reviewTeamPath } from "./shared";
import { NoAccess } from "../no-access";

type Filters = { state: ReviewFilter; track: "all" | LeagueTrack };
type Row = FunctionReturnType<typeof api.leagueDocuments.reviewTeams>["rows"][number];
const spec: ListSpec<Filters> = { state: reviewFilters, track: ["all", ...leagueTracks.map((track) => track.key)] };
const tracks = [{ value: "all" as const, label: "Semua bidang" }, ...leagueTracks.map((track) => ({ value: track.key, label: track.name }))];

/** What an empty tab says when no search or track hides anything. */
const emptyTabs: Record<ReviewFilter, [string, string]> = {
  waiting: ["Tidak ada tim yang menunggu pemeriksaan.", "Setiap dokumen yang sudah diunggah sudah diperiksa. Tim muncul di sini lagi begitu kaptennya mengunggah."],
  again: ["Tidak ada tim yang diminta mengunggah ulang.", "Tim muncul di sini setelah dokumennya diminta ulang, sampai kaptennya mengganti berkasnya."],
  missing: ["Tidak ada tim yang dokumennya belum lengkap.", "Setiap anggota tim sudah mengunggah ketiga dokumennya."],
  accepted: ["Belum ada tim yang semua dokumennya diterima.", "Tim muncul di sini setelah ketiga dokumen setiap anggotanya diterima."],
  all: ["Belum ada tim yang mendaftar musim ini.", "Tim muncul di sini begitu dibuat di Dashboard Peserta."],
};

/**
 * The season's Tech League teams for document reviewers (#681), a page at a time: the tab picks where a team's documents
 * stand, each with its count, the longest wait first; search finds a team by name, code or member; a team opens on its
 * own page. The list's state lives in the URL, and the team page's "Semua tim" comes back to it.
 */
export function LeagueReviewList() {
  return <LoadedQueryScope><ReviewList /></LoadedQueryScope>;
}

// The list reads the whole season on the server, so it loads once, again every minute while in view, and after a
// decision made in the tab, instead of re-running on every upload and review (#471).
function ReviewList() {
  const viewer = useDashboardViewer();
  const list = useListParams<Filters>(spec);
  const { search, filters, page, pageSize } = list.state;
  const result = useLoadedQuery(api.leagueDocuments.reviewTeams, can(viewer, "league.documents.review") ? { search, state: filters.state, track: filters.track, page, pageSize } : "skip", { everyMs: STAFF_RELOAD_MS });
  const { data, reloading } = useKeptResult(result);
  useServerPage(list, data && !reloading ? data.page : undefined);
  const query = listParamsString(list.state, spec);
  useEffect(() => { rememberReviewList(query); }, [query]);
  const now = useNow();
  const top = useRef<HTMLDivElement>(null);
  if (!can(viewer, "league.documents.review")) return <NoAccess permission="league.documents.review" />;

  const narrowed = Boolean(search) || filters.track !== "all";
  const tabs = reviewFilters.map((value) => ({ value, label: reviewFilterLabels[value], count: data && (value === "all" ? data.all : data.counts[value]) }));
  return <>
    <div className="dash-intro"><p className="eyebrow">TECH LEAGUE · DOKUMEN</p><h1>Dokumen pendaftaran.</h1>
      <p>Dokumen diperiksa per tim. Tim yang dokumennya paling lama menunggu ada di atas; buka tim untuk memeriksa ketiga dokumen setiap anggotanya.</p></div>
    <div className="dash-toolbar dash-review-toolbar" role="search" aria-label="Cari dan saring tim">
      <ListSearch id="review-search" label="Cari tim, kode, atau nama anggota" value={list.input} onChange={list.setInput} />
      <Select variant="inline" label="Bidang" value={filters.track} onChange={(track) => list.filter("track", track)} options={tracks} />
    </div>
    <StateTabs label="Keadaan dokumen tim" tabs={tabs} value={filters.state} onChange={(state) => list.filter("state", state)} />

    {!data ? <LoadingPanel label="Memuat tim…" />
      : !data.total ? (narrowed
        ? <ListEmpty title="Tidak ada tim yang cocok." onReset={list.reset}>{search ? `Tidak ada tim, kode, atau anggota yang cocok dengan “${search}”` : `Tidak ada tim ${trackName(filters.track)}`} di tab “{reviewFilterLabels[filters.state]}”.</ListEmpty>
        : <ListEmpty title={emptyTabs[filters.state][0]}>{emptyTabs[filters.state][1]}</ListEmpty>)
      : <>
        <div ref={top} className="dash-table-wrap" role="region" aria-labelledby="review-caption" tabIndex={0}>
          <table className="dash-table dash-table-cards dash-review-table" aria-busy={reloading}>
            <caption id="review-caption" className="sr-only">Tim Tech League, {reviewFilterLabels[filters.state]}, halaman {data.page} dari {data.pageCount}</caption>
            <thead><tr>
              <th scope="col">Tim</th>
              <th scope="col">Keadaan</th>
              <th scope="col">Dokumen</th>
              <th scope="col">Menunggu</th>
              <th scope="col">Pembayaran</th>
            </tr></thead>
            <tbody>{data.rows.map((row) => <TeamRow key={row._id} row={row} now={now} />)}</tbody>
          </table>
        </div>
        <Pagination label="Halaman tim" noun="tim" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
          onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
      </>}
  </>;
}

function TeamRow({ row, now }: { row: Row; now: number }) {
  const { documents } = row;
  const rest = [documents.waiting && `${documents.waiting} menunggu`, documents.again && `${documents.again} diminta ulang`, documents.missing && `${documents.missing} belum diunggah`].filter(Boolean).join(" · ");
  return <tr data-active={row.state === "withdrawn" ? "false" : undefined}>
    <th scope="row" className="dash-table-member">
      <Link href={reviewTeamPath(row.code)}>{row.name}</Link>
      <small><span className="dash-league-code">{row.code}</span> · {row.trackName} · {row.members} anggota</small>
    </th>
    <td data-label="Keadaan">{row.accepted ? <ReviewStateBadge state="accepted" label="Diterima" /> : <ReviewStateBadge state={row.state} />}</td>
    <td data-label="Dokumen"><span className="dash-table-stack">{documents.accepted} dari {documents.needed} diterima{rest && <small>{rest}</small>}</span></td>
    <td data-label="Menunggu" className="dash-table-date">{row.waitingSince
      ? <time dateTime={new Date(row.waitingSince).toISOString()} title={`Sejak ${dateLabel(row.waitingSince)}`}>{waitedLabel(row.waitingSince, now)}</time> : "—"}</td>
    <td data-label="Pembayaran">{row.paid ? "Lunas" : "Belum bayar"}</td>
  </tr>;
}
