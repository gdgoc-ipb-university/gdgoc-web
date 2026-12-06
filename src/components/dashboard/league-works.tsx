"use client";

import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { signedUrlSeconds } from "@/lib/league-submission";
import { jakartaStamp } from "@/lib/league-team";
import { LoadingPanel } from "../appreciation/shared";
import { WorksSummary } from "../league/works";

/**
 * What teams have handed in (#180), for staff: per team whether there is a draft or a submitted version and when, the
 * links, and each file behind "Unduh", which asks the server for a short-lived address and leaves a line in the access
 * log. Judging is #181.
 */
export function LeagueWorks() {
  const rows = useQuery(api.leagueSubmissions.staffSubmissions, {});
  if (rows === undefined) return <LoadingPanel label="Memuat karya…" />;
  const handed = rows.filter((row) => row.final).length;
  return <section aria-labelledby="league-works-title">
    <div className="app-section-heading"><div><p className="eyebrow">TAHAP PRELIMINARY</p><h2 id="league-works-title">Karya</h2></div></div>
    {!rows.length ? <div className="app-empty"><h2>Belum ada karya.</h2><p>Draf dan karya yang dikumpulkan muncul di sini begitu kapten tim terdaftar menyimpannya di Dashboard Peserta.</p></div>
      : <>
        <p className="app-small">{handed} tim sudah mengumpulkan, {rows.length - handed} masih draf. Tautan unduhan berlaku {signedUrlSeconds / 60} menit, dan setiap unduhan tercatat di riwayat akses.</p>
        <ul className="dash-league-works">{rows.map((row) => <li key={row._id}><details className="app-panel">
          <summary>
            <strong>{row.name}</strong> <span className="dash-league-code">{row.code}</span> <span>{row.trackName}</span>
            <span className="app-status dash-status" data-status={row.final ? "done" : "missing"}>{row.final ? `Terkumpul, versi ${row.final.version}` : "Draf"}</span>
            <span className="app-small">{jakartaStamp(row.final?.submittedAt ?? row.at)}</span>
          </summary>
          {row.final ? <>
            <p className="app-small">Versi {row.final.version} dari {row.versions}, dikumpulkan {jakartaStamp(row.final.submittedAt)} oleh {row.final.submittedBy}. Nomor tanda terima <span className="dash-league-code dash-league-id">{row.final.receipt}</span>.</p>
            {row.draftChanged && row.draft && <p className="app-small">Draf tim berubah lagi pada {jakartaStamp(row.draft.updatedAt)} dan belum dikumpulkan. Yang berlaku tetap versi di bawah ini.</p>}
            <WorksSummary track={row.track} works={row.final} hashes />
          </> : row.draft && <>
            <p className="app-small">Belum dikumpulkan. Draf terakhir disimpan {jakartaStamp(row.draft.updatedAt)}.</p>
            <WorksSummary track={row.track} works={row.draft} />
          </>}
        </details></li>)}</ul>
      </>}
  </section>;
}
