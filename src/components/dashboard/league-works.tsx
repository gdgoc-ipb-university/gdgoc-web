"use client";

import { useRef } from "react";
import { api } from "@/lib/backend/api";
import { staffTabs } from "gdgoc-api/packages/shared/src/lib/league-staff";
import { signedUrlSeconds } from "gdgoc-api/packages/shared/src/lib/league-submission";
import { leagueTracks, trackName, type LeagueTrack } from "gdgoc-api/packages/shared/src/lib/league-team";
import type { ListSpec } from "gdgoc-api/packages/shared/src/lib/list-params";
import { LoadingPanel, dateLabel } from "../appreciation/shared";
import { WorksSummary } from "../league/works";
import { Select } from "../select";
import { Pagination, useKeptResult } from "./data-table";
import { ListEmpty, ListSearch, useListParams, useServerPage } from "./list-tools";
import { STAFF_RELOAD_MS, useLoadedQuery } from "./loaded-query";

// The page's `?tab=` is in the spec so the list's own links keep the Karya tab open.
const spec: ListSpec<{ tab: (typeof staffTabs)[number]; track: "all" | LeagueTrack }> = { tab: staffTabs, track: ["all", ...leagueTracks.map((track) => track.key)] };
const tracks = [{ value: "all" as const, label: "Semua" }, ...leagueTracks.map((track) => ({ value: track.key, label: track.name }))];

/**
 * What teams have handed in (#180), for staff: per team the current submission and when, the links, and each file
 * behind "Unduh", which asks the server for a short-lived address and leaves a line in the access log. A team that
 * changed its work reads "diubah N kali", with every earlier save (who, when, what, receipt) behind "Riwayat", for
 * disputes about timing; participants never see that history. Judging is #181. Found by team name or code and by
 * category (#685), a page at a time from the server (#787), all in the URL.
 */
export function LeagueWorks() {
  const list = useListParams(spec, { keep: ["tab"] });
  const { search, filters: { track }, page, pageSize } = list.state;
  const result = useLoadedQuery(api.leagueSubmissions.staffSubmissions, { search, track, page, pageSize }, { everyMs: STAFF_RELOAD_MS });
  const { data: shown, reloading } = useKeptResult(result);
  useServerPage(list, shown && !reloading ? shown.page : undefined);
  const top = useRef<HTMLUListElement>(null);
  if (!shown) return <LoadingPanel label="Memuat karya…" />;
  return <section aria-labelledby="league-works-title">
    <div className="app-section-heading"><div><p className="eyebrow">TAHAP PRELIMINARY</p><h2 id="league-works-title">Karya</h2></div></div>
    {!shown.all ? <div className="app-empty"><h2>Belum ada karya.</h2><p>Karya muncul di sini begitu kapten tim terdaftar mengumpulkannya di Dashboard Peserta.</p></div>
      : <>
        <p className="app-small">{shown.all} tim sudah mengumpulkan. Tautan unduhan berlaku {signedUrlSeconds / 60} menit, dan setiap unduhan tercatat di riwayat akses.</p>
        <div className="dash-toolbar dash-review-toolbar" role="search" aria-label="Cari dan saring karya">
          <ListSearch id="works-search" label="Cari nama tim atau kode" value={list.input} onChange={list.setInput} />
          <Select variant="inline" label="Kategori" value={track} onChange={(next) => list.filter("track", next)} options={tracks} />
        </div>
        {!shown.total ? <ListEmpty title="Tidak ada karya yang cocok." onReset={list.reset}>
          {search ? `Tidak ada nama tim atau kode yang cocok dengan “${search}”${track !== "all" ? ` di ${trackName(track)}` : ""}.` : `Belum ada tim ${trackName(track)} yang mengumpulkan.`}</ListEmpty> : <>
          <ul ref={top} className="dash-league-works" aria-busy={reloading}>{shown.rows.map((row) => <li key={row.id}><details className="app-panel">
            <summary>
              <strong>{row.name}</strong> <span className="dash-league-code">{row.code}</span> <span>{row.trackName}</span>
              <span className="app-status dash-status" data-status="done">{row.history.length ? `Terkumpul, diubah ${row.history.length} kali` : "Terkumpul"}</span>
              <span className="app-small">{dateLabel(row.final.submittedAt)}</span>
            </summary>
            <p className="app-small">{row.history.length ? "Terakhir diubah" : "Dikumpulkan"} {dateLabel(row.final.submittedAt)} oleh {row.final.submittedBy}. Nomor tanda terima <span className="dash-league-code dash-league-id">{row.final.receipt}</span>. {row.history.length ? `Diubah ${row.history.length} kali sejak pertama dikumpulkan.` : "Belum pernah diubah."}</p>
            <WorksSummary track={row.track} works={row.final} hashes />
            {row.history.length > 0 && <details className="dash-league-history">
              <summary>Riwayat ({row.history.length} simpanan sebelumnya)</summary>
              <ol>{row.history.map((past) => <li key={past.receipt}>
                <p className="app-small">{dateLabel(past.submittedAt)} oleh {past.submittedBy}. Nomor tanda terima <span className="dash-league-code dash-league-id">{past.receipt}</span>.</p>
                <WorksSummary track={row.track} works={past} hashes />
              </li>)}</ol>
            </details>}
          </details></li>)}</ul>
          <Pagination label="Halaman karya" noun="tim" page={shown.page} pageCount={shown.pageCount} pageSize={shown.pageSize} total={shown.total}
            onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
        </>}
      </>}
  </section>;
}
