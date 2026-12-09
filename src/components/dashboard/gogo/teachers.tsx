"use client";

import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import { readableError } from "@/lib/draft-session";
import { isSnowflake } from "@/lib/gogo";
import { dateLabel, LoadingPanel } from "../../appreciation/shared";
import { ConfirmDialog, IconButton, Pagination, useKeptResult } from "../data-table";
import { ListEmpty, ListSearch, useListParams, useServerPage } from "../list-tools";
import { SearchableSelect, type SearchOption } from "../../searchable-select";

type Teacher = FunctionReturnType<typeof api.gogo.teachers>["rows"][number];
const spec = {};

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
  const [picked, setPicked] = useState<SearchOption | null>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const discordId = typed.trim() || picked?.id || "";
  const options = candidates?.map((candidate): SearchOption => ({
    id: candidate.discordId, label: candidate.name, ...(candidate.username ? { detail: candidate.username, detailIcon: "discord", detailLabel: "Discord:" } : {}),
  }));
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!isSnowflake(discordId)) { setError("Pilih anggota atau tulis ID Discord: 17 sampai 20 angka."); return; }
    setBusy(true);
    try { await allow({ discordId }); setPicked(null); setTyped(""); setSearch(""); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  return <form className="app-panel dash-gogo-allow" onSubmit={(event) => void submit(event)} noValidate>
    <h2>Izinkan pengajar</h2>
    <fieldset disabled={busy} className="dash-gogo-allow-fields">
      <SearchableSelect id="gogo-teacher-search" label="Cari anggota" search={search} onSearchChange={setSearch} options={options}
        value={picked} onChange={(option) => { setPicked(option); if (option) setTyped(""); }} minSearch={2} placeholder="Nama atau username Discord"
        hint="Cari dengan nama atau username Discord. Hanya anggota yang sudah menautkan Discord dan bergabung ke server." emptyText="Tidak ada anggota yang cocok." />
      <div className="app-field"><label htmlFor="gogo-teacher-id">Atau ID Discord</label>
        <input id="gogo-teacher-id" inputMode="numeric" value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="123456789012345678" aria-describedby="gogo-teacher-id-hint" />
        <p className="field-hint" id="gogo-teacher-id-hint">Untuk anggota server yang belum menautkan Discord di situs.</p></div>
    </fieldset>
    {error && <p className="field-error" role="alert">{error}</p>}
    <button type="submit" className="button button-blue" disabled={busy || !discordId}>{busy ? "Menyimpan…" : "Izinkan"}</button>
  </form>;
}

/**
 * The members allowed to teach Gogo rules and jokes. Owners and Moderator Discord change them; admins see them. A page
 * at a time (#787), found by name or Discord ID (#685), all in the URL.
 */
export function GogoTeachers() {
  const overview = useQuery(api.gogo.overview, {});
  const list = useListParams(spec);
  const { search, page, pageSize } = list.state;
  const { data, reloading } = useKeptResult(useQuery(api.gogo.teachers, { search, page, pageSize }));
  useServerPage(list, data && !reloading ? data.page : undefined);
  const remove = useMutation(api.gogo.removeTeacher);
  const [removing, setRemoving] = useState<Teacher | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const top = useRef<HTMLDivElement>(null);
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
    {!data.all ? <ListEmpty title="Belum ada pengajar.">{manages ? "Izinkan anggota di atas, atau lewat Discord." : "Pemilik, moderator Discord, atau Administrator server bisa mengizinkan anggota."}</ListEmpty> : <>
      <h2 className="dash-gogo-list-title">Pengajar yang diizinkan <span className="dash-state-count">{data.all}</span></h2>
      <div className="dash-toolbar dash-review-toolbar" role="search" aria-label="Cari pengajar">
        <ListSearch id="gogo-teacher-list-search" label="Cari nama atau ID Discord pengajar" value={list.input} onChange={list.setInput} />
      </div>
      {!data.total ? <ListEmpty title="Tidak ada pengajar yang cocok." onReset={list.reset} resetLabel="Hapus pencarian">Tidak ada nama atau ID Discord pengajar yang cocok dengan “{search}”.</ListEmpty>
        : <>
          <div ref={top} className="dash-table-wrap" tabIndex={0} role="region" aria-label="Pengajar Gogo"><table className="dash-table dash-gogo-table" aria-busy={reloading}>
            <thead><tr><th scope="col">Pengajar</th><th scope="col">ID Discord</th><th scope="col">Diizinkan</th>{manages && <th scope="col"><span className="sr-only">Aksi</span></th>}</tr></thead>
            <tbody>{data.rows.map((teacher) => <tr key={teacher.discordId}>
              <td><strong>{teacher.name ?? "Tanpa nama"}</strong></td>
              <td className="dash-gogo-id">{teacher.discordId}</td>
              <td>{dateLabel(teacher.allowedAt)}, {allowedByLine(teacher)}</td>
              {manages && <td><IconButton icon="user-x" tone="danger" label={`Hapus pengajar ${teacher.name ?? teacher.discordId}`} onClick={() => { setError(""); setRemoving(teacher); }} /></td>}
            </tr>)}</tbody>
          </table></div>
          <Pagination label="Halaman pengajar" noun="pengajar" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
            onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
        </>}
    </>}
    <ConfirmDialog open={removing !== null} title="Hapus pengajar ini?" danger busy={busy} error={error} confirmLabel="Hapus"
      message={<>{removing?.name ?? removing?.discordId} tidak bisa lagi mengajari Gogo setelah Gogo tersambung berikutnya. Aturan yang sudah diajarkannya tetap ada.</>}
      onConfirm={() => void confirmRemove()} onClose={() => setRemoving(null)} />
  </>;
}
