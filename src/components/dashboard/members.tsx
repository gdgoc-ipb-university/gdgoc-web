"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { Header, Menu, MenuItem, MenuSection, MenuTrigger, Popover, Separator, Text } from "react-aria-components/Menu";
import { useConvex, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { roleLabels } from "@/lib/assignment";
import { divisions, memberTagLabel, memberTypeLabels, type MemberType } from "@/lib/onboarding";
import { instagramChangedLabel } from "@/lib/profile-edit";
import { readableError } from "@/lib/draft-session";
import { membersCsv, membersFileName, type MemberExportRow } from "@/lib/member-export";
import { activeFilterCount, DEFAULT_PAGE_SIZE as defaultPageSize, DEFAULT_SORT as defaultSort, listQueryString, noFilters, readListState, readsEveryMember, type MemberFilters, type MemberListState, type MemberSort } from "@/lib/member-table";
import { PixelIcon, type PixelIconName } from "../pixel-icons";
import { Select } from "../select";
import { LoadingPanel, dateLabel } from "../appreciation/shared";
import { NoAccess } from "./no-access";
import { MemberAvatar } from "../member-avatar";
import { ConfirmDialog, DashboardDialog, DialogContent, DialogFooter, IconLink, Pagination, SortHeader, useKeptResult } from "./data-table";
import { ActiveFilters, FilterButton, MemberFilterDialog } from "./member-filters";
import { usePickedMembers } from "./picked-members";
import { MemberOprec } from "./member-oprec";
import { PICKED_PARAM } from "@/lib/card-print";
import { can, useDashboardViewer, type DashboardViewer } from "./viewer";
import { LoadedQueryScope, useLoadedQuery, useReloadLoaded } from "./loaded-query";

type Row = FunctionReturnType<typeof api.dashboard.members>["rows"][number];

export const memberPath = (ownerId: string) => `/dashboard/anggota/${encodeURIComponent(ownerId)}`;

// The list's query string, kept for the session so "Semua anggota" on a member's page returns to the same page and filter.
const LIST_KEY = "dashboard:anggota:list";
const readListKey = () => { try { return sessionStorage.getItem(LIST_KEY) ?? ""; } catch { return ""; } };
const noStore = () => () => {};
/** Where "Semua anggota" goes: the members list as the viewer last left it in this tab. */
export function useMembersListHref() {
  return `/dashboard/anggota${useSyncExternalStore(noStore, readListKey, () => "")}`;
}

export function MembersPage() {
  const viewer = useDashboardViewer();
  if (!can(viewer, "members.view")) return <NoAccess permission="members.view" />;
  return <LoadedQueryScope><Members viewer={viewer} /></LoadedQueryScope>;
}

function Members({ viewer }: { viewer: DashboardViewer }) {
  const pathname = usePathname();
  const state = readListState(useSearchParams());
  const tableRef = useRef<HTMLDivElement>(null);
  // The URL is the list state: back and forward move between pages and filters, and a reload keeps them.
  function go(next: Partial<MemberListState>, how: "push" | "replace" = "push") {
    const url = `${pathname}${listQueryString({ ...state, ...next })}`;
    if (how === "push") window.history.pushState(null, "", url); else window.history.replaceState(null, "", url);
  }
  function turnPage(page: number) {
    go({ page });
    const top = tableRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) tableRef.current?.scrollIntoView({ block: "start", behavior: document.documentElement.dataset.motion === "on" ? "smooth" : "auto" });
  }

  // Typing waits 300 ms before it searches, and replaces the history entry rather than adding one per keystroke.
  const [input, setInput] = useState(state.search);
  const [urlSearch, setUrlSearch] = useState(state.search);
  if (urlSearch !== state.search) { setUrlSearch(state.search); if (input.trim() !== state.search) setInput(state.search); }
  const searchUrl = input.trim() !== state.search ? `${pathname}${listQueryString({ ...state, search: input.trim(), page: 1 })}` : null;
  useEffect(() => {
    if (!searchUrl) return;
    const timer = setTimeout(() => window.history.replaceState(null, "", searchUrl), 300);
    return () => clearTimeout(timer);
  }, [searchUrl]);

  const stats = useQuery(api.dashboard.stats);
  // Filtered and name-sorted views read every member, so they load once (and again on return to the tab or after a
  // change from here) instead of re-reading every member on each profile write (#471).
  const listArgs = { search: state.search, filters: state.filters, sort: state.sort, page: state.page, pageSize: state.pageSize };
  const whole = readsEveryMember(state);
  const live = useQuery(api.dashboard.members, whole ? "skip" : listArgs);
  const loaded = useLoadedQuery(api.dashboard.members, whole ? listArgs : "skip");
  const { data, reloading } = useKeptResult(whole ? loaded : live);
  // The server pulls a page past the end back to the last one (e.g. after a deactivation emptied it); the URL follows.
  const pageUrl = data && !reloading && data.page !== state.page ? `${pathname}${listQueryString({ ...state, page: data.page })}` : null;
  useEffect(() => { if (pageUrl) window.history.replaceState(null, "", pageUrl); }, [pageUrl]);
  const listQuery = listQueryString(state);
  useEffect(() => { try { sessionStorage.setItem(LIST_KEY, listQuery); } catch { /* storage blocked: the link falls back to page 1 */ } }, [listQuery]);

  const [filtering, setFiltering] = useState(false);
  // Picking members to print (#159): a tick per row, kept for the tab, and a bar to print them.
  const router = useRouter();
  const [picked, setPicked] = usePickedMembers();
  const [picking, setPicking] = useState(false);
  const selecting = picking || picked.length > 0;
  const printHref = `/dashboard/anggota/cetak${listQueryString({ ...state, page: 1, pageSize: defaultPageSize, sort: defaultSort })}`;
  const filtered = activeFilterCount(state.filters) > 0;
  const applyFilters = (filters: MemberFilters) => go({ filters, page: 1 });

  const sortBy = (column: "name" | "joined") => {
    const next: MemberSort = column === "name" ? (state.sort === "name-asc" ? "name-desc" : "name-asc") : (state.sort === "joined-desc" ? "joined-asc" : "joined-desc");
    go({ sort: next, page: 1 });
  };
  const direction = (column: "name" | "joined") => state.sort.startsWith(column) ? (state.sort.endsWith("asc") ? "ascending" as const : "descending" as const) : undefined;

  return <>
    <div className="dash-intro dash-intro-action"><div><p className="eyebrow">ADMIN · ANGGOTA</p><h1>Anggota.</h1>
      <p>Member yang sudah menyelesaikan perkenalan. {viewer.role === "owner" ? "Sebagai pemilik, kamu bisa menjadikan member sebagai admin atau peninjau apresiasi." : "Pemilik dapat mengubah peran admin dan peninjau apresiasi."} Member nonaktif tidak bisa membuka tugas. Pemilik diatur lewat konfigurasi server.</p></div>
      {(can(viewer, "accessLog.view") || can(viewer, "members.export")) && <OwnerTools log={can(viewer, "accessLog.view")} csv={can(viewer, "members.export")} />}
    </div>
    <MemberOprec owner={can(viewer, "members.oprec")} />
    <DiscordRoleHealth />

    <div className="dash-toolbar" role="search" aria-label="Cari dan saring anggota">
      <div className="dash-search-control"><PixelIcon name="search" size={18} />
        <input id="member-search" type="search" aria-label="Cari nama anggota" value={input} onChange={(event) => setInput(event.target.value)} placeholder="Cari nama anggota" autoComplete="off" />
      </div>
      <FilterButton active={activeFilterCount(state.filters)} onPress={() => setFiltering(true)} />
      <PrintMenu matching={data?.total} onAll={() => router.push(printHref)} onPick={() => setPicking(true)} />
    </div>
    <ActiveFilters filters={state.filters} onChange={applyFilters} />
    <MemberFilterDialog open={filtering} onClose={() => setFiltering(false)} value={state.filters} search={state.search} stats={stats} onApply={applyFilters} />

    {!data ? <LoadingPanel label="Memuat anggota…" /> : !data.total ? <div className="app-empty"><h2>Tidak ada anggota di sini.</h2><p>{state.search ? `Tidak ada nama yang cocok dengan “${state.search}”${filtered ? " dengan filter ini" : ""}.` : "Belum ada anggota yang cocok dengan filter ini."}</p>
      {(state.search || filtered) && <button type="button" className="button button-quiet" onClick={() => { setInput(""); go({ search: "", filters: noFilters, page: 1 }); }}>Hapus pencarian dan filter</button>}</div>
      : <>
        {selecting && <PickBar picked={picked} rows={data.rows} onChange={setPicked} onDone={() => { setPicked([]); setPicking(false); }} onPrint={() => router.push(`/dashboard/anggota/cetak?${PICKED_PARAM}=1`)} />}
        <div ref={tableRef} className="dash-table-wrap" role="region" aria-labelledby="members-caption" tabIndex={0}>
          <table className="dash-table" aria-busy={reloading}>
            <caption id="members-caption" className="sr-only">Daftar anggota, halaman {data.page} dari {data.pageCount}</caption>
            <thead><tr>
              <SortHeader label="Anggota" direction={direction("name")} onSort={() => sortBy("name")} />
              <th scope="col">Sekolah/kampus</th>
              <th scope="col">Akses &amp; status</th>
              <th scope="col">Komunitas</th>
              <SortHeader label="Bergabung" direction={direction("joined")} onSort={() => sortBy("joined")} />
              <th scope="col" className="dash-table-actions"><span className="sr-only">Aksi</span></th>
            </tr></thead>
            <tbody>{data.rows.map((row) => <MemberTableRow key={row.ownerId} row={row} viewer={viewer}
              pick={selecting ? { checked: picked.includes(row.ownerId), onChange: (checked) => setPicked(checked ? [...picked, row.ownerId] : picked.filter((id) => id !== row.ownerId)) } : undefined} />)}</tbody>
          </table>
        </div>
        <Pagination label="Halaman anggota" noun="anggota" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
          onPage={turnPage} onPageSize={(pageSize) => go({ pageSize, page: 1 })} />
      </>}
  </>;
}

