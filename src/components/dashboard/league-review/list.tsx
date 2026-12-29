"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, type Answer } from "@/lib/backend/api";
import { listParamsString, type ListSpec } from "gdgoc-api/packages/shared/src/lib/list-params";
import {
  levelFilterLabels, levelFilters, requestFilterLabels, requestFilters, reviewFilterLabels, reviewFilters, reviewKindLabels, reviewKinds,
  reviewRegistrationLabels, reviewRegistrations, waitedLabel, type LevelFilter, type RequestFilter, type ReviewFilter, type ReviewKind, type ReviewRegistration,
} from "gdgoc-api/packages/shared/src/lib/league-review";
import { leagueTracks, registrationLabels, type LeagueTrack } from "gdgoc-api/packages/shared/src/lib/league-team";
import { dateLabel, LoadingPanel } from "../../appreciation/shared";
import { PixelIcon } from "../../pixel-icons";
import { Select } from "../../select";
import { Pagination, useKeptResult } from "../data-table";
import { ListChips, ListEmpty, ListSearch, StateTabs, useListParams, useServerPage } from "../list-tools";
import { LoadedQueryScope, STAFF_RELOAD_MS, useLoadedQuery } from "../loaded-query";
import { useNow } from "../shared";
import { can, useDashboardViewer } from "../viewer";
import { rememberReviewList, ReviewStateBadge, reviewTeamPath } from "./shared";
import { NoAccess } from "../no-access";

type Filters = { state: ReviewFilter; kind: ReviewKind; registration: ReviewRegistration; track: "all" | LeagueTrack; level: LevelFilter; requests: RequestFilter };
type Row = Answer<typeof api.leagueDocuments.reviewTeams>["rows"][number];
const tracks = ["all", ...leagueTracks.map((track) => track.key)] as const;
const spec: ListSpec<Filters> = { state: reviewFilters, kind: reviewKinds, registration: reviewRegistrations, track: tracks, level: levelFilters, requests: requestFilters };
type Facet = Exclude<keyof Filters, "state">;

/**
 * The selects beside the search (#786), in the order a reviewer reaches for them: a document kind first, as reviewers
 * often take one kind across teams. Each names its options as the staff pages and P&D's guidebooks do.
 */
const facets: { key: Facet; label: string; labels: Record<string, string> }[] = [
  { key: "kind", label: "Jenis dokumen", labels: reviewKindLabels },
  { key: "registration", label: "Pendaftaran", labels: reviewRegistrationLabels },
  { key: "track", label: "Kategori", labels: { all: "Semua", ...Object.fromEntries(leagueTracks.map((track) => [track.key, track.name])) } },
  { key: "level", label: "Jenjang", labels: levelFilterLabels },
  { key: "requests", label: "Pengunduran diri", labels: requestFilterLabels },
];

/** What an empty tab says when no search or filter hides anything. */
const emptyTabs: Record<ReviewFilter, [string, string]> = {
  waiting: ["Tidak ada tim yang menunggu pemeriksaan.", "Setiap dokumen yang sudah diunggah sudah diperiksa. Tim muncul di sini lagi begitu kaptennya mengunggah."],
  again: ["Tidak ada tim yang diminta mengunggah ulang.", "Tim muncul di sini setelah dokumennya diminta ulang, sampai kaptennya mengganti berkasnya."],
  missing: ["Tidak ada tim yang dokumennya belum lengkap.", "Setiap anggota tim sudah mengunggah ketiga dokumennya."],
  accepted: ["Belum ada tim yang semua dokumennya diterima.", "Tim muncul di sini setelah ketiga dokumen setiap anggotanya diterima."],
  all: ["Belum ada tim yang mendaftar musim ini.", "Tim muncul di sini begitu dibuat di Dashboard Peserta."],
};

