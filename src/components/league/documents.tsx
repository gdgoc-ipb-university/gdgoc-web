"use client";

import { useEffect, useRef, useState } from "react";
import { useAction, useMutation } from "@/lib/backend/hooks";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/lib/backend/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { readableError } from "@/lib/draft-session";
import { leagueHref } from "@/lib/league";
import { leagueDocuments, reviewLabels, type DocumentReview } from "@/lib/league-document";
import { fitImage } from "@/lib/league-image";
import { transientUploadError, uploadStep } from "@/lib/league-upload";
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

/**
 * A refusal the browser makes before anything is sent, led by the file's name (the captain handles a dozen of them) and
 * closed with what to do: a file over the size cannot be shrunk here when it is a PDF, and a type the field does not take
 * is saved again as a picture.
 */
export function refusal(name: string, problem: string) {
  return `${name}: ${problem} ${/Maksimal/.test(problem) ? "Perkecil dulu, atau kirim sebagai gambar JPG atau PNG." : "Simpan atau tangkap layar ulang sebagai JPG atau PNG."}`;
}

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
        return <DocumentItem key={kind.key} kind={kind} member={member} item={item} canUpload={canUpload && item.review !== "accepted"} locked={canUpload && item.review === "accepted"} ready={documents.uploadsReady} closed={closed}
          toCaptain={!documents.captain && member.you && !closed} />;
      })}</ul>
    </section>;
  })}</div>;
}

/**
 * One member's document of one kind. `toCaptain` is a member looking at their own page: only the captain uploads, so a
 * document that is not there yet says where the file goes.
 */
function DocumentItem({ kind, member, item, canUpload, locked, ready, closed, toCaptain }: { kind: FileField; member: Member; item: Item; canUpload: boolean; locked: boolean; ready: boolean; closed: boolean; toCaptain: boolean }) {
  const request = useAction(api.leagueDocuments.request);
  const confirm = useAction(api.leagueDocuments.confirm);
  const remove = useMutation(api.leagueDocuments.remove);
  const [progress, setProgress] = useState<number | "checking" | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [waiting, setWaiting] = useState(0);
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const id = `league-doc-${member._id}-${kind.key}`;
  const busy = progress !== null || deleting || preparing;
  const what = `${kind.label} untuk ${member.name}`;

  /** Deletes the stored file (#827); the page follows on its own, since the document is no longer there. */
  async function discard() {
    if (!item.file || busy) return;
    setError(""); setDeleting(true);
    try { await remove({ documentId: item.file.documentId }); } catch (cause) { setError(readableError(cause)); } finally { setDeleting(false); }
  }

  /** A picture over the limit becomes a JPG that fits (and the captain is told); then the browser's own checks run. */
  async function choose(input: HTMLInputElement) {
    const original = input.files?.[0];
    if (!original || busy) return;
    setRetry(null); setError(""); setNote("");
    setPreparing(true);
    const chosen = await fitImage(original, kind.maxBytes).finally(() => setPreparing(false));
    if (chosen !== original) setNote(`${original.name} diperkecil dari ${megabytes(original.size)} menjadi ${megabytes(chosen.size)} (JPG) supaya muat ${megabytes(kind.maxBytes)}.`);
    const type = declaredType(kind, chosen.name, chosen.type);
    const problem = fileProblem(kind, type, chosen.size);
    if (problem) { setError(refusal(original.name, problem)); setNote(""); input.value = ""; return; }
    await send(input, chosen, type);
  }

  /**
   * Request, PUT and check, each step retried when the connection drops, as Karya's are. An expired address (R2 answers
   * 400 or 403) is renewed once. After a drop that outlasts the retries, "Coba lagi" resumes at the step that failed
   * without choosing the file again; a PUT that already succeeded is never sent twice.
   */
  async function send(input: HTMLInputElement, chosen: File, type: string, sent?: Id<"leagueDocuments">) {
    if (active.current) return;
    active.current = new AbortController();
    const { signal } = active.current;
    setError(""); setRetry(null); setProgress(sent ? "checking" : 0);
    let keep = false;
    try {
      if (!sent) {
        const args = { memberId: member._id, kind: kind.key, name: chosen.name, type, size: chosen.size };
        for (let renewed = false; ; renewed = true) {
          const grant = await uploadStep(() => request(args), signal, setWaiting);
          try {
            await uploadStep(() => putFile(grant.url, chosen, type, setProgress, signal), signal, setWaiting);
            sent = grant.documentId;
            break;
          } catch (cause) {
            if (renewed || !(cause instanceof Error && "status" in cause && (cause.status === 400 || cause.status === 403))) throw cause;
          }
        }
        setProgress("checking");
      }
      const documentId = sent;
      const result = await uploadStep(() => confirm({ documentId }), signal, setWaiting);
      if (signal.aborted) return;
      if (result.error) { setError(result.error); setNote(""); }
    } catch (cause) {
      if (signal.aborted) return;
      keep = transientUploadError(cause);
      if (keep) setRetry(() => () => void send(input, chosen, type, sent));
      setError(cause instanceof Error && !("data" in cause) && cause.message.startsWith("Unggahan") ? cause.message : readableError(cause));
    } finally {
      active.current = null;
      if (!signal.aborted) { setProgress(null); setWaiting(0); if (!keep) input.value = ""; }
    }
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
      <input id={id} type="file" aria-label={what} accept={acceptOf(kind)} disabled={!ready || busy} onChange={(event) => void choose(event.target)}
        aria-invalid={Boolean(error)} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`} />
      <p className="field-hint" id={`${id}-hint`}><KindHint kind={kind} /> Gambar yang terlalu besar diperkecil otomatis.{item.review && " Berkas baru menggantikan yang ini, dan yang lama dihapus."}</p>
    </>}
    {toCaptain && !item.review && <p className="field-hint">Belum ada di sistem. Kirim berkasnya ke kapten timmu; kapten yang mengunggahnya.</p>}
    {preparing && <p className="league-work-progress" role="status">Memperkecil gambar…</p>}
    {progress !== null && <p className="league-work-progress" role="status">
      <progress aria-label={`Unggahan ${what}`} max={1} value={progress === "checking" ? 1 : progress} />
      <span>{waiting ? `Koneksi terganggu. Mencoba lagi (${waiting}/3)…` : progress === "checking" ? "Memeriksa berkas…" : `Mengunggah… ${Math.round(progress * 100)}%`}</span>
    </p>}
    {note && !error && <p className="field-hint" role="status">{note}</p>}
    {error && <p className="field-error" id={`${id}-error`} role="alert">{error}</p>}
    {retry && <button type="button" className="text-button" aria-label={`Coba lagi tanpa memilih ulang, ${what}`} onClick={retry}>Coba lagi tanpa memilih ulang</button>}
  </li>;
}