const dayLabel = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" });

function MemberTableRow({ row, viewer, pick }: { row: Row; viewer: DashboardViewer; pick?: { checked: boolean; onChange: (checked: boolean) => void } }) {
  const self = row.ownerId === viewer.id;
  return <tr data-active={row.active} data-picked={pick?.checked || undefined}>
    <th scope="row" className="dash-table-member"><div className="dash-table-person">
      {pick && <input type="checkbox" className="dash-pick" checked={pick.checked} onChange={(event) => pick.onChange(event.target.checked)} aria-label={`Pilih ${row.fullName} untuk dicetak`} />}
      <MemberAvatar name={row.fullName} photo={row.photo} size={34} />
      <span><span><Link href={memberPath(row.ownerId)}>{row.fullName}</Link>{self && <span className="app-small"> (kamu)</span>}</span><small title={row.email}>{row.email}</small><DiscordHandle discord={row.discord} /><InstagramChanged at={row.instagramChangedAt} /></span>
    </div></th>
    <td><span className="dash-table-stack">{row.campus || "—"}{row.studyProgram && <small>{row.studyProgram}</small>}</span></td>
    <td><span className="dash-badges"><AccessBadges row={row} />{!row.active && <ActiveBadge active={false} />}</span></td>
    <td><CommunityBadge row={row} /></td>
    <td className="dash-table-date"><time dateTime={new Date(row.joinedAt).toISOString()} title={dateLabel(row.joinedAt)}>{dayLabel.format(row.joinedAt)}</time></td>
    <td className="dash-table-actions"><div className="dash-row-actions">
      <IconLink icon="eye" label={`Lihat detail ${row.fullName}`} href={memberPath(row.ownerId)} />
      <MemberActions row={row} viewer={viewer} />
    </div></td>
  </tr>;
}

