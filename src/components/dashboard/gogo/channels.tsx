"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import { readableError } from "@/lib/draft-session";
import { channelFilterLabels, channelFilters, isPaused, livelinessLabels, livelinessLevels, type ChannelFilter, type Liveliness } from "@/lib/gogo";
import { dateLabel, LoadingPanel } from "../../appreciation/shared";
import { Select } from "../../select";
import { ConfirmDialog, Pagination, useKeptResult } from "../data-table";
import { ListEmpty, ListSearch, StateTabs, useListParams, useServerPage } from "../list-tools";
import { useNow } from "../shared";

type Channel = FunctionReturnType<typeof api.gogo.channels>["rows"][number];
type Pause = "off" | "hour" | "day" | "week" | "on" | "keep";
const hour = 3_600_000;
const pauseLengths: Partial<Record<Pause, number>> = { hour, day: 24 * hour, week: 7 * 24 * hour };
const pauseLabels: Record<Exclude<Pause, "keep">, string> = { off: "Tidak dijeda", hour: "Jeda 1 jam", day: "Jeda 1 hari", week: "Jeda 1 minggu", on: "Jeda sampai dilanjutkan" };
const spec = { show: channelFilters };
const emptyTabs: Record<Exclude<ChannelFilter, "all">, [string, string]> = {
  read: ["Gogo belum membaca channel mana pun.", "Centang Baca di tab Semua untuk channel yang boleh dibaca Gogo."],
  unread: ["Gogo membaca setiap channel.", "Channel yang tidak dicentang Baca muncul di sini."],
  paused: ["Tidak ada channel yang dijeda.", "Channel yang dijeda muncul di sini sampai jedanya selesai."],
};

/** The pause as the row's select shows it: off, until resumed, or the end it already has. */
function pauseValue(channel: Channel, now: number): Pause {
  if (!isPaused(channel, now)) return "off";
  return channel.pausedUntil === null ? "on" : "keep";
}

