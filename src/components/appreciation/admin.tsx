"use client";

import { useRef, useState } from "react";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { achievementLevels, isQueueFilterActive, queueSearchLimits, statusLabels, type QueueFilter } from "@/lib/appreciation";
import { readableError } from "@/lib/draft-session";
import { editorDoc, richText, type RichDoc } from "@/lib/rich-text";
import { LoadingPanel, RecordDetails, StatusBadge, dateLabel } from "./shared";
import { Arrow } from "../icons";
import { Select } from "../select";
import { RichTextView } from "../rich-text-view";
import { RichTextEditor } from "../dashboard/rich-text-editor";
import { ListEmpty, ListSearch, StateTabs, useListParams } from "../dashboard/list-tools";
import { useKeptResult } from "../dashboard/data-table";
import type { ListSpec } from "@/lib/list-params";

type QueueRow = FunctionReturnType<typeof api.appreciations.queue>["page"][number];
const queueStatuses = ["submitted", "reviewing", "revision", "published"] as const;
type QueueStatus = (typeof queueStatuses)[number];
type Level = "all" | (typeof achievementLevels)[number];
// The tab, search and level live in the URL (#685): `?status=`, `?q=` and `?level=`.
const listSpec: ListSpec<{ status: QueueStatus; level: Level }> = { status: queueStatuses, level: ["all", ...achievementLevels] };
const levels = [{ value: "all", label: "Semua tingkat" }, ...achievementLevels.map((level) => ({ value: level, label: level }))] as const;

/** Review queue for the Media & Creative reviewers, rendered inside the dashboard. */
export function AppreciationReview() {
  return <><div className="admin-intro"><p className="eyebrow">MEDIA & CREATIVE · GDGOC IPB</p><h1>Ruang apresiasi.</h1><p>Tinjau informasi, beri catatan, lalu catat link apresiasi yang sudah dipost.</p></div><ReviewQueue /></>;
}

function ReviewQueue() {
  const list = useListParams(listSpec);
  const { search, filters: { status, level } } = list.state;
  const filter: QueueFilter = { search, level: level === "all" ? "" : level, campus: "" };
  return <section aria-label="Antrean apresiasi">
    <div className="dash-toolbar dash-review-toolbar" role="search" aria-label="Cari kiriman">
      <ListSearch id="review-search" label="Cari prestasi, pengirim atau kampus" value={list.input} onChange={list.setInput} />
      <Select variant="inline" id="review-level" label="Tingkat" value={level} onChange={(value) => list.filter("level", value)} options={levels} />
    </div>
    <StateTabs label="Status kiriman" value={status} onChange={(value) => list.filter("status", value)} tabs={queueStatuses.map((value) => ({ value, label: statusLabels[value] }))} />
    {isQueueFilterActive(filter) ? <FilteredQueue status={status} filter={filter} onReset={list.reset} /> : <PagedQueue status={status} />}
  </section>;
}

function EmptyQueue({ status }: { status: QueueStatus }) {
  return <ListEmpty title="Belum ada kiriman di sini.">Kiriman dengan status {statusLabels[status].toLowerCase()} akan muncul di daftar ini.</ListEmpty>;
}

function PagedQueue({ status }: { status: QueueStatus }) {
  const queue = usePaginatedQuery(api.appreciations.queue, { status }, { initialNumItems: 12 });
  return <>
    {queue.status === "LoadingFirstPage" ? <LoadingPanel label="Memuat kiriman…" /> : !queue.results.length ? <EmptyQueue status={status} /> : <div className="review-queue">{queue.results.map((record) => <ReviewCard key={`${record._id}:${record.revision}`} record={record} />)}</div>}
    {queue.status === "CanLoadMore" && <button className="button button-quiet app-load-more" onClick={() => queue.loadMore(12)}>Muat lainnya</button>}
    {queue.status === "LoadingMore" && <p role="status">Memuat kiriman…</p>}
  </>;
}

function FilteredQueue({ status, filter, onReset }: { status: QueueStatus; filter: QueueFilter; onReset: () => void }) {
  // The last results stay while the next search loads, so the cards don't flash away on each change.
  const { data: found, reloading } = useKeptResult(useQuery(api.appreciations.search, { status, ...filter }));
  if (!found) return <LoadingPanel label="Memuat kiriman…" />;
  return <div aria-busy={reloading}>
    {/* With no match the empty state below says so; the line stays for screen readers, which hear it change. */}
    <p className={found.results.length ? "app-small" : "sr-only"} role="status">{found.results.length} kiriman cocok{found.truncated ? ` · hanya ${queueSearchLimits.scanned} kiriman ${statusLabels[status].toLowerCase()} terbaru yang diperiksa dan ${queueSearchLimits.results} hasil pertama yang ditampilkan` : ""}.</p>
    {!found.results.length ? <ListEmpty title="Tidak ada kiriman yang cocok." onReset={onReset}>Tidak ada kiriman {statusLabels[status].toLowerCase()} yang cocok{filter.search && <> dengan “{filter.search}”</>}{filter.level && ` di tingkat ${filter.level}`}. Periksa tab lain, atau hapus pencarian dan filter.</ListEmpty>
      : <div className="review-queue">{found.results.map((record) => <ReviewCard key={`${record._id}:${record.revision}`} record={record} />)}</div>}
  </div>;
}