/**
 * A notice for staff while Discord role syncs fail (#243): the members whose last sync failed or is being retried, the
 * removals Discord keeps refusing, or why the sync is off. Nothing while all is well or the sync isn't set up.
 */
function DiscordRoleHealth() {
  const health = useQuery(api.discordRoles.health);
  if (!health) return null;
  if (!health.configured) return health.problem ? <p className="app-notice">Sinkronisasi peran Discord mati. {health.problem}</p> : null;
  if (!health.failing && !health.removals) return null;
  const more = health.failing - health.failingMembers.length;
  return <div className="app-notice">
    {health.failing > 0 && <p>Peran Discord {health.failing} anggota belum tersinkron:{" "}
      {health.failingMembers.map((member, index) => <span key={member.ownerId}>{index > 0 && ", "}<Link href={memberPath(member.ownerId)}>{member.name}</Link></span>)}
      {more > 0 && ` dan ${more} lainnya`}. Alasannya ada di halaman masing-masing.</p>}
    {health.removals > 0 && <p>Peran yang diatur website belum tercabut dari {health.removals} akun Discord yang sudah diputus atau dihapus. {health.removalError}</p>}
    <p>Website mencoba lagi sendiri, dan menyinkronkan semua anggota setiap hari pukul 04.07 WIB.</p>
  </div>;
}

