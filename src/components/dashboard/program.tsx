"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Button } from "react-aria-components/Button";
import { Menu, MenuItem, MenuTrigger, Popover, Text } from "react-aria-components/Menu";
import { useBackend, useMutation, useQuery } from "@/lib/backend/hooks";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/lib/backend/api";
import { elysia } from "@/lib/backend/config";
import type { Id } from "../../../convex/_generated/dataModel";
import { bevyConsentNote, bevyCsv, bevyFileName } from "@/lib/bevy-export";
import { cohortLimits, programPath, roleMix, type CohortRole } from "@/lib/cohort";
import { readableError } from "@/lib/draft-session";
import { pageOf } from "@/lib/list-params";
import { SKIP, guessColumns, guessRoles, importBatch, importLimits, parseDelimited, planImport, type ColumnMap } from "@/lib/enrolment-import";
import { LoadingPanel, dateLabel } from "../appreciation/shared";
import { PixelIcon, type PixelIconName } from "../pixel-icons";
import { Select } from "../select";
import { NoAccess } from "./no-access";
import { ConfirmDialog, CopyIconButton, DashboardDialog, DialogContent, DialogFooter, Pagination, useKeptResult } from "./data-table";
import { ListEmpty, ListSearch, StateTabs, useListParams, useServerPage } from "./list-tools";
import { MemberPicker, memberSearchMin } from "./member-picker";
import { can, useDashboardViewer } from "./viewer";
import { Breadcrumbs } from "./breadcrumbs";

type Roster = NonNullable<FunctionReturnType<typeof api.cohorts.roster>>;
type Row = FunctionReturnType<typeof api.cohorts.participants>["rows"][number];
type TeamPage = FunctionReturnType<typeof api.cohorts.teamList>;
type Member = TeamPage["rows"][number]["members"][number] | TeamPage["unassigned"][number];
const participantStatuses = ["all", "claimed", "unclaimed", "withdrawn"] as const;
type Status = (typeof participantStatuses)[number];
const teamFilters = ["all", "none"] as const;

const statusLabels: Record<Exclude<Status, "all">, string> = { claimed: "Sudah masuk", unclaimed: "Belum masuk", withdrawn: "Mengundurkan diri" };
const cohortStatusLabels = { setup: "Persiapan", active: "Berjalan", ended: "Selesai" } as const;
const statusOf = (row: Pick<Row, "status" | "ownerId">): Exclude<Status, "all"> => row.status === "withdrawn" ? "withdrawn" : row.ownerId ? "claimed" : "unclaimed";
const roleName = (roles: CohortRole[], key: string) => roles.find((role) => role.key === key)?.name ?? key;
const dayLabel = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" });

const programSpec = {};

/**
 * Staff: every cohort, e.g. GDGoC Catalyst 2026/27, with its participant counts. A few programs a year, so they load at
 * once and page in the browser (#787), with the page in the URL.
 */
export function ProgramsPage() {
  const viewer = useDashboardViewer();
  const cohorts = useQuery(api.cohorts.list, can(viewer, "programs.view") ? {} : "skip");
  const list = useListParams(programSpec);
  const shown = cohorts && pageOf(cohorts, list.state.page, list.state.pageSize);
  useServerPage(list, shown?.page);
  const top = useRef<HTMLUListElement>(null);
  if (!can(viewer, "programs.view")) return <NoAccess permission="programs.view" />;
  return <>
    <div className="dash-intro"><h1>Program.</h1>
      <p>Peserta program dengan pendaftaran sendiri, seperti GDGoC Catalyst. Impor daftar peserta yang diterima dari hasil oprec; peserta terhubung ke akunnya saat masuk dengan email yang sama.</p></div>
    {shown === undefined ? <LoadingPanel label="Memuat program…" />
      : !shown.total ? <div className="app-empty"><h2>Belum ada program.</h2><p>{elysia
        ? "Hubungi tim Web Tech untuk menyiapkan program sebelum mengimpor peserta."
        : <>Program dibuat lewat konfigurasi server, misalnya <code>npx convex run cohorts:seedCatalyst</code>.</>}</p></div>
      : <><ul ref={top} className="dash-program-list">{shown.rows.map((cohort) => <li key={cohort._id}><Link className="app-panel dash-program-card" href={programPath(cohort.slug)}>
        <span className="dash-badges"><span className="dash-role">{cohortStatusLabels[cohort.status]}</span></span>
        <h2>{cohort.name}</h2>
        <p className="app-small">{cohort.roles.map((role) => role.name).join(" · ")}</p>
        <p>{cohort.active} peserta aktif · {cohort.claimed} sudah masuk{cohort.withdrawn ? ` · ${cohort.withdrawn} mengundurkan diri` : ""}</p>
      </Link></li>)}</ul>
      <Pagination label="Halaman program" noun="program" page={shown.page} pageCount={shown.pageCount} pageSize={shown.pageSize} total={shown.total}
        onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} /></>}
  </>;
}