/**
 * The season's Tech League teams for document reviewers (#681), a page at a time: the tab picks where a team's documents
 * stand, each with its count, the longest wait first; search finds a team by name, code or member; the selects narrow
 * the list by document kind, registration, category, level and waiting withdrawals, each option with its count, and
 * each filter in use shows as a chip (#786); a team opens on its own page. The list's state lives in the URL, and the
 * team page's "Semua tim" comes back to it.
 */
export function LeagueReviewList() {
  return <LoadedQueryScope><ReviewList /></LoadedQueryScope>;
}

// The list reads the whole season on the server, so it loads once, again every minute while in view, and after a
// decision made in the tab, instead of re-running on every upload and review (#471).
function ReviewList() {
  const viewer = useDashboardViewer();
  // Clearing the search and filters keeps the tab: it is where the reviewer is, not a filter.
  const list = useListParams<Filters>(spec, { keep: ["state"] });
  const { search, filters, page, pageSize } = list.state;
  const result = useLoadedQuery(api.leagueDocuments.reviewTeams, can(viewer, "league.documents.review") ? { search, ...filters, page, pageSize } : "skip", { everyMs: STAFF_RELOAD_MS });
  const { data, reloading } = useKeptResult(result);
  useServerPage(list, data && !reloading ? data.page : undefined);
  const query = listParamsString(list.state, spec);
  useEffect(() => { rememberReviewList(query); }, [query]);
  const now = useNow();
  const top = useRef<HTMLDivElement>(null);
  const [showFilters, setShowFilters] = useState(false);
  if (!can(viewer, "league.documents.review")) return <NoAccess permission="league.documents.review" />;

  const inUse = facets.filter((facet) => filters[facet.key] !== "all");
  const chips = inUse.map((facet) => ({ key: facet.key, label: `${facet.label}: ${facet.labels[filters[facet.key]]}`, onClear: () => list.filter(facet.key, "all") }));
  const clearFilters = () => list.go({ filters: Object.fromEntries(facets.map((facet) => [facet.key, "all"])) as Partial<Filters>, page: 1 });
  const narrowed = Boolean(search) || inUse.length > 0;
  const tabs = reviewFilters.map((value) => ({ value, label: reviewFilterLabels[value], count: data && (value === "all" ? data.all : data.counts[value]) }));
  const kind = filters.kind === "all" ? null : reviewKindLabels[filters.kind];
  return <>
    <div className="dash-intro"><h1>Dokumen Tech League.</h1>
      <p>Dokumen diperiksa per tim. Tim yang dokumennya paling lama menunggu ada di atas; buka tim untuk memeriksa ketiga dokumen setiap anggotanya.</p></div>
    <div className="dash-review-tools" role="search" aria-label="Cari dan saring tim">
      <div className="dash-toolbar dash-review-toolbar">
        <ListSearch id="review-search" label="Cari tim, kode, atau nama anggota" value={list.input} onChange={list.setInput} />
        {/* On a phone the selects fold away under this bar; the chips below still show what is in use. */}
        <button type="button" className="dash-tool-button dash-filter-button dash-review-filter-toggle" data-active={inUse.length > 0} aria-expanded={showFilters} aria-controls="review-filters"
          aria-label={inUse.length ? `Filter, ${inUse.length} aktif` : "Filter"} onClick={() => setShowFilters(!showFilters)}>
          <PixelIcon name="filter" size={18} />Filter{inUse.length > 0 && <span className="dash-filter-badge" aria-hidden="true">{inUse.length}</span>}
          <PixelIcon name="chevron-down" size={18} className="dash-review-filter-chevron" />
        </button>
      </div>
      <div id="review-filters" className="dash-review-filters" data-open={showFilters || undefined}>
        {facets.map((facet) => <FacetSelect key={facet.key} facet={facet} value={filters[facet.key]} counts={data?.options[facet.key]} onChange={(value) => list.filter(facet.key, value as Filters[Facet])} />)}
      </div>
      <ListChips chips={chips} onClearAll={clearFilters} />
    </div>
    <StateTabs label="Keadaan dokumen tim" tabs={tabs} value={filters.state} onChange={(state) => list.filter("state", state)} />

    {!data ? <LoadingPanel label="Memuat tim…" />
      : !data.total ? (narrowed
        ? <ListEmpty title="Tidak ada tim yang cocok." onReset={list.reset} resetLabel={search && inUse.length ? undefined : search ? "Hapus pencarian" : "Hapus filter"}>
          {search ? `Tidak ada tim, kode, atau anggota yang cocok dengan “${search}”` : "Tidak ada tim"}{inUse.length > 0 && " dengan filter ini"} di tab “{reviewFilterLabels[filters.state]}”.</ListEmpty>
        : <ListEmpty title={emptyTabs[filters.state][0]}>{emptyTabs[filters.state][1]}</ListEmpty>)
      : <>
        <div ref={top} className="dash-table-wrap" role="region" aria-labelledby="review-caption" tabIndex={0}>
          <table className="dash-table dash-table-cards dash-review-table" aria-busy={reloading}>
            <caption id="review-caption" className="sr-only">Tim Tech League, {reviewFilterLabels[filters.state]}{kind && `, ${kind}`}, halaman {data.page} dari {data.pageCount}</caption>
            <thead><tr>
              <th scope="col">Tim</th>
              <th scope="col">Keadaan</th>
              {/* With a kind picked, the numbers are that kind's, one per member. */}
              <th scope="col">{kind ?? "Dokumen"}</th>
              <th scope="col">Menunggu</th>
              <th scope="col">Pendaftaran</th>
            </tr></thead>
            <tbody>{data.rows.map((row) => <TeamRow key={row.id} row={row} now={now} />)}</tbody>
          </table>
        </div>
        <Pagination label="Halaman tim" noun="tim" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
          onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
      </>}
  </>;
}

