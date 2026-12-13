"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@/lib/backend/hooks";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/lib/backend/api";
import { elysia } from "@/lib/backend/config";
import { readableError } from "@/lib/draft-session";
import { pageOf } from "@/lib/list-params";
import { divisions } from "@/lib/onboarding";
import { normalizePermissions, permissionCatalog, permissionEntry, permissionGroups, permissions, permissionsIn, roleLimits, type Permission } from "@/lib/permissions";
import { LoadingPanel } from "../appreciation/shared";
import { PixelIcon } from "../pixel-icons";
import { SearchableSelect, type SearchOption } from "../searchable-select";
import { Select } from "../select";
import { ConfirmDialog, Pagination } from "./data-table";
import { useListParams, useServerPage } from "./list-tools";
import { NoAccess } from "./no-access";
import { ViewAsButton } from "./view-as-picker";
import { can, useDashboardViewer } from "./viewer";

type Role = FunctionReturnType<typeof api.roles.list>[number];
type Detail = NonNullable<FunctionReturnType<typeof api.roles.get>>;
type RoleValues = { name: string; description: string; permissions: Permission[]; tagDivision: string | null };

const isPrivate = (key: Permission) => Boolean(permissionEntry(key).personalData);
const privateCount = (keys: readonly Permission[]) => keys.filter(isPrivate).length;
const label = (key: Permission) => `“${permissionCatalog[key].label}”`;
const tagLabel = (division: string) => `Core Team & BoD ${division}`;
/** The tag select's "given by hand" choice; an empty value would show as the placeholder. */
const NO_TAG = "none";

/** What a role opens, in one line: its keys, those that show personal data, and who holds it. */
function RoleFacts({ role }: { role: Pick<Role, "permissions" | "members" | "tagDivision"> }) {
  const personal = privateCount(role.permissions);
  return <p className="dash-roles-facts">
    <span>{role.permissions.length ? `${role.permissions.length} izin` : "Tanpa izin"}</span>
    {personal > 0 && <span data-private><PixelIcon name="eye" size={14} />{personal} membuka data pribadi</span>}
    <span>{role.tagDivision ? `${role.members} anggota lewat tag` : role.members ? `${role.members} anggota` : "Belum diberikan"}</span>
  </p>;
}

function RoleBadges({ role }: { role: Pick<Role, "system" | "tagDivision"> }) {
  if (!role.system && !role.tagDivision) return null;
  return <span className="dash-badges">
    {role.system && <span className="dash-role">Bawaan</span>}
    {role.tagDivision && <span className="dash-role" data-role="auto">Otomatis · {role.tagDivision}</span>}
  </span>;
}

const pageSpec = {};

/**
 * Holders of `roles.manage` (#701): every role, owners first as configuration, each opening its own page. The roles,
 * at most 50, load at once and page in the browser (#787), with the page in the URL.
 */
