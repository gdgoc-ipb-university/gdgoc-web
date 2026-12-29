"use client";

import { useSyncExternalStore } from "react";
import { feeBlock, feeStageAt } from "gdgoc-api/packages/shared/src/lib/league-prices";
import type { LeagueWaveFee } from "gdgoc-api/packages/shared/src/lib/tech-league";

function subscribe(notify: () => void) {
  const timer = window.setInterval(notify, 60000);
  return () => window.clearInterval(timer);
}

/**
 * The home's price screen heading (#512): what a team that registers now pays, and one line on when that price ends,
 * both from `feeBlock`, and that the payment service fee comes on top (#611). Like `LeaguePrices`, the server renders it at `renderedAt` and the browser then follows its own
 * clock. Once no wave has a price to show, the screen is about the dates alone.
 */
export function FeeHeadline({ renderedAt, waves }: { renderedAt: number; waves: LeagueWaveFee[] }) {
  const stage = useSyncExternalStore(subscribe, () => feeStageAt(Date.now(), waves), () => feeStageAt(renderedAt, waves));
  const block = feeBlock(stage, waves);
  const now = block?.rows.find((row) => row.state !== "past");
  if (!block || !now?.amount) return <h2 id="league-fees">Lima tanggal penting</h2>;
  return <>
    <h2 id="league-fees">{now.amount} per tim</h2>
    <p className="league-story-line">{block.line} Belum termasuk biaya layanan pembayaran.</p>
  </>;
}