export function AccessBadges({ row }: { row: Pick<Row, "role" | "reviewer" | "reviewsByTag" | "techSupportHandler" | "techSupportByTag" | "leagueDocumentReviewer" | "gogoModerator"> }) {
  return <span className="dash-badges"><span className="dash-role" data-role={row.role}>{roleLabels[row.role]}</span>
    {(row.reviewer || row.reviewsByTag) && row.role === "member" && <span className="dash-role" data-role="reviewer">Peninjau Apresiasi</span>}
    {row.techSupportHandler && row.role === "member" && <span className="dash-role" data-role="support">Pengelola Tech Support</span>}
    {row.leagueDocumentReviewer && row.role === "member" && <span className="dash-role" data-role="reviewer">Pemeriksa dokumen Tech League</span>}
    {row.gogoModerator && row.role !== "owner" && <span className="dash-role" data-role="moderator">Moderator Discord</span>}
    {/* Handling it as a confirmed Technical Core Team or BoD member, not by an owner's grant. */}
    {!row.techSupportHandler && row.techSupportByTag && row.role === "member" && <span className="dash-role" data-role="support">Tech Support · divisi Technical</span>}</span>;
}

/** The community tag, and "via Tech League" for a member who joined through the league's path (#464). */
export function CommunityBadge({ row }: { row: Pick<Row, "memberType" | "division" | "tagConfirmed" | "joinedVia"> }) {
  const league = row.joinedVia === "league" && <span className="dash-role" data-role="league" title="Menyelesaikan perkenalan lewat pendaftaran Tech League">via Tech League</span>;
  if (!row.memberType) return league || <span className="app-small">—</span>;
  return <span className="dash-badges"><span className="dash-role" data-role={row.memberType}>{row.memberType === "core" ? `Core · ${row.division ?? "—"}` : memberTagLabel(row.memberType, row.division)}</span>
    {row.memberType !== "member" && !row.tagConfirmed && <span className="dash-unconfirmed">belum dikonfirmasi</span>}{league}</span>;
}

/** When the member last changed their Instagram username (#235), so staff check the follow and twibbon again. */
export function InstagramChanged({ at }: { at: number | null }) {
  return at ? <small className="dash-ig-changed" title={dateLabel(at)}>{instagramChangedLabel(at)}</small> : null;
}

/** The member's linked Discord account (#242), so staff know who is behind a Discord name; nothing until they link one. */
export function DiscordHandle({ discord }: { discord: Row["discord"] }) {
  if (!discord) return null;
  return <small className="dash-discord-handle" title={discord.username ? `Discord: ${discord.username}` : "Discord terhubung"}>
    <PixelIcon name="discord" size={12} /><span className="sr-only">Discord: </span>{discord.username ?? "terhubung"}
  </small>;
}

export function ActiveBadge({ active }: { active: boolean }) {
  return <span className="dash-active" data-active={active}>{active ? "Aktif" : "Nonaktif"}</span>;
}

/** "Cetak kartu": everyone matching the search and filters, or a hand-picked set (#159). */
function PrintMenu({ matching, onAll, onPick }: { matching: number | undefined; onAll: () => void; onPick: () => void }) {
  return <MenuTrigger>
    <Button className="dash-tool-button"><PixelIcon name="id-card" size={18} />Cetak kartu</Button>
    <Popover className="dash-menu-popover" placement="bottom end" data-lenis-prevent>
      <Menu className="dash-menu" aria-label="Cetak kartu anggota" onAction={(key) => (key === "all" ? onAll : onPick)()}>
        <MenuItem id="all" className="dash-menu-item" textValue="Semua yang cocok dengan filter"><PixelIcon name="users" size={18} /><Text slot="label">Semua yang cocok{matching !== undefined ? ` (${matching})` : ""}</Text></MenuItem>
        <MenuItem id="pick" className="dash-menu-item" textValue="Pilih anggota"><PixelIcon name="check" size={18} /><Text slot="label">Pilih anggota</Text></MenuItem>
      </Menu>
    </Popover>
  </MenuTrigger>;
}

