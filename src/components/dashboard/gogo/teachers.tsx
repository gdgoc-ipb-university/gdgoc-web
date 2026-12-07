"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import { readableError } from "@/lib/draft-session";
import { isSnowflake } from "@/lib/gogo";
import { dateLabel, LoadingPanel } from "../../appreciation/shared";
import { ConfirmDialog, IconButton } from "../data-table";
import { PixelIcon } from "../../pixel-icons";

type Teacher = FunctionReturnType<typeof api.gogo.teachers>["teachers"][number];

function allowedByLine(teacher: Teacher) {
  if (teacher.allowedBy.via === "discord") return `di Discord${teacher.allowedBy.name ? ` oleh ${teacher.allowedBy.name}` : ""}`;
  return `di dashboard${teacher.allowedBy.name ? ` oleh ${teacher.allowedBy.name}` : ""}`;
}

/**
 * Owners and moderators: allow a member found by name or Discord username who linked Discord and joined the server, or
 * anyone by their Discord id. Each match shows its Discord username, as the members list does, to tell namesakes apart.
 */
function AllowForm() {
  const allow = useMutation(api.gogo.allowTeacher);
  const [search, setSearch] = useState("");
  const candidates = useQuery(api.gogo.teacherCandidates, search.trim().length >= 2 ? { search } : "skip");
  const [picked, setPicked] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const discordId = typed.trim() || picked;
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!isSnowflake(discordId)) { setError("Pilih anggota atau tulis ID Discord: 17 sampai 20 angka."); return; }
    setBusy(true);
    try { await allow({ discordId }); setPicked(""); setTyped(""); setSearch(""); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  return <form className="app-panel dash-gogo-allow" onSubmit={(event) => void submit(event)} noValidate>
    <h2>Izinkan pengajar</h2>
    <fieldset disabled={busy} className="dash-gogo-allow-fields">
      <div className="app-field"><label htmlFor="gogo-teacher-search">Cari anggota</label>
        <input id="gogo-teacher-search" type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPicked(""); }} placeholder="Nama atau username Discord" autoComplete="off" aria-describedby="gogo-teacher-search-hint" />
        <p className="field-hint" id="gogo-teacher-search-hint">Cari dengan nama atau username Discord. Hanya anggota yang sudah menautkan Discord dan bergabung ke server.</p>
        {candidates !== undefined && <fieldset className="dash-gogo-candidates"><legend className="sr-only">Hasil pencarian</legend>
          {candidates.length ? candidates.map((candidate) => <label key={candidate.discordId} className="dash-gogo-check">
            <input type="radio" name="gogo-teacher" checked={picked === candidate.discordId} onChange={() => { setPicked(candidate.discordId); setTyped(""); }} />
            <span className="dash-gogo-candidate">{candidate.name}{candidate.username && <>{" "}<small className="dash-discord-handle"><PixelIcon name="discord" size={12} /><span className="sr-only">Discord:</span>{" "}{candidate.username}</small></>}</span>
          </label>) : <p className="app-small" role="status">Tidak ada anggota yang cocok.</p>}
        </fieldset>}</div>
      <div className="app-field"><label htmlFor="gogo-teacher-id">Atau ID Discord</label>
        <input id="gogo-teacher-id" inputMode="numeric" value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="123456789012345678" aria-describedby="gogo-teacher-id-hint" />
        <p className="field-hint" id="gogo-teacher-id-hint">Untuk anggota server yang belum menautkan Discord di situs.</p></div>
    </fieldset>
    {error && <p className="field-error" role="alert">{error}</p>}
    <button type="submit" className="button button-blue" disabled={busy || !discordId}>{busy ? "Menyimpan…" : "Izinkan"}</button>
  </form>;
}

/** The members allowed to teach Gogo rules and jokes. Owners and Moderator Discord change them; admins see them. */
export function GogoTeachers() {
  const overview = useQuery(api.gogo.overview, {});
  const data = useQuery(api.gogo.teachers, {});
  const remove = useMutation(api.gogo.removeTeacher);
  const [removing, setRemoving] = useState<Teacher | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (data === undefined || overview === undefined) return <LoadingPanel label="Memuat pengajar Gogo…" />;
  const manages = overview.canManageTeachers;
  async function confirmRemove() {
    if (!removing) return;
    setBusy(true); setError("");
    try { await remove({ discordId: removing.discordId }); setRemoving(null); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  return <>
    <p className="dash-gogo-lead">Pengajar boleh mengajari Gogo aturan dan lelucon dengan kata pemicu, seperti &quot;imphnen&quot;, lewat Discord. Aturan yang sudah diajarkan tetap ada setelah pengajarnya dihapus; hapus aturannya di Ingatan. {manages ? "Administrator server juga bisa mengizinkan lewat /ingatan izinkan di Discord." : "Hanya pemilik dan moderator Discord yang bisa mengizinkan atau menghapus pengajar di sini."}</p>
    {manages && <AllowForm />}
    {!data.teachers.length ? <div className="app-empty"><h2>Belum ada pengajar.</h2><p>{manages ? "Izinkan anggota di atas, atau lewat Discord." : "Pemilik, moderator Discord, atau Administrator server bisa mengizinkan anggota."}</p></div>
      : <div className="dash-table-wrap" tabIndex={0} role="region" aria-label="Pengajar Gogo"><table className="dash-table dash-gogo-table">
        <thead><tr><th scope="col">Pengajar</th><th scope="col">ID Discord</th><th scope="col">Diizinkan</th>{manages && <th scope="col"><span className="sr-only">Aksi</span></th>}</tr></thead>
        <tbody>{data.teachers.map((teacher) => <tr key={teacher.discordId}>
          <td><strong>{teacher.name ?? "Tanpa nama"}</strong></td>
          <td className="dash-gogo-id">{teacher.discordId}</td>
          <td>{dateLabel(teacher.allowedAt)}, {allowedByLine(teacher)}</td>
          {manages && <td><IconButton icon="user-x" tone="danger" label={`Hapus pengajar ${teacher.name ?? teacher.discordId}`} onClick={() => { setError(""); setRemoving(teacher); }} /></td>}
        </tr>)}</tbody>
      </table></div>}
    <ConfirmDialog open={removing !== null} title="Hapus pengajar ini?" danger busy={busy} error={error} confirmLabel="Hapus"
      message={<>{removing?.name ?? removing?.discordId} tidak bisa lagi mengajari Gogo setelah Gogo tersambung berikutnya. Aturan yang sudah diajarkannya tetap ada.</>}
      onConfirm={() => void confirmRemove()} onClose={() => setRemoving(null)} />
  </>;
}