export function RolesPage() {
  const viewer = useDashboardViewer();
  const roles = useQuery(api.roles.list, can(viewer, "roles.manage") ? {} : "skip");
  const list = useListParams(pageSpec);
  const shown = roles && pageOf(roles, list.state.page, list.state.pageSize);
  useServerPage(list, shown?.page);
  const top = useRef<HTMLUListElement>(null);
  if (!can(viewer, "roles.manage")) return <NoAccess permission="roles.manage" />;
  const full = roles !== undefined && roles.length >= roleLimits.roles;
  return <>
    <div className="dash-intro dash-intro-action"><div><h1>Peran.</h1>
      <p>Setiap peran adalah kumpulan izin. Anggota memegang gabungan izin dari semua perannya selama akunnya aktif, jadi mengubah peran langsung mengubah akses semua pemegangnya. Kamu hanya bisa memberi atau mencabut izin yang kamu pegang sendiri.</p></div>
      {!full && <Link className="button button-blue" href="/dashboard/peran/baru"><PixelIcon name="plus" size={18} />Buat peran</Link>}
    </div>
    {full && <p className="app-notice" role="status">Sudah ada {roleLimits.roles} peran, batas yang bisa dibuat. Hapus peran yang tidak dipakai lagi untuk membuat yang baru.</p>}
    {shown === undefined ? <LoadingPanel label="Memuat peran…" /> : <><ul ref={top} className="dash-roles">
      <li className="dash-roles-item" data-kind="owner">
        <div className="dash-roles-head"><h2>Pemilik</h2><span className="dash-badges"><span className="dash-role" data-role="owner">Konfigurasi server</span></span></div>
        <p>Memegang semua izin. Ditentukan lewat konfigurasi server, jadi tidak diberikan, dicabut, atau diubah di sini.</p>
        <p className="dash-roles-facts"><span>Semua {permissions.length} izin</span></p>
      </li>
      {shown.rows.map((role) => <li key={role.id} className="dash-roles-item">
        <div className="dash-roles-head"><h2><Link href={`/dashboard/peran/${role.id}`}>{role.name}</Link></h2><RoleBadges role={role} /></div>
        {role.description && <p>{role.description}</p>}
        <RoleFacts role={role} />
        <PixelIcon name="chevron-right" size={20} className="dash-roles-go" />
      </li>)}
    </ul>
    {shown.total > 0 && <Pagination label="Halaman peran" noun="peran" page={shown.page} pageCount={shown.pageCount} pageSize={shown.pageSize} total={shown.total}
      onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />}</>}
    {roles?.length === 0 && <div className="app-empty"><h2>Peran bawaan belum dibuat.</h2><p>{elysia
      ? "Pilih “Buat peran” untuk mengatur izin anggota."
      : <>Jalankan <code>npx convex run access:seedRoles</code> sekali di server ini untuk membuat peran yang meniru akses lama.</>}</p></div>}
  </>;
}

const blank: RoleValues = { name: "", description: "", permissions: [], tagDivision: null };

export function NewRolePage() {
  const viewer = useDashboardViewer();
  const router = useRouter();
  const create = useMutation(api.roles.create);
  if (!can(viewer, "roles.manage")) return <NoAccess permission="roles.manage" />;
  return <>
    <Link className="text-button app-back" href="/dashboard/peran"><PixelIcon name="arrow-left" size={24} />Semua peran</Link>
    <div className="dash-intro"><h1>Buat peran.</h1>
      <p>Beri nama yang menjelaskan tugasnya, lalu pilih izin secukupnya. Peran baru belum dipegang siapa pun sampai diberikan ke anggota.</p></div>
    <RoleForm initial={blank} given={0} submitLabel="Buat peran" onCancel={() => router.push("/dashboard/peran")}
      onSave={async (values) => { const id = await create(values); router.push(`/dashboard/peran/${id}`); }} />
  </>;
}

