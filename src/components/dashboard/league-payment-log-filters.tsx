"use client";

import { useState } from "react";
import { logDays, logKindLabels, logKinds, logMethodLabel, logMethods, logTracks, logWaveLabel, logWaves, type LogFilters } from "gdgoc-api/packages/shared/src/lib/league-payment-log";
import { trackName } from "gdgoc-api/packages/shared/src/lib/league-team";
import { DashboardDialog, DialogContent, DialogFooter } from "./data-table";
import type { ListChip } from "./list-tools";
import { SingleGroup } from "./member-filters";

// The payment log's filter dialog (#838): what happened, how it was paid, wave, category and WIB dates, shared by its
// two views, and the chips that show and clear them.

export type DialogFilters = Pick<LogFilters, "kind" | "method" | "wave" | "track" | "from" | "to">;
export const noDialogFilters: DialogFilters = { kind: "all", method: "all", wave: "all", track: "all", from: "", to: "" };

const dayLabel = (day: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" }).format(Date.parse(`${day}T12:00:00+07:00`));
const dateRangeLabel = (from: string, to: string) => from && to ? (from === to ? dayLabel(from) : `${dayLabel(from)} sampai ${dayLabel(to)}`) : from ? `sejak ${dayLabel(from)}` : `sampai ${dayLabel(to)}`;

/** The filters in the dialog, one chip each. Status, "Hanya masalah" and the search have their own controls. */
export function dialogChips(filters: DialogFilters, onClear: (clear: Partial<DialogFilters>) => void): ListChip[] {
  const chips: ListChip[] = [];
  const add = (key: string, label: string, clear: Partial<DialogFilters>) => chips.push({ key, label, onClear: () => onClear(clear) });
  if (filters.kind !== "all") add("kind", `Kejadian: ${logKindLabels[filters.kind]}`, { kind: "all" });
  if (filters.method !== "all") add("method", `Cara bayar: ${logMethodLabel(filters.method)}`, { method: "all" });
  if (filters.wave !== "all") add("wave", logWaveLabel(filters.wave), { wave: "all" });
  if (filters.track !== "all") add("track", `Kategori: ${trackName(filters.track)}`, { track: "all" });
  if (filters.from || filters.to) add("dates", `Tanggal: ${dateRangeLabel(filters.from, filters.to)}`, { from: "", to: "" });
  return chips;
}

/** What happened, how it was paid, wave, category and dates, as a draft until "Terapkan". */
export function LogFilterDialog({ open, value, onClose, onApply }: { open: boolean; value: DialogFilters; onClose: () => void; onApply: (filters: DialogFilters) => void }) {
  return <DashboardDialog open={open} onClose={onClose} title="Filter log pembayaran" wide>
    {open && <LogFilterForm initial={value} onCancel={onClose} onApply={onApply} />}
  </DashboardDialog>;
}

function LogFilterForm({ initial, onCancel, onApply }: { initial: DialogFilters; onCancel: () => void; onApply: (filters: DialogFilters) => void }) {
  const [draft, setDraft] = useState(initial);
  const set = (next: Partial<DialogFilters>) => setDraft((current) => ({ ...current, ...next }));
  const [first, last] = [logDays[1], logDays[logDays.length - 1]];
  const changed = Object.entries(noDialogFilters).some(([key, empty]) => draft[key as keyof DialogFilters] !== empty);
  return <form className="dash-dialog-form" onSubmit={(event) => { event.preventDefault(); onApply(draft); }}>
    <DialogContent>
      <div className="dash-filter-groups">
        <SingleGroup label="Kejadian" value={draft.kind} onChange={(kind) => set({ kind })}
          options={[{ value: "all" as const, label: "Semua" }, ...logKinds.map((kind) => ({ value: kind, label: logKindLabels[kind] }))]} />
        <SingleGroup label="Cara bayar" hint="Kejadian dari percobaan yang dibayar dengan cara ini." value={draft.method} onChange={(method) => set({ method })}
          options={logMethods.map((method) => ({ value: method, label: logMethodLabel(method) }))} />
        <SingleGroup label="Gelombang" value={draft.wave} onChange={(wave) => set({ wave })} options={logWaves.map((wave) => ({ value: wave, label: wave === "all" ? "Semua" : logWaveLabel(wave) }))} />
        <SingleGroup label="Kategori" value={draft.track} onChange={(track) => set({ track })}
          options={logTracks.map((track) => ({ value: track, label: track === "all" ? "Semua" : trackName(track) }))} />
        <fieldset className="dash-log-dates">
          <legend className="dash-filter-label">Tanggal<small>Hari WIB. Kosongkan salah satunya untuk rentang terbuka.</small></legend>
          <div className="app-field-grid">
            <div className="app-field"><label htmlFor="league-log-from">Dari</label>
              <input id="league-log-from" type="date" min={first} max={last} value={draft.from} onChange={(event) => set({ from: event.target.value })} /></div>
            <div className="app-field"><label htmlFor="league-log-to">Sampai</label>
              <input id="league-log-to" type="date" min={first} max={last} value={draft.to} onChange={(event) => set({ to: event.target.value })} /></div>
          </div>
        </fieldset>
      </div>
    </DialogContent>
    <DialogFooter>
      <button type="button" className="text-button" disabled={!changed} onClick={() => setDraft(noDialogFilters)}>Atur ulang</button>
      <span className="dash-dialog-spacer" />
      <button type="button" className="dash-dialog-button" onClick={onCancel}>Batal</button>
      <button type="submit" className="dash-dialog-button" data-primary>Terapkan</button>
    </DialogFooter>
  </form>;
}
