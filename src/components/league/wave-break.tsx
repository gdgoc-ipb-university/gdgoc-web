"use client";

import Link from "next/link";
import { Arrow } from "@/components/icons";
import { rupiah } from "gdgoc-api/packages/shared/src/lib/league-prices";
import { countdownLabel, wibTimeLabel } from "gdgoc-api/packages/shared/src/lib/league-time";
import { waveBreakAt, waveLastDayAt } from "gdgoc-api/packages/shared/src/lib/tech-league";
import { useMinute } from "./clock";
import { LeagueNoticeDialog } from "./notice-dialog";

const lower = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);

/**
 * The break between waves (#825), from 00.00 to 10.00 WIB on 10 December: a popup on the landing, Daftar and Dashboard
 * Peserta that says which wave closed, when the next opens, with a countdown, and its price. It behaves as the
 * maintenance popup does (`LeagueNoticeDialog`), which takes its place while a pause is on, and closes by itself when
 * the next wave opens on this browser's clock. The server refuses "Daftar" in the break anyway.
 */
export function LeagueWaveBreak() {
  const now = useMinute(null);
  const gap = now === null ? null : waveBreakAt(now);
  const price = gap?.wave.price ?? null;
  const lastPrice = gap?.last.price ?? null;
  return <LeagueNoticeDialog storageKey={gap && `league-wave-break:${gap.opensAt}`} icon="calendar" now={now} until={gap?.opensAt ?? null}
    title={gap ? `${gap.last.label} ditutup` : ""} label={gap ? `${gap.wave.label} dibuka` : ""}
    body={gap && `Mendaftarkan tim dibuka lagi bersama ${lower(gap.wave.label)}. Membentuk dan bergabung ke tim, profil, dan pembayaran tetap berjalan.`}>
    {gap && price !== null && <p className="league-maintenance-price">
      <strong>{rupiah(price)} per tim</strong>, belum termasuk biaya layanan pembayaran.
      {lastPrice !== null && ` Tim yang terdaftar di ${lower(gap.last.label)} tetap membayar ${rupiah(lastPrice)} sampai batas bayarnya.`}
    </p>}
  </LeagueNoticeDialog>;
}

/**
 * The last day of a wave that another wave follows (#825): a banner, not a popup, from 00.00 WIB on the wave's last day to
 * its end at 23.59 WIB, with its price, a countdown and `href` to where a team registers. `renderedAt` is when the
 * server rendered the page, or null where it does not say; the browser's clock takes over after.
 */
export function LeagueWaveEnds({ renderedAt, href, action }: { renderedAt: number | null; href?: string; action?: string }) {
  const now = useMinute(renderedAt);
  const ends = now === null ? null : waveLastDayAt(now);
  if (!ends || now === null) return null;
  const countdown = countdownLabel(ends.endsAt, now);
  return <aside className="league-wave-ends" aria-label={`Batas ${lower(ends.wave.label)}`}>
    <p>
      <strong>{ends.wave.label} berakhir {wibTimeLabel(ends.endsAt, now)}</strong>
      <span>{rupiah(ends.wave.price!)} per tim, belum termasuk biaya layanan</span>
    </p>
    <p>
      {countdown && <span className="league-wave-ends-time">{countdown}</span>}
      {href && action && <Link href={href}>{action} <Arrow /></Link>}
    </p>
  </aside>;
}
