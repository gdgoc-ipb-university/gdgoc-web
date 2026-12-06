"use client";

import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { signedUrlSeconds } from "@/lib/league-submission";
import { jakartaStamp } from "@/lib/league-team";
import { LoadingPanel } from "../appreciation/shared";
import { WorksSummary } from "../league/works";

/**
 * What teams have handed in (#180), for staff: per team the current submission and when, the links, and each file
 * behind "Unduh", which asks the server for a short-lived address and leaves a line in the access log. A team that
 * changed its work reads "diubah N kali", with every earlier save (who, when, what, receipt) behind "Riwayat", for
 * disputes about timing; participants never see that history. Judging is #181.
 */
export function LeagueWorks() {
  const all = useQuery(api.leagueSubmissions.staffSubmissions, {});
  if (all === undefined) return <LoadingPanel label="Memuat karya…" />;
  const rows = all.flatMap((row) => row.final ? [{ ...row, final: row.final }] : []);
  return <section aria-labelledby="league-works-title">
    <div className="app-section-heading"><div><p className="eyebrow">TAHAP PRELIMINARY</p><h2 id="league-works-title">Karya</h2></div></div>
    {!rows.length ? <div className="app-empty"><h2>Belum ada karya.</h2><p>Karya muncul di sini begitu kapten tim terdaftar mengumpulkannya di Dashboard Peserta.</p></div>
      : <>
        <p className="app-small">{rows.length} tim sudah mengumpulkan. Tautan unduhan berlaku {signedUrlSeconds / 60} menit, dan setiap unduhan tercatat di riwayat akses.</p>
        <ul className="dash-league-works">{rows.map((row) => <li key={row._id}><details className="app-panel">
          <summary>
            <strong>{row.name}</strong> <span className="dash-league-code">{row.code}</span> <span>{row.trackName}</span>
            <span className="app-status dash-status" data-status="done">{row.history.length ? `Terkumpul, diubah ${row.history.length} kali` : "Terkumpul"}</span>
            <span className="app-small">{jakartaStamp(row.final.submittedAt)}</span>
          </summary>
          <p className="app-small">{row.history.length ? "Terakhir diubah" : "Dikumpulkan"} {jakartaStamp(row.final.submittedAt)} oleh {row.final.submittedBy}. Nomor tanda terima <span className="dash-league-code dash-league-id">{row.final.receipt}</span>. {row.history.length ? `Diubah ${row.history.length} kali sejak pertama dikumpulkan.` : "Belum pernah diubah."}</p>
          <WorksSummary track={row.track} works={row.final} hashes />
          {row.history.length > 0 && <details className="dash-league-history">
            <summary>Riwayat ({row.history.length} simpanan sebelumnya)</summary>
            <ol>{row.history.map((past) => <li key={past.receipt}>
              <p className="app-small">{jakartaStamp(past.submittedAt)} oleh {past.submittedBy}. Nomor tanda terima <span className="dash-league-code dash-league-id">{past.receipt}</span>.</p>
              <WorksSummary track={row.track} works={past} hashes />
            </li>)}</ol>
          </details>}
        </details></li>)}</ul>
      </>}
  </section>;
}
