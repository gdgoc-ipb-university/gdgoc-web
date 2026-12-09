"use client";

import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { pausedAt, pausedLabel } from "@/lib/league-maintenance";
import { useMinute } from "./clock";
import { LeagueNoticeDialog } from "./notice-dialog";
import { LeagueWaveBreak } from "./wave-break";

/**
 * The maintenance popup on Daftar and Dashboard Peserta: while the deployment's switch (`league.maintenance`) pauses
 * team registration or payment, a modal says what is paused and when it comes back, with a countdown. "Mengerti"
 * closes it for the rest of the browser session; a new pause (other parts or another end) shows it again. It closes
 * by itself when the end passes on this browser's clock. The server refuses the paused actions anyway.
 * Once the switch is read and nothing is paused, the break between waves takes its place (#825), so the two never stack.
 */
export function LeagueMaintenance() {
  const maintenance = useQuery(api.league.maintenance, {});
  const now = useMinute(null);
  const parts = now === null || !maintenance ? [] : pausedAt(maintenance, now);
  if (maintenance !== undefined && !parts.length) return <LeagueWaveBreak />;
  const key = maintenance && parts.length ? `league-maintenance:${maintenance.parts.join(",")}:${maintenance.until ?? "open"}` : null;
  const what = pausedLabel(parts);
  return <LeagueNoticeDialog storageKey={key} icon="clock" title="Sedang pemeliharaan" label="Dibuka lagi" until={maintenance?.until ?? null} now={now}
    body={`${what.charAt(0).toUpperCase() + what.slice(1)} Tech League dijeda sebentar selama kami merapikan sistem. Bagian lain tetap bisa dibuka seperti biasa.`} />;
}