/** One filter's select, each option with how many teams it would list; the level counts only once the server read them. */
function FacetSelect({ facet, value, counts, onChange }: { facet: (typeof facets)[number]; value: string; counts: Record<string, number> | null | undefined; onChange: (value: string) => void }) {
  const options = spec[facet.key].map((option) => ({ value: option, label: facet.labels[option], count: counts?.[option] }));
  return <Select variant="inline" label={facet.label} value={value} onChange={onChange} options={options} />;
}

function TeamRow({ row, now }: { row: Row; now: number }) {
  const { documents } = row;
  const rest = [documents.waiting && `${documents.waiting} menunggu`, documents.again && `${documents.again} diminta ulang`, documents.missing && `${documents.missing} belum diunggah`].filter(Boolean).join(" · ");
  return <tr data-active={row.state === "withdrawn" ? "false" : undefined}>
    <th scope="row" className="dash-table-member">
      <Link href={reviewTeamPath(row.code)}>{row.name}</Link>
      <small><span className="dash-league-code">{row.code}</span> · {row.trackName} · {row.members} anggota</small>
      {/* A withdrawal or a captain's request to remove a member waits for the committee (#589, #672): documents may go with it. */}
      {row.requests && <p className="dash-league-pending">Pengunduran diri menunggu keputusan</p>}
    </th>
    <td data-label="Keadaan">{row.accepted ? <ReviewStateBadge state="accepted" label="Diterima" /> : <ReviewStateBadge state={row.state} />}</td>
    <td data-label="Dokumen"><span className="dash-table-stack">{documents.accepted} dari {documents.needed} diterima{rest && <small>{rest}</small>}</span></td>
    <td data-label="Menunggu" className="dash-table-date">{row.waitingSince
      ? <time dateTime={new Date(row.waitingSince).toISOString()} title={`Sejak ${dateLabel(row.waitingSince)}`}>{waitedLabel(row.waitingSince, now)}</time> : "—"}</td>
    <td data-label="Pendaftaran">{registrationLabels[row.registration]}</td>
  </tr>;
}
