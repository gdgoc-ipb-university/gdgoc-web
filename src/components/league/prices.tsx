"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { feeBlock, feeStageAt } from "gdgoc-api/packages/shared/src/lib/league-prices";
import type { LeagueWaveFee } from "gdgoc-api/packages/shared/src/lib/tech-league";

function subscribe(notify: () => void) {
  const timer = window.setInterval(notify, 60000);
  return () => window.clearInterval(timer);
}

/**
 * The landing's prices per wave (#463, PRD 8.1), hidden while the wave a team would lock now has no price. The server
 * renders it at `renderedAt`; the browser then reads the clock itself and again every minute, so the page's hourly
 * revalidation never shows a wave that has ended. `before` (the theme's divider) shows only with the block.
 */
export function LeaguePrices({ renderedAt, waves, before }: { renderedAt: number; waves: LeagueWaveFee[]; before?: ReactNode }) {
  const stage = useSyncExternalStore(subscribe, () => feeStageAt(Date.now(), waves), () => feeStageAt(renderedAt, waves));
  const block = feeBlock(stage, waves);
  if (!block) return null;
  return <>
    {before}
    <section id="biaya" aria-labelledby="league-fees">
      <h2 id="league-fees">Biaya pendaftaran</h2>
      <p className="league-fees-now">{block.line}</p>
      <ol className="league-fees">{block.rows.map((row) => <li key={row.key} data-state={row.state}>
        <span className="league-fee-wave">
          {row.label}
          {row.state === "current" && <span className="league-fee-tag">Berlaku sekarang</span>}
          {row.state === "past" && <span className="league-fee-tag">Berakhir</span>}
        </span>
        <strong className="league-fee-amount">{row.amount ?? "Segera diumumkan"}</strong>
        <time dateTime={row.start}>{row.dates}</time>
      </li>)}</ol>
      <p className="league-note">Biaya per tim, dibayar sekali oleh kapten di Dashboard Peserta, belum termasuk biaya layanan pembayaran QRIS atau virtual account. Gelombang dan harganya terkunci saat kapten menekan Daftar. Setiap gelombang berakhir pukul 23.59 WIB di hari terakhirnya.</p>
    </section>
  </>;
}