/** Every past review action on a submission, loaded when the reviewer opens it. */
function ReviewHistory({ id }: { id: Id<"appreciations"> }) {
  const [open, setOpen] = useState(false);
  const rows = useQuery(api.appreciations.history, open ? { id } : "skip");
  return <details className="review-history" onToggle={(event) => setOpen(event.currentTarget.open)}><summary>Riwayat tinjauan</summary>
    {!rows ? <p className="app-small" role="status">Memuat riwayat…</p> : !rows.length ? <p className="app-small">Belum ada tindak lanjut.</p>
      : <ol>{rows.map((row) => <li key={row._id}><p className="app-small"><StatusBadge status={row.status} /> {dateLabel(row.createdAt)} · {row.reviewerName}</p>{row.note && <RichTextView json={row.noteDoc} text={row.note} plain={<p>{row.note}</p>} />}{row.postUrl && <a className="text-button" href={row.postUrl} target="_blank" rel="noopener noreferrer">Post Instagram <Arrow external /></a>}</li>)}</ol>}
  </details>;
}

const reviewActions = [
  { value: "reviewing", label: "Sedang ditinjau" }, { value: "revision", label: "Minta pengirim melengkapi" }, { value: "published", label: "Sudah dipost di Instagram" },
] as const;

function ReviewCard({ record }: { record: QueueRow }) {
  const review = useMutation(api.appreciations.review);
  // The note editor (#288) opens with the stored document, or an older note as paragraphs. Until the reviewer edits it, the
  // form sends back what is stored, so an older note stays plain.
  const [seed] = useState(() => editorDoc(record.reviewNoteDoc, record.reviewNote ?? ""));
  const [edited, setEdited] = useState<RichDoc | null>(null);
  const note = edited ? { note: richText(edited), noteDoc: JSON.stringify(edited) } : { note: record.reviewNote ?? "", noteDoc: record.reviewNoteDoc };
  const focusNote = useRef<(() => void) | null>(null);
  const [postUrl, setPostUrl] = useState(record.postUrl ?? "");
  const [action, setAction] = useState<"reviewing" | "revision" | "published">("reviewing");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canReview = ["submitted", "reviewing"].includes(record.status);
  async function update() {
    // The editor is not a form control, so the browser no longer checks that a revision request has a note.
    if (action === "revision" && !note.note.trim()) { setError("Jelaskan apa yang perlu dilengkapi pengirim."); focusNote.current?.(); return; }
    setBusy(true); setError("");
    try { await review({ id: record._id, revision: record.revision, status: action, ...note, postUrl }); }
    catch (error) { setError(readableError(error)); }
    finally { setBusy(false); }
  }
  return <article className="app-panel review-card"><div className="app-record-top"><StatusBadge status={record.status} /><span className="app-small">{dateLabel(record.submittedAt ?? record.updatedAt)}</span></div><h2>{record.values.achievement}</h2><p>{record.values.fullName} · {record.values.eventName}</p><p className="app-small">Pengirim: {record.ownerName} ({record.ownerEmail}) · {record.values.level} · {record.values.campus}</p>{record.handlerName && <p className="app-small review-handler">Ditangani oleh {record.handlerName}</p>}<details><summary>Buka detail & dokumentasi</summary><RecordDetails record={record} /></details><ReviewHistory id={record._id} />
    {record.reviewNote && <RichTextView className="review-note" json={record.reviewNoteDoc} text={record.reviewNote} plain={<p className="review-note">{record.reviewNote}</p>} />}{record.postUrl && <a className="text-button" href={record.postUrl} target="_blank" rel="noopener noreferrer">Lihat post Instagram <Arrow external /></a>}
    {canReview && <form className="review-form" onSubmit={(event) => { event.preventDefault(); void update(); }}><fieldset disabled={busy}><legend>Tindak lanjut kiriman</legend><Select id={`action-${record._id}`} label="Ubah status" value={action} onChange={setAction} disabled={busy} options={reviewActions} /><div className="app-field"><span className="dash-label" id={`note-${record._id}-label`}>Catatan untuk pengirim {action === "revision" ? "*" : "(opsional)"}</span>
      <RichTextEditor id={`note-${record._id}`} labelledBy={`note-${record._id}-label`} initialDoc={seed} onChange={setEdited} disabled={busy} required={action === "revision"}
        maxLength={1500} placeholder="Catatan ini bisa dilihat pengirim." focusRef={focusNote} toolbarLabel="Format catatan" /></div>{action === "published" && <div className="app-field"><label htmlFor={`post-${record._id}`}>Link postingan Instagram *</label><input id={`post-${record._id}`} type="url" required value={postUrl} onChange={(event) => setPostUrl(event.target.value)} placeholder="https://www.instagram.com/p/…" /><p className="field-hint">Isi setelah postingan terbit. Tombol ini hanya mencatat status, bukan memposting ke Instagram.</p></div>}{error && <p role="alert" className="field-error">{error}</p>}<button className="button button-blue" type="submit">{busy ? "Menyimpan…" : "Simpan tindak lanjut"}</button></fieldset></form>}
  </article>;
}