/** Staff: one cohort's participants a page at a time (#685), with the import, teams, mentors and per-participant fixes. */
export function ProgramRoster({ slug }: { slug: string }) {
  const viewer = useDashboardViewer();
  // Only Convex also serves the pre-teamList client, which needs members on a slug-only request.
  const rosterArgs = elysia ? { slug } : { slug, summaryOnly: true };
  const data = useQuery(api.cohorts.roster, can(viewer, "programs.view") ? rosterArgs : "skip");
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const back = (page?: string) => <Breadcrumbs trail={[{ label: "Program", href: "/dashboard/program" }, ...(page ? [{ label: page }] : [])]} />;
  if (!can(viewer, "programs.view")) return <NoAccess permission="programs.view" />;
  if (data === undefined) return <LoadingPanel label="Memuat peserta…" />;
  if (data === null) return <>{back()}<div className="app-empty"><h1>Program tidak ditemukan.</h1><p>Periksa kembali link-nya.</p></div></>;
  const { cohort, mentors, teams, counts } = data;

  return <>
    {back(cohort.name)}
    <div className="dash-intro dash-intro-action"><div><h1>{cohort.name}</h1>
      <p>{counts.active} peserta aktif, {counts.claimed} sudah masuk ke dashboard. Peserta yang belum masuk terhubung otomatis saat masuk dengan email Google yang terdaftar.</p></div>
      <div className="dash-roster-actions">
        {can(viewer, "members.export") && <button type="button" className="button button-quiet" disabled={!counts.active} onClick={() => setExporting(true)}><PixelIcon name="download" size={18} />CSV untuk Bevy</button>}
        {can(viewer, "programs.manage") && <button type="button" className="button button-blue" onClick={() => setImporting(true)}><PixelIcon name="upload" size={18} />Impor peserta</button>}
      </div>
    </div>

    <Participants cohort={cohort} teams={teams} participants={counts.participants} />
    <CohortTeams cohort={cohort} />
    <CohortMentors cohort={cohort} mentors={mentors} />

    <DashboardDialog open={exporting} onClose={() => setExporting(false)} title="CSV untuk Bevy">
      <BevyExport cohort={cohort} count={counts.active} onDone={() => setExporting(false)} />
    </DashboardDialog>
    <DashboardDialog open={importing} onClose={() => setImporting(false)} title={`Impor peserta ${cohort.name}`} wide>
      <ImportForm cohortId={cohort._id} roles={cohort.roles} onDone={() => setImporting(false)} />
    </DashboardDialog>
  </>;
}

/**
 * The participants table: a search, a tab per role with counts, the status and team filters, and a page of rows, all in
 * the URL (`?q=`, `?role=`, `?status=`, `?team=`, `?page=`). The team section links here with `?team=none`.
 */