/** One role: who holds it, its form, and deleting it. */
export function RolePage({ id }: { id: string }) {
  const viewer = useDashboardViewer();
  const router = useRouter();
  const role = useQuery(api.roles.get, can(viewer, "roles.manage") ? { id } : "skip");
  const update = useMutation(api.roles.update);
  const remove = useMutation(api.roles.remove);
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const back = <Link className="text-button app-back" href="/dashboard/peran"><PixelIcon name="arrow-left" size={24} />Semua peran</Link>;
  if (!can(viewer, "roles.manage")) return <NoAccess permission="roles.manage" />;
  if (role === undefined) return <LoadingPanel label="Memuat peran…" />;
  if (role === null) return <>{back}<div className="app-empty"><h1>Peran tidak ditemukan.</h1><p>Peran ini mungkin sudah dihapus. Kembali ke daftar untuk melihat peran yang ada.</p></div></>;
  const initial: RoleValues = { name: role.name, description: role.description, permissions: role.permissions, tagDivision: role.tagDivision };
  // The server gives, takes or deletes a role only for a caller who holds every key it carries.
  const lacking = role.permissions.filter((key) => !viewer.permissions.includes(key));
  async function erase() {
    setBusy(true); setError("");
    try { await remove({ id: role!.id }); router.push("/dashboard/peran"); }
    catch (caught) { setError(readableError(caught)); setBusy(false); }
  }
  return <>
    {back}
    <div className="dash-intro dash-intro-action"><div><h1>{role.name}</h1>
      <p>{role.system ? "Peran bawaan, dibuat untuk meniru akses sebelum ada peran. Namanya, deskripsinya, dan izinnya bisa diubah, tetapi peran ini tidak bisa dihapus." : "Perubahan langsung berlaku untuk semua pemegang peran ini."}</p>
      <RoleBadges role={role} /></div>
      <ViewAsButton target={{ kind: "role", roleId: role.id }} label="Lihat sebagai peran ini" /></div>
    <RoleHolders role={role} lacking={lacking} />
    <RoleForm key={role.id} initial={initial} given={role.members.length} submitLabel="Simpan perubahan" onCancel={() => router.push("/dashboard/peran")}
      saved={saved} onChange={() => setSaved(false)}
      onSave={async (values) => { await update({ id: role.id, ...values }); setSaved(true); }} />
    {!role.system && <section className="dash-delete-account" aria-labelledby="delete-role-title">
      <h2 id="delete-role-title">Hapus peran</h2>
      <p className="app-small">{role.members.length ? `${role.members.length} anggota langsung kehilangan izin dari peran ini.` : role.tagDivision ? `Core Team dan BoD ${role.tagDivision} langsung kehilangan izin dari peran ini.` : "Peran ini belum diberikan ke siapa pun."} Riwayat akses tetap mencatat peran ini dan siapa saja yang pernah memegangnya.</p>
      {lacking.length ? <p className="app-small dash-holders-locked"><PixelIcon name="lock" size={14} />Butuh semua izin peran ini, dan kamu tidak memegang {lacking.map(label).join(", ")}.</p>
        : <button type="button" className="text-button text-danger" onClick={() => setDeleting(true)}>Hapus peran {role.name}</button>}
    </section>}
    <ConfirmDialog open={deleting} title={`Hapus peran “${role.name}”?`} confirmLabel="Hapus peran" danger busy={busy} error={error}
      message={role.members.length ? `${role.members.length} anggota langsung kehilangan izinnya. Tindakan ini tidak bisa dibatalkan.` : "Tindakan ini tidak bisa dibatalkan."}
      onClose={() => { setDeleting(false); setError(""); }} onConfirm={() => void erase()} />
  </>;
}

const since = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });

/**
 * Who holds a role: by tag, listed apart and changed on the members' pages; by hand, given and taken here. The holders,
 * bounded by the chapter's staff, load at once and page in the browser (#787), with the page in the URL.
 */
