"use client";

import { useState } from "react";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import { startOfDay } from "@/lib/schedule";
import { LoadingPanel } from "../../appreciation/shared";
import { Select } from "../../select";

type Activity = FunctionReturnType<typeof api.gogo.activity>;
type Counts = Omit<Activity["days"][number]["channels"][number], "channelId">;
type Range = 7 | 14 | 30;

const ranges: { value: Range; label: string }[] = [{ value: 7, label: "7 hari" }, { value: 14, label: "14 hari" }, { value: 30, label: "30 hari" }];
const zero: Counts = { answers: 0, chimeIns: 0, reactions: 0, requests: 0, limited: 0, learned: 0, costMicroUsd: 0 };
const columns: { key: keyof Counts; label: string }[] = [
  { key: "answers", label: "Jawaban" }, { key: "chimeIns", label: "Nimbrung" }, { key: "reactions", label: "Reaksi" },
  { key: "requests", label: "Permintaan" }, { key: "limited", label: "Tertahan" }, { key: "learned", label: "Dipelajari" },
];
const limitLabels = { answers: "Jawaban", chimeIns: "Nimbrung", digests: "Ringkasan", triage: "Triase" } as const;
const number = new Intl.NumberFormat("id-ID");
const shortDay = new Intl.DateTimeFormat("id-ID", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Jakarta" });
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** The model's cost from millionths of a dollar, as "$0.0313". */
export function costLabel(micro: number) {
  return dollars.format(micro / 1_000_000);
}

/** Adds counts up, field by field. */
export function sumCounts(rows: readonly Counts[]): Counts {
  return rows.reduce((total, row) => Object.fromEntries((Object.keys(zero) as (keyof Counts)[]).map((key) => [key, total[key] + row[key]])) as Counts, zero);
}

function CountCells({ counts }: { counts: Counts }) {
  return <>{columns.map((column) => <td key={column.key} className="dash-gogo-number" data-label={column.label}>{number.format(counts[column.key])}</td>)}<td className="dash-gogo-number" data-label="Biaya">{costLabel(counts.costMicroUsd)}</td></>;
}

/** Per WIB day and per channel: what Gogo did, how close it came to its daily limits, and what it cost. Counts only. */
export function GogoActivity() {
  const [range, setRange] = useState<Range>(7);
  const data = useQuery(api.gogo.activity, { days: range });
  if (data === undefined) return <LoadingPanel label="Memuat aktivitas Gogo…" />;
  const names = new Map(data.channels.map((channel) => [channel.channelId, channel.channelId === "dm" ? "DM" : channel.name ? `#${channel.name}` : `Channel ${channel.channelId}`]));
  const days = [...data.days].reverse();
  const total = sumCounts(days.flatMap((day) => day.channels));
  const perChannel = data.channels.map((channel) => ({ ...channel, counts: sumCounts(days.flatMap((day) => day.channels.filter((row) => row.channelId === channel.channelId))) }))
    .sort((a, b) => b.counts.answers + b.counts.chimeIns - (a.counts.answers + a.counts.chimeIns));
  const countHeads = <>{columns.map((column) => <th key={column.key} scope="col" className="dash-gogo-number">{column.label}</th>)}<th scope="col" className="dash-gogo-number">Biaya</th></>;
  return <>
    <div className="dash-toolbar">
      <Select variant="inline" label="Rentang" value={range} onChange={setRange} options={ranges} />
    </div>
    <p className="dash-gogo-lead">Hitungan per hari WIB dari Gogo, tanpa isi pesan atau siapa yang dijawab. Tertahan: pesan yang tidak dijawab karena batas tercapai. Biaya: tagihan model dalam dolar AS.</p>
    <dl className="dash-stats dash-gogo-stats" aria-label={`Total ${range} hari`}>
      <div><dt>Jawaban</dt><dd>{number.format(total.answers)}</dd></div>
      <div><dt>Nimbrung</dt><dd>{number.format(total.chimeIns)}</dd></div>
      <div><dt>Reaksi</dt><dd>{number.format(total.reactions)}</dd></div>
      <div><dt>Biaya</dt><dd>{costLabel(total.costMicroUsd)}</dd></div>
    </dl>
    {!data.channels.length ? <div className="app-empty"><h2>Belum ada aktivitas dalam {range} hari ini.</h2><p>Hitungan muncul setelah Gogo tersambung dan mengirimnya, setiap sekitar sepuluh menit.</p></div> : <>
      <h2 className="dash-gogo-heading">Per hari</h2>
      <div className="dash-table-wrap" tabIndex={0} role="region" aria-label="Aktivitas per hari"><table className="dash-table dash-table-cards dash-gogo-numbers">
        <thead><tr><th scope="col">Hari</th>{countHeads}<th scope="col">Batas harian</th></tr></thead>
        <tbody>{days.map((day) => <tr key={day.day}>
          <th scope="row">{shortDay.format(startOfDay(day.day))}</th><CountCells counts={sumCounts(day.channels)} />
          <td className="dash-gogo-limit-cell" data-label="Batas harian">{day.limits ? <div className="dash-gogo-limits">{(Object.keys(limitLabels) as (keyof typeof limitLabels)[]).map((kind) => {
            const { used, cap } = day.limits![kind];
            return <span key={kind} data-full={(cap > 0 && used >= cap) || undefined}>{limitLabels[kind]} {number.format(used)}/{number.format(cap)}</span>;
          })}</div> : "—"}</td>
        </tr>)}</tbody>
      </table></div>
      <h2 className="dash-gogo-heading">Per channel</h2>
      <div className="dash-table-wrap" tabIndex={0} role="region" aria-label="Aktivitas per channel"><table className="dash-table dash-table-cards dash-gogo-numbers">
        <thead><tr><th scope="col">Channel</th>{countHeads}</tr></thead>
        <tbody>{perChannel.map((channel) => <tr key={channel.channelId}><th scope="row">{names.get(channel.channelId)}</th><CountCells counts={channel.counts} /></tr>)}</tbody>
      </table></div>
    </>}
  </>;
}
