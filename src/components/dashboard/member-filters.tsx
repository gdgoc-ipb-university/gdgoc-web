"use client";

import { useState, type ReactNode } from "react";
import { Button } from "react-aria-components/Button";
import { Checkbox, CheckboxGroup, Label } from "react-aria-components/CheckboxGroup";
import { Radio, RadioGroup } from "react-aria-components/RadioGroup";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { divisions } from "@/lib/onboarding";
import { activeFilterCount, communityLabels, DEFAULT_SORT, memberCommunity, NO_ROLE, noFilters, OWNER_ROLE, readsEveryMember, statusLabels, tagLabels, type MemberFilters } from "@/lib/member-table";
import { PixelIcon } from "../pixel-icons";
import { DashboardDialog, DialogContent, DialogFooter } from "./data-table";
import { useLoadedQuery } from "./loaded-query";

type Stats = FunctionReturnType<typeof api.dashboard.stats>;
const count = new Intl.NumberFormat("id-ID");

/** The Filter button: its badge counts the facets in use. */
export function FilterButton({ active, onPress }: { active: number; onPress: () => void }) {
  return <button type="button" className="dash-tool-button dash-filter-button" data-active={active > 0} onClick={onPress} aria-label={active ? `Filter, ${active} aktif` : "Filter"}>
    <PixelIcon name="filter" size={18} />Filter{active > 0 && <span className="dash-filter-badge" aria-hidden="true">{active}</span>}
  </button>;
}

const roleLabels: Record<string, string> = { [OWNER_ROLE]: "Pemilik", [NO_ROLE]: "Tanpa peran" };

/**
 * Each facet that narrows the list, in words, with what clears it. Roles are named from `roles` (`dashboard.stats`); one
 * not there, deleted or not loaded yet, is counted instead: "2 peran", or "1 peran lain" after the named ones.
 */
export function filterChips(filters: MemberFilters, roles: readonly { id: string; name: string }[] = []) {
  const chips: { key: string; label: string; clear: Partial<MemberFilters> }[] = [];
  if (filters.roles.length) {
    const named = filters.roles.map((value) => roleLabels[value] ?? roles.find((role) => role.id === value)?.name).filter((name) => name !== undefined);
    const other = filters.roles.length - named.length;
    chips.push({ key: "roles", label: `Peran: ${[...named, ...other ? [`${other} peran${named.length ? " lain" : ""}`] : []].join(", ")}`, clear: { roles: [] } });
  }
  if (filters.community.length) chips.push({ key: "community", label: `Komunitas: ${filters.community.map((value) => communityLabels[value]).join(", ")}`, clear: { community: [] } });
  if (filters.divisions.length) chips.push({ key: "divisions", label: `Divisi: ${filters.divisions.join(", ")}`, clear: { divisions: [] } });
  if (filters.status !== "all") chips.push({ key: "status", label: `Status: ${statusLabels[filters.status]}`, clear: { status: "all" } });
  if (filters.tag !== "all") chips.push({ key: "tag", label: `Peran: ${tagLabels[filters.tag].toLowerCase()}`, clear: { tag: "all" } });
  if (filters.league) chips.push({ key: "league", label: "Lewat Tech League", clear: { league: false } });
  return chips;
}

/** One removable chip per facet in use, then "Hapus semua". */
export function ActiveFilters({ filters, roles, onChange }: { filters: MemberFilters; roles?: Stats["roles"]; onChange: (filters: MemberFilters) => void }) {
  const chips = filterChips(filters, roles);
  if (!chips.length) return null;
  return <ul className="dash-chips" aria-label="Filter aktif">
    {chips.map((chip) => <li key={chip.key} className="dash-chip"><span>{chip.label}</span>
      <button type="button" aria-label={`Hapus filter ${chip.label}`} onClick={() => onChange({ ...filters, ...chip.clear })}><PixelIcon name="close" size={18} /></button>
    </li>)}
    {chips.length > 1 && <li><button type="button" className="text-button dash-chips-clear" onClick={() => onChange(noFilters)}>Hapus semua</button></li>}
  </ul>;
}

/**
 * The members filter in a dialog: choices stay a draft until "Tampilkan", which shows how many members match first.
 * Counts beside each option are for all members, not narrowed by the other choices.
 */
export function MemberFilterDialog({ open, onClose, value, search, stats, onApply }: {
  open: boolean; onClose: () => void; value: MemberFilters; search: string; stats: Stats | undefined; onApply: (filters: MemberFilters) => void;
}) {
  return <DashboardDialog open={open} onClose={onClose} title="Filter anggota" wide>
    {open && <FilterForm initial={value} search={search} stats={stats} onCancel={onClose} onApply={(filters) => { onApply(filters); onClose(); }} />}
  </DashboardDialog>;
}