function RoleHolders({ role, lacking }: { role: Detail; lacking: Permission[] }) {
  const viewer = useDashboardViewer();
  const list = useListParams(pageSpec);
  const holders = role.tagDivision ? role.byTag : role.members;
  const shown = pageOf(holders, list.state.page, list.state.pageSize);
  useServerPage(list, shown.page);
  const top = useRef<HTMLUListElement>(null);
  const pager = shown.total > 0 && <Pagination label="Halaman pemegang" noun="pemegang" page={shown.page} pageCount={shown.pageCount} pageSize={shown.pageSize} total={shown.total}
    onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />;
  const assign = useMutation(api.roles.assign);
  const unassign = useMutation(api.roles.unassign);
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<SearchOption | null>(null);
  const [taking, setTaking] = useState<Detail["members"][number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [takeError, setTakeError] = useState("");
  const [done, setDone] = useState("");
  const term = search.trim();
  const open = !role.tagDivision && !lacking.length;
  const found = useQuery(api.roles.candidates, open && term.length >= 2 ? { roleId: role.id, search: term } : "skip");
  const options = found?.map((row) => ({ id: row.ownerId, label: row.name, detail: row.tag }));
  const name = (holder: { ownerId: string; name: string }) => can(viewer, "members.view") ? <Link href={`/dashboard/anggota/${holder.ownerId}`}>{holder.name}</Link> : holder.name;

  async function give(event: FormEvent) {
    event.preventDefault();
    if (!picked) { setError("Cari lalu pilih anggota yang akan diberi peran ini."); return; }
    setBusy(true); setError(""); setDone("");
    try { await assign({ roleId: role.id, ownerId: picked.id }); setDone(`Peran diberikan ke ${picked.label}.`); setPicked(null); setSearch(""); }
    catch (caught) { setError(readableError(caught)); }
    finally { setBusy(false); }
  }
  async function take() {
    if (!taking) return;
    setBusy(true); setTakeError(""); setDone("");
    try { await unassign({ roleId: role.id, ownerId: taking.ownerId }); setDone(`Peran dicabut dari ${taking.name}.`); setTaking(null); }
    catch (caught) { setTakeError(readableError(caught)); }
    finally { setBusy(false); }
  }

  return <section className="dash-reviewers dash-holders" aria-labelledby="holders-title">
    <h2 id="holders-title">Pemegang</h2>
    {role.tagDivision ? <>
      <p className="app-small">Otomatis untuk Core Team dan BoD {role.tagDivision} yang tagnya sudah dikonfirmasi pengurus, {role.byTag.length ? `${role.byTag.length} anggota sekarang` : "belum ada sekarang"}. Tag diatur di halaman anggota, jadi peran ini tidak diberikan satu per satu.</p>
      {role.byTag.length > 0 && <><ul ref={top} className="dash-holder-names">{(shown.rows as Detail["byTag"]).map((holder) => <li key={holder.ownerId}>{name(holder)}</li>)}</ul>{pager}</>}
    </> : <>
      <p className="app-small">{role.members.length ? `${role.members.length} anggota memegang peran ini.` : "Belum diberikan ke siapa pun."} Izinnya berlaku begitu diberikan dan hilang begitu dicabut.</p>
      {role.members.length > 0 && <><ul ref={top} className="dash-reviewer-list">{(shown.rows as Detail["members"]).map((holder) => <li key={holder.ownerId}>
        <span className="dash-holder">{name(holder)}<small className="app-small">Sejak {since.format(holder.since)}{!holder.active && " · akun nonaktif"}</small></span>
        {!lacking.length && <button type="button" className="text-button text-danger" disabled={busy} onClick={() => { setTaking(holder); setTakeError(""); }} aria-label={`Cabut peran dari ${holder.name}`}>Cabut</button>}
      </li>)}</ul>{pager}</>}
      {lacking.length > 0 ? <p className="app-small dash-holders-locked"><PixelIcon name="lock" size={14} />Memberi atau mencabut peran ini butuh semua izinnya, dan kamu tidak memegang {lacking.map(label).join(", ")}.</p>
        : <form className="dash-holder-add" onSubmit={give} noValidate>
          <SearchableSelect id="holder-search" label="Beri ke anggota" search={search} onSearchChange={(text) => { setSearch(text); setError(""); }}
            options={options} value={picked} onChange={(option) => { setPicked(option); setError(""); }} minSearch={2} placeholder="Cari nama anggota" error={error}
            emptyText="Tidak ada anggota aktif dengan nama itu yang belum memegang peran ini." disabled={busy} />
          <button className="button button-blue" type="submit" disabled={busy}>{busy && !taking ? "Memberi…" : "Beri peran"}</button>
        </form>}
    </>}
    <p className="app-small" role="status">{done}</p>
    <ConfirmDialog open={taking !== null} title="Cabut peran?" confirmLabel="Cabut peran" danger busy={busy} error={takeError}
      message={taking ? `${taking.name} langsung kehilangan izin dari “${role.name}”. Peran ini bisa diberikan lagi kapan saja.` : ""}
      onClose={() => { setTaking(null); setTakeError(""); }} onConfirm={() => void take()} />
  </section>;
}

/**
 * The Peran section of a member's page (#701), for holders of `roles.manage`: the roles they hold, by hand or by tag,
 * taking one back after asking, and giving one the viewer holds every key of.
 */
export function MemberRoles({ ownerId, name }: { ownerId: string; name: string }) {
  const viewer = useDashboardViewer();
  const data = useQuery(api.roles.memberRoles, can(viewer, "roles.manage") ? { ownerId } : "skip");
  const assign = useMutation(api.roles.assign);
  const unassign = useMutation(api.roles.unassign);
  const [chosen, setChosen] = useState("");
  const [taking, setTaking] = useState<{ id: Detail["id"]; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [takeError, setTakeError] = useState("");
  const [done, setDone] = useState("");
  if (!can(viewer, "roles.manage") || data === null) return null;
  const holds = (keys: readonly Permission[]) => keys.every((key) => viewer.permissions.includes(key));
  const held = data?.roles.filter((role) => role.held) ?? [];
  const offered = data?.roles.filter((role) => !role.held && !role.tagDivision && holds(role.permissions)) ?? [];

  async function give(event: FormEvent) {
    event.preventDefault();
    const role = offered.find((item) => item.id === chosen);
    if (!role) { setError("Pilih peran yang akan diberikan."); return; }
    setBusy(true); setError(""); setDone("");
    try { await assign({ roleId: role.id, ownerId }); setDone(`${role.name} diberikan ke ${name}.`); setChosen(""); }
    catch (caught) { setError(readableError(caught)); }
    finally { setBusy(false); }
  }
  async function take() {
    if (!taking) return;
    setBusy(true); setTakeError(""); setDone("");
    try { await unassign({ roleId: taking.id, ownerId }); setDone(`${taking.name} dicabut dari ${name}.`); setTaking(null); }
    catch (caught) { setTakeError(readableError(caught)); }
    finally { setBusy(false); }
  }

  return <section className="dash-member-roles" id="peran" aria-labelledby="member-roles">
    <div className="app-section-heading"><h2 id="member-roles">Peran</h2><Link className="text-button" href="/dashboard/peran">Semua peran</Link></div>
    {data === undefined ? <LoadingPanel label="Memuat peran…" /> : data.owner ? <p className="app-small">Pemilik memegang semua izin lewat konfigurasi server, jadi tidak diberi peran.</p> : <>
      <p className="app-small">{!data.active ? "Akun ini nonaktif, jadi semua perannya ditangguhkan sampai diaktifkan kembali." : held.length ? `Memegang ${held.length} peran. Izinnya gabungan dari semuanya.` : "Belum memegang peran apa pun, jadi tidak membuka halaman pengurus."}</p>
      {held.length > 0 && <ul className="dash-reviewer-list">{held.map((role) => <li key={role.id}>
        <span className="dash-holder"><Link href={`/dashboard/peran/${role.id}`}>{role.name}</Link>
          <small className="app-small">{role.held === "tag" ? `Otomatis lewat tag ${role.tagDivision}` : `Sejak ${since.format(role.since!)}`}{role.held === "hand" && !holds(role.permissions) && " · butuh izin yang tidak kamu pegang untuk mencabutnya"}</small></span>
        {role.held === "hand" && holds(role.permissions) && <button type="button" className="text-button text-danger" disabled={busy} onClick={() => { setTaking({ id: role.id, name: role.name }); setTakeError(""); }} aria-label={`Cabut ${role.name}`}>Cabut</button>}
      </li>)}</ul>}
      {data.active && (offered.length ? <form className="dash-holder-add" onSubmit={give} noValidate>
        <Select<string> id="member-role" label="Beri peran" value={chosen} placeholder="Pilih peran" error={error} disabled={busy}
          onChange={(value) => { setChosen(value); setError(""); }} options={offered.map((role) => ({ value: role.id, label: role.name }))} />
        <button className="button button-blue" type="submit" disabled={busy}>{busy && !taking ? "Memberi…" : "Beri peran"}</button>
      </form> : <p className="app-small">Tidak ada peran lain yang bisa kamu berikan: peran otomatis datang dari tag, dan peran lain butuh semua izinnya.</p>)}
    </>}
    <p className="app-small" role="status">{done}</p>
    <ConfirmDialog open={taking !== null} title="Cabut peran?" confirmLabel="Cabut peran" danger busy={busy} error={takeError}
      message={taking ? `${name} langsung kehilangan izin dari “${taking.name}”. Peran ini bisa diberikan lagi kapan saja.` : ""}
      onClose={() => { setTaking(null); setTakeError(""); }} onConfirm={() => void take()} />
  </section>;
}

type KeyState = { checked: boolean; disabled: boolean; note: string; kind: "free" | "along" | "locked" };

/**
 * How one key shows: ticked when chosen or brought along by a chosen key that needs it (and then fixed), and locked when
 * the viewer does not hold it, or holds it but not a key it needs, since the server refuses giving what one doesn't hold.
 */
function keyState(key: Permission, effective: ReadonlySet<Permission>, held: ReadonlySet<Permission>): KeyState {
  const checked = effective.has(key);
  const needs = permissionEntry(key).requires ?? [];
  if (!held.has(key)) return { checked, disabled: true, kind: "locked", note: "Kamu tidak memegang izin ini, jadi tidak bisa menambah atau mencabutnya." };
  const missing = needs.filter((need) => !held.has(need as Permission)) as Permission[];
  if (!checked && missing.length) return { checked, disabled: true, kind: "locked", note: `Butuh ${missing.map(label).join(", ")}, yang tidak kamu pegang.` };
  const by = [...effective].filter((other) => (permissionEntry(other).requires ?? []).includes(key));
  if (checked && by.length) return { checked, disabled: true, kind: "along", note: `Ikut dengan ${by.map(label).join(", ")}.` };
  return { checked, disabled: false, kind: "free", note: "" };
}

/** `saved` is said in the bar by the save button, where the eye is after saving a long form. */
function RoleForm({ initial, given, submitLabel, saved = false, onSave, onCancel, onChange }: {
  initial: RoleValues; given: number; submitLabel: string; saved?: boolean; onSave: (values: RoleValues) => Promise<void>; onCancel: () => void; onChange?: () => void;
}) {
  const viewer = useDashboardViewer();
  const held = useMemo(() => new Set<Permission>(viewer.permissions), [viewer.permissions]);
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [tag, setTag] = useState(initial.tagDivision ?? NO_TAG);
  const [chosen, setChosen] = useState(() => new Set<Permission>(initial.permissions));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nameError, setNameError] = useState("");
  const effective = useMemo(() => new Set(normalizePermissions(chosen)), [chosen]);
  const keys = permissions.filter((key) => effective.has(key));
  const personal = privateCount(keys);
  // A tag rule gives or takes the role for a whole division, so the server asks for every key it had and will have.
  const tagLocked = [...initial.permissions, ...keys].some((key) => !held.has(key));
  const tagHint = given > 0 && !initial.tagDivision ? `Peran ini sudah diberikan langsung ke ${given} anggota, jadi tidak bisa otomatis. Cabut dulu dari mereka, atau buat peran baru untuk tag.`
    : tagLocked ? "Mengubah aturan ini memberi atau mencabut peran untuk satu divisi, jadi butuh semua izin peran ini."
    : "Pemegangnya otomatis: Core Team dan BoD divisi itu yang tagnya sudah dikonfirmasi pengurus. Peran otomatis tidak diberikan satu per satu.";

  const touch = () => { setError(""); onChange?.(); };
  function toggle(key: Permission, on: boolean) {
    touch();
    setChosen((current) => { const next = new Set(current); if (on) next.add(key); else next.delete(key); return next; });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) { setNameError("Isi nama peran."); document.getElementById("role-name")?.focus(); return; }
    setBusy(true); setError("");
    try { await onSave({ name, description, permissions: keys, tagDivision: tag === NO_TAG ? null : tag }); }
    catch (caught) { setError(readableError(caught)); }
    finally { setBusy(false); }
  }

  return <form className="app-form dash-form dash-role-form" onSubmit={submit} noValidate><fieldset disabled={busy}><legend className="sr-only">Peran</legend>
    <div className="app-field">
      <label htmlFor="role-name">Nama peran <span className="field-required" aria-hidden="true">*</span></label>
      <input id="role-name" value={name} maxLength={roleLimits.name} required aria-invalid={Boolean(nameError)} aria-describedby={nameError ? "role-name-error" : "role-name-hint"}
        onChange={(event) => { setName(event.target.value); setNameError(""); touch(); }} autoComplete="off" />
      {nameError ? <p className="field-error" id="role-name-error">{nameError}</p> : <p className="field-hint" id="role-name-hint">Contoh: Humas Tech League. Nama tidak boleh sama dengan peran lain.</p>}
    </div>
    <div className="app-field">
      <label htmlFor="role-description">Deskripsi <span className="app-small">(opsional)</span></label>
      <textarea id="role-description" value={description} maxLength={roleLimits.description} rows={2} aria-describedby="role-description-hint"
        onChange={(event) => { setDescription(event.target.value); touch(); }} />
      <p className="field-hint" id="role-description-hint">Untuk siapa peran ini dan apa tugasnya, agar pengurus lain tahu kapan memberikannya.</p>
    </div>

    <section className="dash-keys" aria-labelledby="role-keys-title">
      <h2 id="role-keys-title">Izin</h2>
      <p className="field-hint">Izin yang dibutuhkan izin lain ikut tercentang. Izin bertanda <strong>Data pribadi</strong> membuka data anggota dan peserta, termasuk siswa SMA dan SMK yang belum 18 tahun, jadi berikan seperlunya.</p>
      {permissionGroups.map((group) => {
        const inGroup = permissionsIn(group.key);
        return <fieldset key={group.key} className="dash-keys-group">
          <legend>{group.label}<span aria-hidden="true">{inGroup.filter((key) => effective.has(key)).length} dari {inGroup.length}</span></legend>
          <ul>{inGroup.map((key) => {
            const state = keyState(key, effective, held);
            const entry = permissionCatalog[key];
            return <li key={key}><label className="dash-key" data-kind={state.kind}>
              <input type="checkbox" checked={state.checked} disabled={state.disabled} onChange={(event) => toggle(key, event.target.checked)} aria-describedby={`key-${key}-text`} />
              <span className="dash-key-name">{entry.label}{isPrivate(key) && <span className="dash-key-private"><PixelIcon name="eye" size={14} />Data pribadi</span>}</span>
              <span className="dash-key-text" id={`key-${key}-text`}>{entry.description}
                {state.note && <span className="dash-key-note"><PixelIcon name={state.kind === "locked" ? "lock" : "link"} size={14} />{state.note}</span>}</span>
            </label></li>;
          })}</ul>
        </fieldset>;
      })}
    </section>

    <Select<string> id="role-tag" label="Otomatis untuk tag" value={tag} onChange={(value) => { setTag(value); touch(); }}
      disabled={tagLocked || (given > 0 && !initial.tagDivision)} hint={tagHint}
      options={[{ value: NO_TAG, label: "Tidak, diberikan langsung" }, ...divisions.map((division) => ({ value: division, label: tagLabel(division) }))]} />

    <div className="dash-role-savebar">
      {error && <p className="app-notice" role="alert">{error}</p>}
      <p role="status">{saved && <span className="dash-role-saved"><PixelIcon name="check" size={16} />Tersimpan dan sudah berlaku.</span>}{keys.length ? <>{keys.length} izin dipilih{personal > 0 && <>, <strong>{personal} membuka data pribadi</strong></>}.</> : "Belum ada izin: peran ini tidak membuka halaman pengurus mana pun."}</p>
      <div className="dash-form-actions"><button type="button" className="text-button" onClick={onCancel}>Batal</button>
        <button className="button button-blue" type="submit">{busy ? "Menyimpan…" : submitLabel}</button></div>
    </div>
  </fieldset></form>;
}
