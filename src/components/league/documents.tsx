"use client";

import { useState } from "react";
import { useAction, useMutation } from "@/lib/backend/hooks";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/lib/backend/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { readableError } from "@/lib/draft-session";
import { leagueHref } from "@/lib/league";
import { leagueDocuments, reviewLabels, type DocumentReview } from "@/lib/league-document";
import { acceptOf, declaredType, fileProblem, megabytes, type FileField } from "@/lib/league-submission";
import { wibLabel } from "@/lib/league-time";
import { techLeagueTwibbon } from "@/lib/tech-league";
import { putFile } from "@/lib/upload";
import { Confirm } from "./team";

type Documents = NonNullable<FunctionReturnType<typeof api.leagueDocuments.current>>;
type Member = Documents["members"][number];
type Item = Member["documents"][number];

/** The badge colour of each review state; a kind with no file yet stays plain. */
export const reviewTone: Record<DocumentReview, string> = { waiting: "submitted", again: "revision", accepted: "published" };

/**
 * What a participant reads on each document. A file the committee has not reviewed yet is "Terkumpul", as the section
 * and Karya read once everything is in; "Menunggu pemeriksaan" stays the reviewers' own wording (`reviewLabels`).
 */
const participantLabels: Record<DocumentReview | "missing", string> = { ...reviewLabels, waiting: "Terkumpul" };

/** A kind's hint; the twibbon proof's leads to the league's twibbon maker (#512). */
export function KindHint({ kind }: { kind: FileField }) {
  return <>{kind.hint}{kind.key === "twibbon" && <> <a href={leagueHref(techLeagueTwibbon.path)}>Buat twibbon</a>.</>}</>;
}

/** Opens a five-minute download address for one document the caller may open. */
export function DocumentDownload({ documentId, label }: { documentId: Id<"leagueDocuments">; label: string }) {
  const download = useAction(api.leagueDocuments.download);
  const [error, setError] = useState("");
  async function open() {
    setError("");
    try { window.location.assign(await download({ documentId })); } catch (cause) { setError(readableError(cause)); }
  }
  return <><button type="button" className="text-button" aria-label={`Unduh ${label}`} onClick={() => void open()}>Unduh</button>{error && <span className="field-error" role="alert">{error}</span>}</>;
}

/**
 * Every member's registration documents (#520): one block per member with the three kinds, where each stands, and the
 * committee's reason when one is asked again. The file itself shows only where the server sent it: for the member it is
 * about and for the captain. `canUpload` is the captain inside the window; then each kind that is not accepted takes a
 * file, uploaded as soon as it is chosen, replaces the one before it, or is deleted (#827). An accepted one is locked, and
 * says where to ask when it is the wrong file.
 */
export function DocumentsBoard({ documents, canUpload, closed }: { documents: Documents; canUpload: boolean; closed: boolean }) {
  return <div className="league-docs">{documents.members.map((member) => {
    const done = member.documents.filter((item) => item.review === "accepted").length;
    return <section className="league-docs-member" key={member._id} aria-labelledby={`league-docs-${member._id}`}>
      <h3 id={`league-docs-${member._id}`}>{member.name}{member.you && " (kamu)"}{member.captain && " · kapten"}</h3>
      <p className="app-small">{done} dari {member.documents.length} dokumen diterima.</p>
      <ul>{leagueDocuments.kinds.map((kind) => {
        const item = member.documents.find((entry) => entry.kind === kind.key)!;
        return <DocumentItem key={kind.key} kind={kind} member={member} item={item} canUpload={canUpload && item.review !== "accepted"} locked={canUpload && item.review === "accepted"} ready={documents.uploadsReady} closed={closed} />;
      })}</ul>
    </section>;
  })}</div>;
}