function Participants({ cohort, teams, participants }: { cohort: Roster["cohort"]; teams: Roster["teams"]; participants: number }) {
  const list = useListParams({ role: ["all", ...cohort.roles.map((item) => item.key)], status: participantStatuses, team: teamFilters }, { shared: true });
  const { search, filters: { role, status, team }, page, pageSize } = list.state;
  const { data, reloading } = useKeptResult(useQuery(api.cohorts.participants, { cohortId: cohort._id, search, role, status, team, page, pageSize }));
  useServerPage(list, data && !reloading ? data.page : undefined);
  const top = useRef<HTMLDivElement>(null);
  const teamName = new Map(teams.map((item) => [item._id, item.name]));
  if (!participants) return <div className="app-empty"><h2>Belum ada peserta.</h2><p>Impor daftar peserta yang diterima dari hasil oprec: file CSV atau sel yang disalin dari Google Sheets.</p></div>;
  return <div id="peserta" className="dash-participants">
    <div className="dash-toolbar dash-roster-toolbar" role="search" aria-label="Cari dan saring peserta">
      <ListSearch id="participant-search" label="Cari nama atau email peserta" value={list.input} onChange={list.setInput} />
      <Select variant="inline" label="Status" value={status} onChange={(value: Status) => list.filter("status", value)} options={participantStatuses.map((key) => ({ value: key, label: key === "all" ? "Semua" : statusLabels[key] }))} />
      <Select variant="inline" label="Tim" value={team} onChange={(value: (typeof teamFilters)[number]) => list.filter("team", value)} options={[{ value: "all", label: "Semua" }, { value: "none", label: "Belum punya tim" }]} />
    </div>
    <StateTabs label="Peran" value={role} onChange={(value) => list.filter("role", value)}
      tabs={[{ value: "all", label: "Semua", count: data?.counts.all }, ...cohort.roles.map((item) => ({ value: item.key, label: item.name, count: data?.counts[item.key] }))]} />
    {!data ? <LoadingPanel label="Memuat peserta…" />
      : !data.total ? <ListEmpty title="Tidak ada peserta yang cocok." onReset={list.reset}>Ubah pencarian atau filternya.</ListEmpty>
      : <>
        <div ref={top} className="dash-table-wrap" role="region" aria-labelledby="roster-caption" tabIndex={0}>
          <table className="dash-table dash-table-cards dash-roster-table" aria-busy={reloading}>
            <caption id="roster-caption" className="sr-only">Peserta {cohort.name}, {data.total} dari {participants}</caption>
            <thead><tr><th scope="col">Peserta</th><th scope="col">Peran</th><th scope="col">Status</th><th scope="col">Tim</th><th scope="col">Diimpor</th><th scope="col" className="dash-table-actions"><span className="sr-only">Aksi</span></th></tr></thead>
            <tbody>{data.rows.map((row) => <tr key={row._id} data-active={row.status === "active"}>
              <th scope="row" className="dash-table-member"><span className="dash-table-stack">
                {row.ownerId ? <Link href={`/dashboard/anggota/${encodeURIComponent(row.ownerId)}`}>{row.fullName ?? row.name}</Link> : row.name}
                <small title={row.email}>{row.email}</small>
                {row.fullName && row.fullName !== row.name && <small>Di form: {row.name}</small>}
              </span></th>
              <td data-label="Peran"><span className="dash-role">{roleName(cohort.roles, row.role)}</span></td>
              <td data-label="Status"><span className="dash-enrolment" data-status={statusOf(row)}>{statusLabels[statusOf(row)]}</span></td>
              <td data-label="Tim">{row.teamId ? teamName.get(row.teamId) : <span className="app-small">—</span>}</td>
              <td data-label="Diimpor" className="dash-table-date"><time dateTime={new Date(row.importedAt).toISOString()} title={dateLabel(row.importedAt)}>{dayLabel.format(row.importedAt)}</time></td>
              <td className="dash-table-actions"><EnrolmentActions row={row} roles={cohort.roles} /></td>
            </tr>)}</tbody>
          </table>
        </div>
        <Pagination label="Halaman peserta" noun="peserta" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
          onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
      </>}
  </div>;
}

/**
 * Owners: the active participants in Bevy's member import template (email, first_name, last_name), for adding them as
 * members of the chapter on gdg.community.dev. Bevy asks the importer to confirm consent, so the dialog says where it comes from.
 */