/** While picking: how many are ticked, ticking the whole page, and printing them. */
function PickBar({ picked, rows, onChange, onDone, onPrint }: { picked: string[]; rows: Row[]; onChange: (ids: string[]) => void; onDone: () => void; onPrint: () => void }) {
  const page = rows.map((row) => row.ownerId), all = page.every((id) => picked.includes(id));
  return <div className="dash-pick-bar" role="region" aria-label="Anggota dipilih untuk dicetak">
    <p role="status"><strong>{picked.length}</strong> anggota dipilih</p>
    <button type="button" className="text-button" onClick={() => onChange(all ? picked.filter((id) => !page.includes(id)) : [...picked, ...page])}>{all ? "Batalkan halaman ini" : "Pilih semua di halaman ini"}</button>
    <span className="dash-pick-actions">
      <button type="button" className="dash-tool-button" onClick={onDone}>Hapus pilihan</button>
      <button type="button" className="dash-tool-button" data-primary disabled={!picked.length} onClick={onPrint}><PixelIcon name="id-card" size={18} />Cetak yang dipilih</button>
    </span>
  </div>;
}

/** Owners: the members CSV and the access log, beside the page title. */
function OwnerTools({ log, csv }: { log: boolean; csv: boolean }) {
  const convex = useConvex();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Owners download every onboarded member as CSV, read page by page. Personal data, so admins do not get it.
  async function download() {
    setBusy(true); setError("");
    try {
      const rows: MemberExportRow[] = [];
      let cursor: string | null = null;
      for (;;) {
        const page: FunctionReturnType<typeof api.dashboard.exportMembers> = await convex.query(api.dashboard.exportMembers, { paginationOpts: { numItems: 100, cursor } });
        rows.push(...page.page);
        if (page.isDone) break;
        cursor = page.continueCursor;
      }
      const url = URL.createObjectURL(new Blob([membersCsv(rows)], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url; link.download = membersFileName(Date.now());
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { setError(readableError(cause)); }
    finally { setBusy(false); }
  }
  return <div className="dash-owner-tools">
    <div className="dash-owner-buttons" role="group" aria-label="Alat pengelola">
      {log && <Link className="dash-tool-button" href="/dashboard/anggota/riwayat"><PixelIcon name="clock" size={18} />Riwayat akses</Link>}
      {csv && <button type="button" className="dash-tool-button" disabled={busy} onClick={() => void download()}><PixelIcon name="download" size={18} />{busy ? "Menyiapkan CSV…" : "Unduh CSV"}</button>}
    </div>
    {error && <small role="alert">{error}</small>}
  </div>;
}

type Action = { key: string; group: "access" | "community" | "status"; icon: PixelIconName; label: string; confirm: string; danger?: boolean; run: () => Promise<unknown> };
const groupLabels = { access: "Akses", community: "Komunitas", status: "Status" } as const;

/**
 * The actions the viewer may take on one member, grouped in a menu: access (owners), community tag, and status.
 * Each change asks first in a dialog. `labelled` shows "Kelola" beside the icon, for the member's own page.
 */
export function MemberActions({ row, viewer, labelled = false }: { row: Pick<Row, keyof Row>; viewer: DashboardViewer; labelled?: boolean }) {
  const setRole = useMutation(api.dashboard.setRole);
  const setReviewer = useMutation(api.dashboard.setReviewer);
  const setTechSupportHandler = useMutation(api.dashboard.setTechSupportHandler);
  const setLeagueDocumentReviewer = useMutation(api.dashboard.setLeagueDocumentReviewer);
  const setGogoModerator = useMutation(api.dashboard.setGogoModerator);
  const setActive = useMutation(api.dashboard.setActive);
  const setMemberType = useMutation(api.dashboard.setMemberType);
  const setCardRevoked = useMutation(api.cards.setRevoked);
  const removePhoto = useMutation(api.photos.removeFor);
  const changed = useReloadLoaded();
  const [pending, setPending] = useState<Action | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const self = row.ownerId === viewer.id;
  const owner = viewer.role === "owner";
  const actions: Action[] = [];
  if (!self && owner && row.role === "member" && row.active) actions.push({ key: "promote", group: "access", icon: "shield", label: "Jadikan admin", confirm: `Jadikan ${row.fullName} admin? Admin bisa mengelola tugas, melihat semua kiriman, meninjau apresiasi, dan menonaktifkan member.`, run: () => setRole({ ownerId: row.ownerId, role: "admin" }) });
  if (!self && owner && row.role === "admin") actions.push({ key: "demote", group: "access", icon: "user-minus", label: "Turunkan jadi member", confirm: `Cabut akses admin ${row.fullName}?`, run: () => setRole({ ownerId: row.ownerId, role: "member" }) });
  // Admins review by role and confirmed Media & Creative tags by tag, so the grant is offered for other members only.
  if (!self && owner && row.role === "member" && row.active && (row.reviewer || !row.reviewsByTag)) actions.push(row.reviewer
    ? { key: "unreview", group: "access", icon: "user-x", label: "Cabut peninjau apresiasi", confirm: `Cabut akses tinjau apresiasi ${row.fullName}? Kiriman pribadinya tetap bisa dibuka.`, run: () => setReviewer({ ownerId: row.ownerId, reviewer: false }) }
    : { key: "review", group: "access", icon: "user-plus", label: "Jadikan peninjau apresiasi", confirm: `Jadikan ${row.fullName} peninjau apresiasi? Ia bisa membuka antrean tinjauan, memberi catatan, dan mencatat link post.`, run: () => setReviewer({ ownerId: row.ownerId, reviewer: true }) });
  // The Tech Support queue, granted like Apresiasi review; admins handle it by role and confirmed Technical tags by tag, so the grant is offered for other members only.
  if (!self && owner && row.role === "member" && (row.techSupportHandler || (row.active && !row.techSupportByTag))) actions.push(row.techSupportHandler
    ? { key: "unsupport", group: "access", icon: "user-x", label: "Cabut pengelola Tech Support", confirm: `Cabut akses antrean Tech Support dari ${row.fullName}? Catatan yang sudah ia tulis tetap tersimpan.${row.techSupportByTag ? " Ia tetap bisa membukanya lewat divisi Technical." : ""}`, run: () => setTechSupportHandler({ ownerId: row.ownerId, handler: false }) }
    : { key: "support", group: "access", icon: "user-plus", label: "Jadikan pengelola Tech Support", confirm: `Jadikan ${row.fullName} pengelola Tech Support? Ia bisa membuka antrean permintaan mentoring, melihat email pemohon, mencatat mentor, dan mengubah status.`, run: () => setTechSupportHandler({ ownerId: row.ownerId, handler: true }) });
  // Review of Tech League registration documents (#520), granted the same way; admins review by role.
  if (!self && owner && row.role === "member" && (row.leagueDocumentReviewer || row.active)) actions.push(row.leagueDocumentReviewer
    ? { key: "undocuments", group: "access", icon: "user-x", label: "Cabut pemeriksa dokumen Tech League", confirm: `Cabut akses pemeriksa dokumen Tech League dari ${row.fullName}? Keputusan yang sudah ia buat tetap berlaku.`, run: () => setLeagueDocumentReviewer({ ownerId: row.ownerId, reviewer: false }) }
    : { key: "documents", group: "access", icon: "user-plus", label: "Jadikan pemeriksa dokumen Tech League", confirm: `Jadikan ${row.fullName} pemeriksa dokumen Tech League? Ia bisa membuka dokumen pendaftaran peserta, yang berisi data pribadi, lalu menerima atau meminta ulang. Setiap unduhan dan keputusannya tercatat.`, run: () => setLeagueDocumentReviewer({ ownerId: row.ownerId, reviewer: true }) });
  // Moderator Discord (#673): the Gogo page with its teachers, for members and admins (admins manage the rest of Gogo by role).
  if (!self && owner && row.role !== "owner" && (row.gogoModerator || row.active)) actions.push(row.gogoModerator
    ? { key: "unmoderate", group: "access", icon: "user-x", label: "Cabut moderator Discord", confirm: `Cabut akses moderator Discord dari ${row.fullName}? Perubahan yang sudah ia buat di Gogo tetap ada.${row.role === "admin" ? " Sebagai admin, ia tetap bisa mengelola Gogo kecuali pengajarnya." : ""}`, run: () => setGogoModerator({ ownerId: row.ownerId, moderator: false }) }
    : { key: "moderate", group: "access", icon: "user-plus", label: "Jadikan moderator Discord", confirm: `Jadikan ${row.fullName} moderator Discord? Ia bisa mengelola halaman Gogo: ingatan dan aturan, pengajar, channel, aktivitas, dan riwayat. Ia tidak mendapat akses pengurus lain.`, run: () => setGogoModerator({ ownerId: row.ownerId, moderator: true }) });
  const tagAccess = row.division === "Media & Creative" ? " Core Team dan BoD Media & Creative yang terkonfirmasi bisa meninjau apresiasi."
    : row.division === "Technical" ? " Core Team dan BoD Technical yang terkonfirmasi bisa mengelola antrean Tech Support." : "";
  // A Core Team tag a member chose before tags became staff-assigned (#156) counts once staff confirm it; for Media & Creative that also grants Apresiasi review, for Technical the Tech Support queue.
  if (row.memberType && row.memberType !== "member" && !row.tagConfirmed) actions.push({
    key: "confirm-tag", group: "community", icon: "check-double", label: "Konfirmasi peran komunitas",
    confirm: `Konfirmasi ${row.fullName} sebagai ${memberTagLabel(row.memberType, row.division)}?${tagAccess}`,
    run: () => setMemberType({ ownerId: row.ownerId, memberType: row.memberType!, division: row.division ?? "" }),
  });
  if (!self && row.role === "member") actions.push(row.active
    ? { key: "deactivate", group: "status", icon: "lock", label: "Nonaktifkan", danger: true, confirm: `Nonaktifkan ${row.fullName}? Ia tidak bisa membuka tugas sampai diaktifkan kembali. Kirimannya tetap tersimpan.`, run: () => setActive({ ownerId: row.ownerId, active: false }) }
    : { key: "activate", group: "status", icon: "check", label: "Aktifkan kembali", confirm: `Aktifkan kembali ${row.fullName}?`, run: () => setActive({ ownerId: row.ownerId, active: true }) });
  // A member card someone else is using: admins block members' cards, owners admins' too (cards.setRevoked).
  if (!self && row.card && (row.role === "member" || (owner && row.role === "admin"))) actions.push(row.card.revoked
    ? { key: "unblock-card", group: "status", icon: "id-card", label: "Buka blokir kartu", confirm: `Buka blokir kartu anggota ${row.fullName}? QR-nya kembali berlaku.`, run: () => setCardRevoked({ ownerId: row.ownerId, revoked: false }) }
    : { key: "block-card", group: "status", icon: "id-card", label: "Blokir kartu", danger: true, confirm: `Blokir kartu anggota ${row.fullName}? QR-nya langsung tidak berlaku sampai blokir dibuka. Akunnya tetap aktif.`, run: () => setCardRevoked({ ownerId: row.ownerId, revoked: true }) });
  // An uploaded photo that is not a clear face, along the same hierarchy (photos.removeFor).
  if (!self && row.photoUploaded && (row.role === "member" || (owner && row.role === "admin"))) actions.push({
    key: "remove-photo", group: "status", icon: "image", label: "Hapus foto profil", danger: true,
    confirm: `Hapus foto profil ${row.fullName}? Fotonya dihapus permanen dan kartunya kembali memakai foto Google atau inisial sampai ia mengunggah foto baru.`,
    run: () => removePhoto({ ownerId: row.ownerId }),
  });

  async function confirm() {
    if (!pending) return;
    setBusy(true); setError("");
    try { await pending.run(); setPending(null); changed(); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  function choose(key: string) {
    setError("");
    if (key === "edit-tag") setEditing(true);
    else setPending(actions.find((action) => action.key === key) ?? null);
  }
  const item = (action: Pick<Action, "key" | "icon" | "label" | "danger">) => <MenuItem key={action.key} id={action.key} className="dash-menu-item" textValue={action.label} data-tone={action.danger ? "danger" : undefined}>
    <PixelIcon name={action.icon} size={18} /><Text slot="label">{action.label}</Text>
  </MenuItem>;
  const section = (group: Action["group"], extra?: React.ReactNode) => {
    const items = actions.filter((action) => action.group === group);
    if (!items.length && !extra) return null;
    return <MenuSection className="dash-menu-section"><Header className="dash-menu-heading">{groupLabels[group]}</Header>{items.map(item)}{extra}</MenuSection>;
  };
  const status = section("status");
  const menuLabel = `Kelola ${row.fullName}`;

  return <>
    <MenuTrigger>
      <Button className={labelled ? "dash-tool-button" : "icon-button"} aria-label={labelled ? undefined : menuLabel} data-tip={labelled ? undefined : "Kelola"}>
        <PixelIcon name="more-vertical" size={labelled ? 18 : 24} />{labelled && "Kelola anggota"}
      </Button>
      <Popover className="dash-menu-popover" placement="bottom end" data-lenis-prevent>
        <Menu className="dash-menu" aria-label={menuLabel} onAction={(key) => choose(String(key))}>
          {section("access")}
          {section("community", item({ key: "edit-tag", icon: "label", label: "Ubah peran komunitas" }))}
          {status && <Separator className="dash-menu-separator" />}
          {status}
        </Menu>
      </Popover>
    </MenuTrigger>
    <ConfirmDialog open={pending !== null} title={pending ? `${pending.label}?` : ""} message={pending?.confirm} confirmLabel={pending ? `Ya, ${pending.label.charAt(0).toLowerCase()}${pending.label.slice(1)}` : ""}
      danger={pending?.danger} busy={busy} error={error} onConfirm={() => void confirm()} onClose={() => { setPending(null); setError(""); }} />
    <DashboardDialog open={editing} onClose={() => setEditing(false)} title={`Peran komunitas ${row.fullName}`}>
      <CommunityRoleEditor row={row} onDone={() => setEditing(false)} />
    </DashboardDialog>
  </>;
}

const NO_DIVISION = "none";

function CommunityRoleEditor({ row, onDone }: { row: Pick<Row, "ownerId" | "fullName" | "memberType" | "division">; onDone: () => void }) {
  const setMemberType = useMutation(api.dashboard.setMemberType);
  const changed = useReloadLoaded();
  const [memberType, setType] = useState<MemberType>(row.memberType ?? "member");
  const [division, setDivision] = useState(row.division ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (memberType === "core" && !division) { setError("Pilih divisi untuk Core Team."); return; }
    setBusy(true); setError("");
    try { await setMemberType({ ownerId: row.ownerId, memberType, division: memberType === "member" ? "" : division }); changed(); onDone(); }
    catch (cause) { setError(readableError(cause)); setBusy(false); }
  }
  const id = `role-${row.ownerId}`;
  return <form className="dash-role-editor dash-dialog-form" onSubmit={save}>
    <DialogContent>
      <p className="dash-dialog-body">Peran dan divisi hanya diatur pengurus dari sini. Menyimpan juga mengonfirmasi peran yang dulu dipilih member sendiri.</p>
      <Select id={`${id}-type`} label="Peran" value={memberType} disabled={busy} onChange={setType}
        options={[{ value: "member", label: memberTypeLabels.member }, { value: "core", label: memberTypeLabels.core }, { value: "bod", label: `${memberTypeLabels.bod} (Board of Directors)` }]} />
      {memberType !== "member" && <Select id={`${id}-division`} label={memberType === "bod" ? "Divisi (opsional)" : "Divisi"} value={memberType === "bod" ? division || NO_DIVISION : division} disabled={busy}
        placeholder="Pilih divisi" onChange={(next) => setDivision(next === NO_DIVISION ? "" : next)}
        options={[...(memberType === "bod" ? [{ value: NO_DIVISION, label: "Tanpa divisi" }] : []), ...divisions.map((item) => ({ value: item, label: item }))]} />}
      {error && <p className="field-error" role="alert">{error}</p>}
    </DialogContent>
    <DialogFooter><button className="dash-dialog-button" type="button" disabled={busy} onClick={onDone}>Batal</button><button className="dash-dialog-button" data-primary type="submit" disabled={busy}>{busy ? "Menyimpan…" : "Simpan"}</button></DialogFooter>
  </form>;
}
