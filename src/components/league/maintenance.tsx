"use client";

import { useQuery } from "@/lib/backend/hooks";
import { api } from "@/lib/backend/api";
import { maintenanceWording, pausedAt, upcomingAt, upcomingMessage } from "gdgoc-api/packages/shared/src/lib/league-maintenance";
import { countdownLabel } from "gdgoc-api/packages/shared/src/lib/league-time";
import { useMinute } from "./clock";
import { LeagueNoticeDialog } from "./notice-dialog";
import { LeagueWaveBreak } from "./wave-break";

/**
 * The maintenance popup on Daftar and Dashboard Peserta: while the deployment's switch (`league.maintenance`) pauses
 * team registration or payment, a modal says what is paused and when it comes back, with a countdown, in the switch's
 * wording (#826). "Mengerti" closes it for the rest of the browser session; a new pause (other parts, start, end or
 * wording) shows it again. It opens when the start passes and closes when the end passes, on this browser's clock.
 * The server refuses the paused actions anyway.
 * Once the switch is read and nothing is paused, the break between waves takes its place (#825), so the two never stack.
 */
export function LeagueMaintenance() {
  const maintenance = useQuery(api.league.maintenance, {});
  const now = useMinute(null);
  const parts = now === null || !maintenance ? [] : pausedAt(maintenance, now);
  if (maintenance !== undefined && !parts.length) return <LeagueWaveBreak />;
  const key = maintenance && parts.length ? `league-maintenance:${maintenance.parts.join(",")}:${maintenance.from ?? "now"}:${maintenance.until ?? "open"}:${maintenance.kind}` : null;
  const { title, body } = maintenanceWording(parts, maintenance?.kind);
  return <LeagueNoticeDialog storageKey={key} icon="clock" title={title} label="Dibuka lagi" until={maintenance?.until ?? null} now={now} body={body} />;
}

/**
 * Before a pause starts (`LEAGUE_MAINTENANCE_FROM`, #826): a notice, not a popup, on Daftar and Dashboard Peserta that
 * says what will be paused, from and until when, with the time left. It goes when the start passes on this browser's
 * clock, and the popup takes over.
 */
export function LeagueMaintenanceNotice() {
  const maintenance = useQuery(api.league.maintenance, {});
  const now = useMinute(null);
  if (!maintenance || now === null || !upcomingAt(maintenance, now).length) return null;
  const countdown = countdownLabel(maintenance.from!, now);
  return <aside className="league-wave-ends" aria-label={maintenance.kind === "jeda" ? "Jeda terjadwal" : "Pemeliharaan terjadwal"}>
    <p><strong>{maintenance.kind === "jeda" ? "Jeda terjadwal" : "Pemeliharaan terjadwal"}</strong><span>{upcomingMessage(maintenance)}</span></p>
    {countdown && <p><span className="league-wave-ends-time">{countdown}</span></p>}
  </aside>;
}