/** One channel: each change saves at once, with the row's other settings. */
function ChannelRow({ channel, configured, onChange }: { channel: Channel; configured: boolean; onChange: () => void }) {
  const save = useMutation(api.gogo.saveChannel);
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pause = pauseValue(channel, now);
  async function change(next: Partial<Pick<Channel, "reads" | "chimes" | "liveliness">> & { pause?: Pause }) {
    onChange();
    setBusy(true); setError("");
    const chosen = next.pause ?? pause;
    const paused = chosen !== "off";
    const pausedUntil = chosen === "keep" ? channel.pausedUntil : chosen === "on" || chosen === "off" ? null : Date.now() + pauseLengths[chosen]!;
    try {
      await save({ channelId: channel.channelId, reads: next.reads ?? channel.reads, chimes: next.chimes ?? channel.chimes, liveliness: next.liveliness ?? channel.liveliness, paused, pausedUntil });
    } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  const name = `#${channel.name}`;
  const pauseOptions = [
    ...(pause === "keep" ? [{ value: "keep" as Pause, label: `Dijeda sampai ${dateLabel(channel.pausedUntil!)}` }] : []),
    ...(Object.keys(pauseLabels) as Exclude<Pause, "keep">[]).map((value) => ({ value: value as Pause, label: pauseLabels[value] })),
  ];
  return <tr aria-busy={busy || undefined} data-paused={pause !== "off" || undefined}>
    <td><strong>{name}</strong>{channel.category && <small className="app-small dash-support-clock">{channel.category}</small>}
      {!configured && <small className="app-small dash-support-clock">{channel.envChat ? "Dibaca menurut env" : "Tidak ada di env"}</small>}
      {error && <span className="field-error" role="alert">{error}</span>}</td>
    <td><label className="dash-gogo-check"><input type="checkbox" aria-label={`Baca ${name}`} checked={channel.reads} disabled={busy} onChange={(event) => void change({ reads: event.target.checked })} /><span aria-hidden="true">Baca</span></label></td>
    <td><label className="dash-gogo-check"><input type="checkbox" aria-label={`Ikut nimbrung di ${name}`} checked={channel.reads && channel.chimes} disabled={busy || !channel.reads} onChange={(event) => void change({ chimes: event.target.checked })} /><span aria-hidden="true">Ikut nimbrung</span></label></td>
    <td><Select variant="inline" className="dash-gogo-cell-select" label={`Keramaian ${name}`} value={channel.liveliness} disabled={busy || !channel.reads}
      onChange={(liveliness: Liveliness) => void change({ liveliness })} options={livelinessLevels.map((level) => ({ value: level, label: livelinessLabels[level] }))} /></td>
    <td><Select variant="inline" className="dash-gogo-cell-select" label={`Jeda ${name}`} value={pause} disabled={busy}
      onChange={(next: Pause) => { if (next !== pause) void change({ pause: next }); }} options={pauseOptions} /></td>
  </tr>;
}

/**
 * Where Gogo reads and chimes in, how lively it is, and pauses, per channel. Until staff save one, the env decides. A
 * page of channels at a time (#787), by tab with counts and found by name or category (#685), all in the URL. A channel
 * changed while a tab or search is on stays in its place until that changes, so the rows don't shift under the pointer:
 * the page sends those channels with the query, which keeps them on the tab.
 */
export function GogoChannels() {
  const list = useListParams(spec);
  const { search, filters: { show }, page, pageSize } = list.state;
  const minute = Math.floor(useNow() / 60_000) * 60_000;
  const where = `${search}|${show}`;
  const [kept, setKept] = useState({ where, ids: [] as string[] });
  if (kept.where !== where) setKept({ where, ids: [] });
  const keepIds = kept.where === where ? kept.ids : [];
  const { data, reloading } = useKeptResult(useQuery(api.gogo.channels, { search, show, keep: keepIds, now: minute, page, pageSize }));
  useServerPage(list, data && !reloading ? data.page : undefined);
  const reset = useMutation(api.gogo.resetChannels);
  const [resetting, setResetting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const top = useRef<HTMLDivElement>(null);
  if (data === undefined) return <LoadingPanel label="Memuat channel…" />;
  const keep = (id: string) => setKept((current) => (current.ids.includes(id) ? current : { ...current, ids: [...current.ids, id] }));
  async function confirmReset() {
    setBusy(true); setError("");
    try { await reset({}); setResetting(false); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  return <>
    <div className="dash-gogo-mode app-panel" data-configured={data.configured}>
      {data.configured
        ? <><p><strong>Pengaturan di sini yang menentukan.</strong> Gogo membaca, menjawab, dan belajar hanya di channel yang dicentang Baca, dan ikut nimbrung hanya di yang dicentang Ikut nimbrung. Channel baru tidak dibaca sampai dicentang.</p>
          <button type="button" className="button button-quiet" onClick={() => { setError(""); setResetting(true); }}>Kembali ke env</button></>
        : <p><strong>Belum diatur di sini.</strong> CHAT_CHANNEL_IDS di server Gogo yang menentukan channel yang dibaca, seperti tertera. Mengubah satu channel membuat pengaturan di sini berlaku untuk semua channel.</p>}
    </div>
    <p className="dash-gogo-lead">Keramaian: Kalem tidak ikut nimbrung dan jarang memberi reaksi, Biasa seperti sekarang, Ramai lebih sering nimbrung dan memberi reaksi. Channel yang dijeda tidak dijawab, tidak dinimbrungi, dan tidak dipelajari.</p>
    {!data.all ? <ListEmpty title="Gogo belum melaporkan channel server.">Channel publik server muncul di sini setelah Gogo tersambung.</ListEmpty> : <>
      <div className="dash-toolbar dash-review-toolbar" role="search" aria-label="Cari channel">
        <ListSearch id="gogo-channel-search" label="Cari channel atau kategori" value={list.input} onChange={list.setInput} />
      </div>
      <StateTabs label="Channel yang ditampilkan" value={show} onChange={(value) => list.filter("show", value)}
        tabs={channelFilters.map((value) => ({ value, label: channelFilterLabels[value], count: data.counts[value] }))} />
      {!data.total ? (search || show === "all"
        ? <ListEmpty title="Tidak ada channel yang cocok." onReset={list.reset}>Tidak ada channel atau kategori yang cocok dengan “{search}”{show !== "all" && ` di tab “${channelFilterLabels[show]}”`}.</ListEmpty>
        : <ListEmpty title={emptyTabs[show][0]}>{emptyTabs[show][1]}</ListEmpty>)
        : <>
          <div ref={top} className="dash-table-wrap" tabIndex={0} role="region" aria-label="Channel Gogo"><table className="dash-table dash-gogo-table dash-gogo-channels" aria-busy={reloading}>
            <thead><tr><th scope="col">Channel</th><th scope="col">Baca</th><th scope="col">Nimbrung</th><th scope="col">Keramaian</th><th scope="col">Jeda</th></tr></thead>
            <tbody>{data.rows.map((channel) => <ChannelRow key={channel.channelId} channel={channel} configured={data.configured} onChange={() => keep(channel.channelId)} />)}</tbody>
          </table></div>
          <Pagination label="Halaman channel" noun="channel" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
            onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
        </>}
    </>}
    <ConfirmDialog open={resetting} title="Kembali ke env?" busy={busy} error={error} confirmLabel="Kembali ke env"
      message="Gogo kembali membaca channel di CHAT_CHANNEL_IDS saat tersambung berikutnya. Pengaturan keramaian dan jeda di sini dikosongkan."
      onConfirm={() => void confirmReset()} onClose={() => setResetting(false)} />
  </>;
}