function DocumentItem({ kind, member, item, canUpload, locked, ready, closed }: { kind: FileField; member: Member; item: Item; canUpload: boolean; locked: boolean; ready: boolean; closed: boolean }) {
  const request = useAction(api.leagueDocuments.request);
  const confirm = useAction(api.leagueDocuments.confirm);
  const remove = useMutation(api.leagueDocuments.remove);
  const [progress, setProgress] = useState<number | "checking" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const id = `league-doc-${member._id}-${kind.key}`;
  const busy = progress !== null || deleting;
  const what = `${kind.label} untuk ${member.name}`;

  /** Deletes the stored file (#827); the page follows on its own, since the document is no longer there. */
  async function discard() {
    if (!item.file || busy) return;
    setError(""); setDeleting(true);
    try { await remove({ documentId: item.file.documentId }); } catch (cause) { setError(readableError(cause)); } finally { setDeleting(false); }
  }

  async function upload(input: HTMLInputElement) {
    const chosen = input.files?.[0];
    if (!chosen || busy) return;
    const type = declaredType(kind, chosen.name, chosen.type);
    const problem = fileProblem(kind, type, chosen.size);
    setError(problem ?? "");
    if (problem) { input.value = ""; return; }
    setProgress(0);
    try {
      const { documentId, url } = await request({ memberId: member._id, kind: kind.key, name: chosen.name, type, size: chosen.size });
      await putFile(url, chosen, type, setProgress);
      setProgress("checking");
      const result = await confirm({ documentId });
      if (result.error) setError(result.error);
    } catch (cause) { setError(cause instanceof Error && !("data" in cause) && cause.message.startsWith("Unggahan") ? cause.message : readableError(cause)); } finally { setProgress(null); input.value = ""; }
  }

  return <li className="league-doc">
    <div className="league-doc-head">
      {canUpload ? <label htmlFor={id}>{kind.label}</label> : <strong>{kind.label}</strong>}
      <span className="app-status" data-status={item.review ? reviewTone[item.review] : undefined}>{participantLabels[item.review ?? "missing"]}</span>
    </div>
    {item.review === "again" && <p className="league-doc-reason"><strong>Alasan panitia:</strong> {item.reason}{closed && " Unggahan sudah ditutup; hubungi panitia lewat menu Bantuan."}</p>}
    {item.file ? <p className="league-work-stored"><span>{item.file.name} · {megabytes(item.file.size)}{item.uploadedAt && ` · diunggah ${wibLabel(item.uploadedAt)}`}</span> <DocumentDownload documentId={item.file.documentId} label={what} />
      {canUpload && <Confirm label="Hapus unggahan" describe={`Hapus unggahan ${what}`} question={`Hapus ${kind.label} untuk ${member.name}? Berkasnya dihapus dan bisa diunggah lagi.`} confirm="Ya, hapus" danger busy={busy} onConfirm={() => void discard()} />}</p>
      : item.uploadedAt ? <p className="app-small">Diunggah {wibLabel(item.uploadedAt)}.</p> : null}
    {locked && <p className="field-hint">Sudah diterima panitia, jadi tidak bisa diganti atau dihapus. Salah berkas? Hubungi panitia lewat menu Bantuan; panitia bisa meminta unggah ulang.</p>}
    {canUpload && <>
      {item.review && <label className="league-doc-replace" htmlFor={id}><strong>Ganti berkas</strong></label>}
      <input id={id} type="file" aria-label={what} accept={acceptOf(kind)} disabled={!ready || busy} onChange={(event) => void upload(event.target)}
        aria-invalid={Boolean(error)} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`} />
      <p className="field-hint" id={`${id}-hint`}><KindHint kind={kind} />{item.review && " Berkas baru menggantikan yang ini, dan yang lama dihapus."}</p>
    </>}
    {progress !== null && <p className="league-work-progress" role="status">
      <progress aria-label={`Unggahan ${what}`} max={1} value={progress === "checking" ? 1 : progress} />
      <span>{progress === "checking" ? "Memeriksa berkas…" : `Mengunggah… ${Math.round(progress * 100)}%`}</span>
    </p>}
    {error && <p className="field-error" id={`${id}-error`} role="alert">{error}</p>}
  </li>;
}