function FilterForm({ initial, search, stats, onCancel, onApply }: { initial: MemberFilters; search: string; stats: Stats | undefined; onCancel: () => void; onApply: (filters: MemberFilters) => void }) {
  const [draft, setDraft] = useState(initial);
  const set = (next: Partial<MemberFilters>) => setDraft((current) => ({ ...current, ...next }));
  // The count for a filter reads every member, so it is loaded once per change of the draft instead of re-read on each
  // profile write while the dialog is open (#471).
  const previewArgs = { search, filters: draft, page: 1, pageSize: 1 };
  const whole = readsEveryMember({ search, filters: draft, sort: DEFAULT_SORT });
  const live = useQuery(api.dashboard.members, whole ? "skip" : previewArgs);
  const loaded = useLoadedQuery(api.dashboard.members, whole ? previewArgs : "skip");
  const preview = whole ? loaded : live;
  const total = preview?.total;
  const counts = stats && {
    community: { member: stats.members - stats.core - stats.bod, core: stats.core, bod: stats.bod },
    status: { all: stats.members, active: stats.members - stats.deactivated, deactivated: stats.deactivated },
    tag: { all: stats.core + stats.bod, confirmed: stats.core + stats.bod - stats.unconfirmed, unconfirmed: stats.unconfirmed },
    league: { all: stats.members, only: stats.league },
  };
  return <form className="dash-dialog-form" data-read onSubmit={(event) => { event.preventDefault(); onApply(draft); }}>
    <DialogContent>
      <div className="dash-filter-groups">
        <MultiGroup label="Peran" hint="Yang diberikan langsung. Peran otomatis mengikuti peran komunitas, divisi, dan konfirmasinya." value={draft.roles} onChange={(roles) => set({ roles })}
          options={[
            { value: OWNER_ROLE, label: roleLabels[OWNER_ROLE], count: stats?.owners },
            ...(stats?.roles ?? []).map((role) => ({ value: role.id as string, label: role.name, count: role.members })),
            { value: NO_ROLE, label: roleLabels[NO_ROLE], count: stats && stats.members - stats.owners - stats.withRoles },
          ]} />
        <MultiGroup label="Peran komunitas" value={draft.community} onChange={(community) => set({ community: community as MemberFilters["community"] })}
          options={memberCommunity.map((value) => ({ value, label: communityLabels[value], count: counts?.community[value] }))} />
        <MultiGroup label="Divisi" hint="Untuk Core Team dan BoD." value={draft.divisions} onChange={(selected) => set({ divisions: selected })}
          options={divisions.map((value) => ({ value, label: value, count: stats?.divisions[value] }))} />
        <SingleGroup label="Status akun" value={draft.status} onChange={(status) => set({ status })} options={(["all", "active", "deactivated"] as const).map((value) => ({ value, label: statusLabels[value], count: counts?.status[value] }))} />
        <SingleGroup label="Konfirmasi peran komunitas" hint="Core Team yang dulu dipilih member sendiri perlu dikonfirmasi staf." value={draft.tag} onChange={(tag) => set({ tag })}
          options={(["all", "confirmed", "unconfirmed"] as const).map((value) => ({ value, label: tagLabels[value], count: counts?.tag[value] }))} />
        <SingleGroup label="Asal pendaftaran" hint="Member yang menyelesaikan perkenalan lewat pendaftaran Tech League." value={draft.league ? "only" : "all"}
          onChange={(value) => set({ league: value === "only" })} options={[{ value: "all", label: "Semua", count: counts?.league.all }, { value: "only", label: "Lewat Tech League", count: counts?.league.only }]} />
      </div>
    </DialogContent>
    <DialogFooter>
      <button type="button" className="text-button" disabled={!activeFilterCount(draft)} onClick={() => setDraft(noFilters)}>Atur ulang</button>
      <span className="dash-dialog-spacer" />
      <Button className="dash-dialog-button" onPress={onCancel}>Batal</Button>
      <Button type="submit" className="dash-dialog-button" data-primary>{total === undefined ? "Tampilkan" : total ? `Tampilkan ${count.format(total)} anggota` : "Tidak ada yang cocok"}</Button>
    </DialogFooter>
  </form>;
}

type Option<V extends string> = { value: V; label: string; count?: number };

function GroupLabel({ label, hint }: { label: string; hint?: string }) {
  return <Label className="dash-filter-label">{label}{hint && <small>{hint}</small>}</Label>;
}

/** Several choices in one group (OR): a square that takes a check. */
function MultiGroup({ label, hint, value, onChange, options }: { label: string; hint?: string; value: string[]; onChange: (value: string[]) => void; options: Option<string>[] }) {
  return <CheckboxGroup className="dash-filter-group" value={value} onChange={onChange}>
    <GroupLabel label={label} hint={hint} />
    <div className="dash-filter-options">{options.map((option) => <Checkbox key={option.value} value={option.value} className="dash-option">
      {({ isSelected }) => <OptionBody mark="check" selected={isSelected} label={option.label} count={option.count} />}
    </Checkbox>)}</div>
  </CheckboxGroup>;
}

/** One choice in a group: the same chip, with a filled square instead of a check. */
export function SingleGroup<V extends string>({ label, hint, value, onChange, options }: { label: string; hint?: string; value: V; onChange: (value: V) => void; options: Option<V>[] }) {
  return <RadioGroup className="dash-filter-group" value={value} onChange={(next) => onChange(next as V)} orientation="horizontal">
    <GroupLabel label={label} hint={hint} />
    <div className="dash-filter-options">{options.map((option) => <Radio key={option.value} value={option.value} className="dash-option">
      {({ isSelected }) => <OptionBody mark="dot" selected={isSelected} label={option.label} count={option.count} />}
    </Radio>)}</div>
  </RadioGroup>;
}

function OptionBody({ mark, selected, label, count: total }: { mark: "check" | "dot"; selected: boolean; label: ReactNode; count?: number }) {
  return <>
    <span className="dash-option-mark" data-mark={mark} aria-hidden="true">{selected && mark === "check" && <PixelIcon name="check" size={16} />}</span>
    <span>{label}</span>
    {total !== undefined && <span className="dash-filter-count">{count.format(total)}</span>}
  </>;
}