function BevyExport({ cohort, count, onDone }: { cohort: Roster["cohort"]; count: number; onDone: () => void }) {
  const backend = useBackend();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const note = bevyConsentNote(cohort.name);
  async function download() {
    setBusy(true); setError("");
    try {
      const rows = await backend.query(api.cohorts.exportBevy, { cohortId: cohort._id });
      const url = URL.createObjectURL(new Blob([bevyCsv(rows)], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url; link.download = bevyFileName(cohort.slug, Date.now());
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onDone();
    } catch (cause) { setError(readableError(cause)); }
    finally { setBusy(false); }
  }
  return <>
    <DialogContent>
      <p className="dash-dialog-body">Berisi email dan nama {count} peserta aktif dalam format template Bevy (<code>email</code>, <code>first_name</code>, <code>last_name</code>). Unggah di halaman chapter gdg.community.dev lewat <strong>Import members</strong>. Kata pertama nama menjadi nama depan; nama satu kata tidak punya nama belakang.</p>
      <p className="dash-dialog-body">Bevy meminta konfirmasi bahwa peserta menyetujui pendaftarannya. Centang hanya jika form oprec menanyakan persetujuan itu. Untuk “How did they consent?”, tulis misalnya:</p>
      <div className="dash-bevy-note"><span>{note}</span><CopyIconButton text={note} label="Salin teks persetujuan" /></div>
      {error && <p className="field-error" role="alert">{error}</p>}
    </DialogContent>
    <DialogFooter>
      <button className="dash-dialog-button" type="button" disabled={busy} onClick={onDone}>Batal</button>
      <button className="dash-dialog-button" data-primary type="button" disabled={busy} onClick={() => void download()}>{busy ? "Menyiapkan CSV…" : "Unduh CSV"}</button>
    </DialogFooter>
  </>;
}

const teamSpec = {};

/**
 * Staff form teams after session 1 (#107): create, rename and delete them, add active participants who have no team yet,
 * and take members out. Each team shows its role mix; participants see only their team's name and teammates' names.
 * A page of teams at a time (#787), its page in the URL behind `tim-` beside the participants table's own.
 */
function CohortTeams({ cohort }: { cohort: Roster["cohort"] }) {
  const list = useListParams(teamSpec, { prefix: "tim-", shared: true });
  const { page, pageSize } = list.state;
  const { data, reloading } = useKeptResult(useQuery(api.cohorts.teamList, { cohortId: cohort._id, page, pageSize }));
  useServerPage(list, data && !reloading ? data.page : undefined);
  const top = useRef<HTMLUListElement>(null);
  const createTeam = useMutation(api.cohorts.createTeam);
  const renameTeam = useMutation(api.cohorts.renameTeam);
  const deleteTeam = useMutation(api.cohorts.deleteTeam);
  const setTeam = useMutation(api.cohorts.setTeam);
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<TeamPage["rows"][number] | null>(null);
  const [newName, setNewName] = useState("");
  const [deleting, setDeleting] = useState<TeamPage["rows"][number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dialogError, setDialogError] = useState("");
  const nameOf = (row: Member) => row.name;
  async function run(change: () => Promise<unknown>, inDialog = false) {
    setBusy(true); setError(""); setDialogError("");
    try { await change(); return true; } catch (cause) { (inDialog ? setDialogError : setError)(readableError(cause)); return false; } finally { setBusy(false); }
  }
  if (!data) return <LoadingPanel label="Memuat tim…" />;
  const { unassigned } = data;
  return <section className="dash-reviewers dash-teams" aria-labelledby="teams-title">
    <div className="app-section-heading"><div><p className="eyebrow">TIM</p><h2 id="teams-title">Tim</h2></div>
      <span className="app-small">{data.total} tim · {data.assigned} dari {data.active} peserta aktif sudah punya tim</span></div>
    <p className="app-small">Setiap peserta masuk satu tim. Peserta melihat nama timnya dan nama rekan setimnya saja, tanpa email.</p>
    <form className="dash-team-create" onSubmit={(event) => { event.preventDefault(); void run(() => createTeam({ cohortId: cohort._id, name })).then((done) => { if (done) setName(""); }); }}>
      <div className="app-field"><label htmlFor="team-name">Nama tim baru</label><input id="team-name" value={name} maxLength={cohortLimits.teamName} disabled={busy} onChange={(event) => setName(event.target.value)} placeholder="Contoh: Tim 1" autoComplete="off" /></div>
      <button className="button button-quiet" type="submit" disabled={busy || !name.trim()}><PixelIcon name="plus" size={18} />Buat tim</button>
    </form>
    {error && <p className="field-error" role="alert">{error}</p>}
    {data.total > 0 && <><ul ref={top} className="dash-team-list" aria-busy={reloading}>{data.rows.map((team) => {
      const { members } = team;
      return <li key={team._id} className="app-panel dash-team">
        <div className="dash-team-head"><h3>{team.name}</h3><span className="app-small">{members.length ? roleMix(cohort.roles, members.map((row) => row.role)) : "Belum ada anggota"}</span></div>
        {members.length > 0 && <ul className="dash-reviewer-list">{members.map((row) => <li key={row._id}><span>{nameOf(row)}<small className="app-small"> · {roleName(cohort.roles, row.role)}</small></span>
          <button type="button" className="text-button text-danger" disabled={busy} onClick={() => void run(() => setTeam({ id: row._id, teamId: null }))} aria-label={`Keluarkan ${nameOf(row)} dari ${team.name}`}>Keluarkan</button></li>)}</ul>}
        {unassigned.length > 0 && <Select id={`team-add-${team._id}`} label="Tambah anggota" value="" disabled={busy} placeholder="Pilih peserta tanpa tim"
          onChange={(id: string) => void run(() => setTeam({ id: id as Id<"enrolments">, teamId: team._id }))} options={unassigned.map((row) => ({ value: row._id as string, label: `${nameOf(row)} · ${roleName(cohort.roles, row.role)}` }))} />}
        <div className="app-inline-actions">
          <button type="button" className="text-button" disabled={busy} onClick={() => { setNewName(team.name); setDialogError(""); setRenaming(team); }}>Ubah nama</button>
          <button type="button" className="text-button text-danger" disabled={busy} onClick={() => { setDialogError(""); setDeleting(team); }}>Hapus tim</button>
        </div>
      </li>;
    })}</ul>
    <Pagination label="Halaman tim" noun="tim" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
      onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} /></>}
    <div className="dash-team-unassigned"><h3>Belum punya tim <span className="app-small">({unassigned.length})</span></h3>
      {unassigned.length ? <p className="app-small"><Link href={`${programPath(cohort.slug)}?team=none#peserta`}>Lihat {unassigned.length} peserta tanpa tim</Link> di daftar peserta, atau tambahkan lewat Tambah anggota di setiap tim.</p>
        : <p className="app-small">{data.active ? "Semua peserta aktif sudah punya tim." : "Belum ada peserta aktif."}</p>}
    </div>

    <DashboardDialog open={renaming !== null} onClose={() => { if (!busy) setRenaming(null); }} busy={busy} title={`Ubah nama ${renaming?.name ?? "tim"}`}>
      <form className="dash-dialog-form" onSubmit={(event) => { event.preventDefault(); if (renaming) void run(() => renameTeam({ id: renaming._id, name: newName }), true).then((done) => { if (done) setRenaming(null); }); }}>
        <DialogContent>
          <div className="app-field"><label htmlFor="team-rename">Nama tim</label><input id="team-rename" value={newName} maxLength={cohortLimits.teamName} disabled={busy} onChange={(event) => setNewName(event.target.value)} autoComplete="off" /></div>
          {dialogError && <p className="field-error" role="alert">{dialogError}</p>}
        </DialogContent>
        <DialogFooter><button className="dash-dialog-button" type="button" disabled={busy} onClick={() => setRenaming(null)}>Batal</button><button className="dash-dialog-button" data-primary type="submit" disabled={busy}>{busy ? "Menyimpan…" : "Simpan nama"}</button></DialogFooter>
      </form>
    </DashboardDialog>
    <ConfirmDialog open={deleting !== null} busy={busy} error={dialogError} danger title={`Hapus ${deleting?.name ?? "tim"}?`}
      message="Anggotanya tetap menjadi peserta, tetapi tidak lagi punya tim sampai dimasukkan ke tim lain." confirmLabel="Ya, hapus tim"
      onConfirm={() => { if (deleting) void run(() => deleteTeam({ id: deleting._id }), true).then((done) => { if (done) setDeleting(null); }); }} onClose={() => { if (!busy) setDeleting(null); }} />
  </section>;
}

/**
 * Staff add and remove each role's mentors by account, like an assignment's reviewers. A mentor reviews every task of
 * the cohort that includes their role and sees that role's participants by name, without emails.
 */
function CohortMentors({ cohort, mentors }: { cohort: Roster["cohort"]; mentors: Roster["mentors"] }) {
  const manage = can(useDashboardViewer(), "programs.manage");
  const setMentor = useMutation(api.cohorts.setMentor);
  const [role, setRole] = useState(cohort.roles[0]?.key ?? "");
  const [search, setSearch] = useState("");
  const term = search.trim();
  const found = useQuery(api.cohorts.mentorOptions, manage && role && term.length >= memberSearchMin ? { cohortId: cohort._id, role, search: term } : "skip");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function remove(ownerId: string, key: string) {
    setBusy(true); setError("");
    try { await setMentor({ cohortId: cohort._id, ownerId, role: key, mentor: false }); }
    catch (cause) { setError(readableError(cause)); }
    finally { setBusy(false); }
  }
  const noun = `mentor ${roleName(cohort.roles, role)}`;
  return <section className="dash-reviewers dash-mentors" aria-labelledby="mentors-title">
    <div className="app-section-heading"><div><p className="eyebrow">MENTOR</p><h2 id="mentors-title">Mentor per peran</h2></div><span className="app-small">Admin dan pemilik selalu bisa menilai.</span></div>
    <p className="app-small">Mentor menilai dan meminta revisi untuk semua tugas {cohort.name} yang mencakup perannya, tanpa ditambahkan ke tiap tugas, dan melihat nama peserta perannya. Email peserta tidak ditampilkan.</p>
    <div className="dash-mentor-roles">{cohort.roles.map((item) => {
      const list = mentors.filter((mentor) => mentor.role === item.key).sort((a, b) => a.name.localeCompare(b.name, "id"));
      return <div key={item.key}><h3>{item.name}</h3>
        {list.length ? <ul className="dash-reviewer-list">{list.map((mentor) => <li key={mentor._id}><span>{mentor.name}{!mentor.active && <small className="app-small"> · nonaktif</small>}</span>
          {manage && <button type="button" className="text-button text-danger" disabled={busy} onClick={() => void remove(mentor.ownerId, item.key)} aria-label={`Hapus ${mentor.name} dari mentor ${item.name}`}>Hapus</button>}</li>)}</ul>
          : <p className="app-small">Belum ada mentor.</p>}
      </div>;
    })}</div>
    {error && <p className="field-error" role="alert">{error}</p>}
    {manage && cohort.roles.length > 0 && <MemberPicker id="mentor-search" label="Tambah mentor" noun={noun} search={search} onSearchChange={setSearch} found={found}
      onAdd={(ownerId) => setMentor({ cohortId: cohort._id, ownerId, role, mentor: true })}
      emptyText={`Tidak ada member aktif dengan nama itu yang bisa ditambahkan. Mentor peran ini, peserta ${cohort.name}, dan yang sudah bisa menilai lewat perannya tidak muncul.`}>
      <Select id="mentor-role" label="Peran" value={role} onChange={setRole} options={cohort.roles.map((item) => ({ value: item.key, label: item.name }))} />
    </MemberPicker>}
  </section>;
}

type Pending = { key: string; label: string; icon: PixelIconName; danger?: boolean };

/** Role, email, and withdrawal for one participant; each change asks first and goes to the access log. */
function EnrolmentActions({ row, roles }: { row: Row; roles: CohortRole[] }) {
  const setRole = useMutation(api.cohorts.setRole);
  const setStatus = useMutation(api.cohorts.setStatus);
  const setEmail = useMutation(api.cohorts.setEmail);
  const [open, setOpen] = useState<string | null>(null);
  const [role, setRoleValue] = useState(row.role);
  const [email, setEmailValue] = useState(row.email);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = row.fullName ?? row.name;
  const withdrawn = row.status === "withdrawn";
  const actions: Pending[] = [
    { key: "role", label: "Ubah peran", icon: "label" },
    { key: "email", label: "Perbaiki email", icon: "mail" },
    withdrawn ? { key: "restore", label: "Aktifkan kembali", icon: "check" } : { key: "withdraw", label: "Catat mengundurkan diri", icon: "user-x", danger: true },
  ];
  function choose(key: string) { setError(""); setRoleValue(row.role); setEmailValue(row.email); setOpen(key); }
  async function run(change: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await change(); setOpen(null); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  const close = () => { if (!busy) setOpen(null); };
  const footer = (label: string) => <DialogFooter><button className="dash-dialog-button" type="button" disabled={busy} onClick={close}>Batal</button><button className="dash-dialog-button" data-primary type="submit" disabled={busy}>{busy ? "Menyimpan…" : label}</button></DialogFooter>;

  return <>
    <MenuTrigger>
      <Button className="icon-button" aria-label={`Kelola ${name}`} data-tip="Kelola"><PixelIcon name="more-vertical" size={24} /></Button>
      <Popover className="dash-menu-popover" placement="bottom end" data-lenis-prevent>
        <Menu className="dash-menu" aria-label={`Kelola ${name}`} onAction={(key) => choose(String(key))}>
          {actions.map((action) => <MenuItem key={action.key} id={action.key} className="dash-menu-item" textValue={action.label} data-tone={action.danger ? "danger" : undefined}>
            <PixelIcon name={action.icon} size={18} /><Text slot="label">{action.label}</Text>
          </MenuItem>)}
        </Menu>
      </Popover>
    </MenuTrigger>
    <DashboardDialog open={open === "role"} onClose={close} busy={busy} title={`Peran ${name}`}>
      <form className="dash-dialog-form" onSubmit={(event) => { event.preventDefault(); void run(() => setRole({ id: row._id, role })); }}>
        <DialogContent>
          <p className="dash-dialog-body">Tugas untuk peran baru langsung muncul untuknya; tugas peran lama tidak lagi.</p>
          <Select id={`role-${row._id}`} label="Peran" value={role} disabled={busy} onChange={setRoleValue} options={roles.map((item) => ({ value: item.key, label: item.name }))} />
          {error && <p className="field-error" role="alert">{error}</p>}
        </DialogContent>
        {footer("Simpan peran")}
      </form>
    </DashboardDialog>
    <DashboardDialog open={open === "email"} onClose={close} busy={busy} title={`Email ${name}`}>
      <form className="dash-dialog-form" onSubmit={(event) => { event.preventDefault(); void run(() => setEmail({ id: row._id, email })); }}>
        <DialogContent>
          <p className="dash-dialog-body">Pakai email Google yang dipakai peserta untuk masuk. Jika akun dengan email itu sudah ada, peserta langsung terhubung; jika belum, ia terhubung saat pertama kali masuk.</p>
          <div className="app-field"><label htmlFor={`email-${row._id}`}>Email</label>
            <input id={`email-${row._id}`} type="email" required value={email} disabled={busy} onChange={(event) => setEmailValue(event.target.value)} autoComplete="off" /></div>
          {error && <p className="field-error" role="alert">{error}</p>}
        </DialogContent>
        {footer("Simpan email")}
      </form>
    </DashboardDialog>
    <ConfirmDialog open={open === "withdraw" || open === "restore"} busy={busy} error={error} danger={open === "withdraw"}
      title={open === "withdraw" ? "Catat mengundurkan diri?" : "Aktifkan kembali?"}
      message={open === "withdraw" ? `${name} tidak lagi mendapat tugas ${roleName(roles, row.role)}. Kiriman dan nilainya tetap tersimpan, dan ia bisa diaktifkan kembali.` : `${name} kembali mendapat tugas untuk perannya.`}
      confirmLabel={open === "withdraw" ? "Ya, catat mengundurkan diri" : "Ya, aktifkan kembali"}
      onConfirm={() => void run(() => setStatus({ id: row._id, status: open === "withdraw" ? "withdrawn" : "active" }))} onClose={close} />
  </>;
}

const NONE = -1;

/**
 * Reads the accepted list from a CSV file or cells pasted from Google Sheets (with the header row), lets staff say which
 * columns hold the email, name and role and which answers mean which role, shows what would change, then imports.
 */
function ImportForm({ cohortId, roles, onDone }: { cohortId: Id<"cohorts">; roles: CohortRole[]; onDone: () => void }) {
  const importRows = useMutation(api.cohorts.importEnrolments);
  // Every participant's email, name and role, read while the dialog is open, to say which rows add and which update.
  const roster = useQuery(api.cohorts.importRoster, { cohortId });
  const [text, setText] = useState("");
  const [table, setTable] = useState<string[][] | null>(null);
  const [columns, setColumns] = useState<ColumnMap>({ email: NONE, name: NONE, role: NONE });
  const [roleOf, setRoleOf] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ added: number; updated: number; unchanged: number; linked: number } | null>(null);

  const headers = table?.[0] ?? [];
  const body = useMemo(() => table?.slice(1) ?? [], [table]);
  const answers = useMemo(() => columns.role === NONE ? [] : [...new Set(body.map((cells) => (cells[columns.role] ?? "").trim()).filter(Boolean))], [body, columns.role]);
  const mapped = columns.email !== NONE && columns.name !== NONE && columns.role !== NONE;
  const plan = useMemo(() => mapped && roster ? planImport(body, columns, roleOf, roles, roster) : null, [mapped, body, columns, roleOf, roles, roster]);
  const changes = plan?.planned.filter((row) => row.change !== "same") ?? [];

  function read(source: string) {
    const parsed = parseDelimited(source);
    if (parsed.length < 2) { setError("Butuh baris judul dan setidaknya satu baris peserta."); return; }
    if (parsed.length - 1 > importLimits.rows) { setError(`Maksimal ${importLimits.rows} peserta sekali impor.`); return; }
    const guessed = guessColumns(parsed[0]);
    setError(""); setTable(parsed); setColumns(guessed);
    setRoleOf(guessed.role === NONE ? {} : guessRoles(parsed.slice(1).map((cells) => cells[guessed.role] ?? ""), roles));
  }
  async function readFile(file: File | undefined) {
    if (!file) return;
    try { const content = await file.text(); setText(content); read(content); } catch { setError("File tidak bisa dibaca. Simpan ulang sebagai CSV lalu coba lagi."); }
  }
  function pickColumn(field: keyof ColumnMap, index: number) {
    const next = { ...columns, [field]: index };
    setColumns(next);
    if (field === "role") setRoleOf(guessRoles(body.map((cells) => cells[index] ?? ""), roles));
  }
  async function submit() {
    setBusy(true); setError("");
    const total = { added: 0, updated: 0, unchanged: 0, linked: 0 };
    try {
      for (let start = 0; start < changes.length; start += importBatch) {
        setProgress(`Mengimpor ${Math.min(start + importBatch, changes.length)} dari ${changes.length}…`);
        const done = await importRows({ cohortId, rows: changes.slice(start, start + importBatch).map(({ email, name, role }) => ({ email, name, role })) });
        total.added += done.added; total.updated += done.updated; total.unchanged += done.unchanged; total.linked += done.linked;
      }
      setResult(total);
    } catch (cause) { setError(readableError(cause)); }
    finally { setBusy(false); setProgress(""); }
  }

  if (result) return <>
    <DialogContent><p className="dash-dialog-body" role="status">Impor selesai: {result.added} peserta ditambahkan{result.linked ? ` (${result.linked} langsung terhubung ke akunnya)` : ""}, {result.updated} diperbarui.</p></DialogContent>
    <DialogFooter><button className="dash-dialog-button" data-primary type="button" onClick={onDone}>Selesai</button></DialogFooter>
  </>;

  const columnOptions = [{ value: NONE, label: "Pilih kolom" }, ...headers.map((header, index) => ({ value: index, label: header || `Kolom ${index + 1}` }))];
  const count = (change: "add" | "update" | "same") => plan?.planned.filter((row) => row.change === change).length ?? 0;
  return <>
    <DialogContent>
      {!table ? <div className="dash-import-source">
        <p className="dash-dialog-body">Pakai daftar peserta yang diterima dari hasil oprec, dengan baris judul. Setiap peserta butuh email, nama, dan peran. Email yang sudah terdaftar diperbarui, bukan ditambah lagi.</p>
        <div className="app-field"><label htmlFor="import-file">File CSV</label>
          <input id="import-file" type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" disabled={busy} onChange={(event) => void readFile(event.target.files?.[0])} /></div>
        <div className="app-field"><label htmlFor="import-paste">Atau tempel sel dari Google Sheets</label>
          <textarea id="import-paste" data-lenis-prevent rows={6} value={text} disabled={busy} onChange={(event) => setText(event.target.value)} placeholder={"Email\tNama\tPeran\nrania@gmail.com\tRania Putri\tHacker"} /></div>
      </div> : <div className="dash-import-map">
        <p className="dash-dialog-body">{body.length} baris terbaca. Pastikan kolom dan perannya sudah benar.</p>
        <fieldset className="dash-import-columns"><legend>Kolom</legend>
          <Select id="import-email" label="Email" value={columns.email} onChange={(index) => pickColumn("email", index)} options={columnOptions} disabled={busy} />
          <Select id="import-name" label="Nama" value={columns.name} onChange={(index) => pickColumn("name", index)} options={columnOptions} disabled={busy} />
          <Select id="import-role" label="Peran" value={columns.role} onChange={(index) => pickColumn("role", index)} options={columnOptions} disabled={busy} />
        </fieldset>
        {answers.length > 0 && <fieldset className="dash-import-roles"><legend>Jawaban peran</legend>
          {answers.map((answer, index) => <Select key={answer} id={`import-answer-${index}`} label={`“${answer}”`} value={roleOf[answer] ?? SKIP} disabled={busy}
            onChange={(key) => setRoleOf({ ...roleOf, [answer]: key })} options={[{ value: SKIP, label: "Jangan impor" }, ...roles.map((item) => ({ value: item.key, label: item.name }))]} />)}
        </fieldset>}
        {plan && <div className="dash-import-summary" role="status">
          <p><strong>{count("add")}</strong> baru · <strong>{count("update")}</strong> diperbarui · <strong>{count("same")}</strong> sudah sama · <strong>{plan.problems.length}</strong> dilewati</p>
          {plan.problems.length > 0 && <details><summary>Lihat baris yang dilewati</summary><ul>{plan.problems.slice(0, 50).map((problem) => <li key={problem.line}>Baris {problem.line}: {problem.reason}</li>)}
            {plan.problems.length > 50 && <li>dan {plan.problems.length - 50} baris lainnya.</li>}</ul></details>}
        </div>}
      </div>}
      {progress && <p className="app-small" role="status">{progress}</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </DialogContent>
    <DialogFooter>
      <button className="dash-dialog-button" type="button" disabled={busy} onClick={table ? () => { setTable(null); setError(""); } : onDone}>{table ? "Ganti data" : "Batal"}</button>
      {table ? <button className="dash-dialog-button" data-primary type="button" disabled={busy || !plan || !changes.length} onClick={() => void submit()}>{busy ? "Mengimpor…" : !roster ? "Memuat peserta…" : changes.length ? `Impor ${changes.length} peserta` : "Tidak ada perubahan"}</button>
        : <button className="dash-dialog-button" data-primary type="button" disabled={busy || !text.trim()} onClick={() => read(text)}>Baca data</button>}
    </DialogFooter>
  </>;
}
