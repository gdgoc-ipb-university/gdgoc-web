"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { readableError } from "@/lib/draft-session";
import { divisions } from "@/lib/onboarding";
import { normalizePermissions, permissionCatalog, permissionEntry, permissionGroups, permissions, permissionsIn, roleLimits, type Permission } from "@/lib/permissions";
import { LoadingPanel } from "../appreciation/shared";
import { PixelIcon } from "../pixel-icons";
import { Select } from "../select";
import { NoAccess } from "./no-access";
import { can, useDashboardViewer } from "./viewer";

type Role = FunctionReturnType<typeof api.roles.list>[number];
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

/** Holders of `roles.manage` (#701): every role, owners first as configuration, each opening its own page. */
export function RolesPage() {
  const viewer = useDashboardViewer();
  const roles = useQuery(api.roles.list, can(viewer, "roles.manage") ? {} : "skip");
  if (!can(viewer, "roles.manage")) return <NoAccess permission="roles.manage" />;
  const full = roles !== undefined && roles.length >= roleLimits.roles;
  return <>
    <div className="dash-intro dash-intro-action"><div><h1>Peran.</h1>
      <p>Setiap peran adalah kumpulan izin. Anggota memegang gabungan izin dari semua perannya selama akunnya aktif, jadi mengubah peran langsung mengubah akses semua pemegangnya. Kamu hanya bisa memberi atau mencabut izin yang kamu pegang sendiri.</p></div>
      {!full && <Link className="button button-blue" href="/dashboard/peran/baru"><PixelIcon name="plus" size={18} />Buat peran</Link>}
    </div>
    {full && <p className="app-notice" role="status">Sudah ada {roleLimits.roles} peran, batas yang bisa dibuat. Hapus peran yang tidak dipakai lagi untuk membuat yang baru.</p>}
    {roles === undefined ? <LoadingPanel label="Memuat peran…" /> : <ul className="dash-roles">
      <li className="dash-roles-item" data-kind="owner">
        <div className="dash-roles-head"><h2>Pemilik</h2><span className="dash-badges"><span className="dash-role" data-role="owner">Konfigurasi server</span></span></div>
        <p>Memegang semua izin. Ditentukan lewat konfigurasi server, jadi tidak diberikan, dicabut, atau diubah di sini.</p>
        <p className="dash-roles-facts"><span>Semua {permissions.length} izin</span></p>
      </li>
      {roles.map((role) => <li key={role.id} className="dash-roles-item">
        <div className="dash-roles-head"><h2><Link href={`/dashboard/peran/${role.id}`}>{role.name}</Link></h2><RoleBadges role={role} /></div>
        {role.description && <p>{role.description}</p>}
        <RoleFacts role={role} />
        <PixelIcon name="chevron-right" size={20} className="dash-roles-go" />
      </li>)}
    </ul>}
    {roles?.length === 0 && <div className="app-empty"><h2>Peran bawaan belum dibuat.</h2><p>Jalankan <code>npx convex run access:seedRoles</code> sekali di server ini untuk membuat peran yang meniru akses lama.</p></div>}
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

/** One role: its editor now, its members beside it later in #701. */
export function RolePage({ id }: { id: string }) {
  const viewer = useDashboardViewer();
  const router = useRouter();
  const role = useQuery(api.roles.get, can(viewer, "roles.manage") ? { id } : "skip");
  const update = useMutation(api.roles.update);
  const [saved, setSaved] = useState(false);
  const back = <Link className="text-button app-back" href="/dashboard/peran"><PixelIcon name="arrow-left" size={24} />Semua peran</Link>;
  if (!can(viewer, "roles.manage")) return <NoAccess permission="roles.manage" />;
  if (role === undefined) return <LoadingPanel label="Memuat peran…" />;
  if (role === null) return <>{back}<div className="app-empty"><h1>Peran tidak ditemukan.</h1><p>Peran ini mungkin sudah dihapus. Kembali ke daftar untuk melihat peran yang ada.</p></div></>;
  const initial: RoleValues = { name: role.name, description: role.description, permissions: role.permissions, tagDivision: role.tagDivision };
  return <>
    {back}
    <div className="dash-intro"><h1>{role.name}</h1>
      <p>{role.system ? "Peran bawaan, dibuat untuk meniru akses sebelum ada peran. Namanya, deskripsinya, dan izinnya bisa diubah, tetapi peran ini tidak bisa dihapus." : "Perubahan langsung berlaku untuk semua pemegang peran ini."}</p>
      <RoleBadges role={role} /></div>
    <RoleForm key={role.id} initial={initial} given={role.members.length} submitLabel="Simpan perubahan" onCancel={() => router.push("/dashboard/peran")}
      saved={saved} onChange={() => setSaved(false)}
      onSave={async (values) => { await update({ id: role.id, ...values }); setSaved(true); }} />
  </>;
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
