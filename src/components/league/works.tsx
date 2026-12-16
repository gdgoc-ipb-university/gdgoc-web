"use client";

import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { elysia } from "@/lib/backend/config";
import { record } from "@/lib/visits";
import Link from "next/link";
import { useAction, useMutation } from "@/lib/backend/hooks";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/lib/backend/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Arrow } from "@/components/icons";
import { readableError } from "@/lib/draft-session";
import {
  acceptOf, declaredType, documentsFirst, duplicateFiles, duplicateProblem, fileProblem, fileRule, leagueWorks, linkProblem, megabytes, missingWorks, workLabels, type FileField, type LinkField, type WorkField,
} from "@/lib/league-submission";
import { guidebookFor } from "@/lib/league-guidebook";
import { pesertaHref } from "@/lib/league-peserta";
import type { LeagueTrack } from "@/lib/league-team";
import { wibLabel } from "@/lib/league-time";
import { putFile } from "@/lib/upload";
import { transientUploadError, uploadStep } from "@/lib/league-upload";

type Submission = NonNullable<FunctionReturnType<typeof api.leagueSubmissions.current>>;
type Works = Pick<NonNullable<Submission["final"]>, "links" | "files">;
type StoredFile = Works["files"][number] & { checking?: boolean };
export type Verification = { submittedAt: number; error: string | null; refused?: string; form: Works | null };
type Verdict = FunctionReturnType<typeof api.leagueUploads.confirm> & { checking?: boolean };
const required = <span className="field-required" aria-hidden="true">*</span>;
const noWorks: Works = { links: [], files: [] };
const unsaved = "Perubahan karya belum disimpan. Tinggalkan halaman ini?";
const elsewhere = "Karya timmu diubah dari perangkat lain; muat ulang halaman ini, lalu ubah lagi.";

/** Field errors the server sent with a refusal (`fields` on a VALIDATION error), if any. */
function serverErrors(cause: unknown): Record<string, string> {
  const data = cause && typeof cause === "object" && "data" in cause ? cause.data : null;
  return data && typeof data === "object" && "fields" in data && data.fields && typeof data.fields === "object" ? data.fields as Record<string, string> : {};
}

/** Opens a five-minute download address for one stored file of the caller's team. */
function Download({ file, label }: { file: StoredFile; label: string }) {
  const download = useAction(api.leagueUploads.download);
  const [error, setError] = useState("");
  async function open() {
    setError("");
    try { window.location.assign(await download({ uploadId: file.uploadId as Id<"leagueUploads"> })); } catch (cause) { setError(readableError(cause)); }
  }
  return <><button type="button" className="text-button" aria-label={`Unduh ${label}`} onClick={() => void open()}>Unduh</button>{error && <span className="field-error" role="alert">{error}</span>}</>;
}

/** What a submission holds, item by item, for reading: each link, and each file's name and size (and hash, for staff). */
export function WorksSummary({ track, works, hashes = false }: { track: LeagueTrack; works: Works; hashes?: boolean }) {
  return <dl className="league-works-summary">{leagueWorks[track].map((field) => {
    const link = works.links.find((item) => item.field === field.key);
    const file = works.files.find((item) => item.field === field.key);
    return <div key={field.key}><dt>{field.label}</dt>
      <dd>{link ? <a href={link.url} target="_blank" rel="noreferrer">{link.url}</a>
        : file ? <><span>{file.name} · {megabytes(file.size)}</span> <Download file={file} label={field.label} />{hashes && <small>SHA-256 <code>{file.sha256}</code></small>}</>
          : <span className="app-small">{field.required ? "Belum diisi" : "Tidak diisi"}</span>}</dd>
    </div>;
  })}</dl>;
}

/**
 * What the team has handed in, for every member: when, by whom, its receipt number and each item. Once it has been
 * changed the line says when it last was; a version number is never shown.
 */
export function WorksReceipt({ track, submission, open, captain, pending }: { track: LeagueTrack; submission: Submission; open: boolean; captain: boolean; pending?: boolean }) {
  const final = submission.final;
  if (!final) return null;
  return <section className="league-works-receipt" aria-labelledby="league-works-receipt-title">
    <h3 id="league-works-receipt-title" tabIndex={-1}>Karya terkumpul</h3>
    <p>{submission.changed ? "Terakhir diubah" : "Dikumpulkan"} {wibLabel(final.submittedAt)} oleh {final.submittedBy}. Nomor tanda terima <code>{final.receipt}</code>.</p>
    <WorksSummary track={track} works={final} />
    <p className="field-hint">{pending ? "Karya ini tetap berlaku sampai perubahan lolos pemeriksaan." : open ? `${captain ? "Kamu" : "Kapten timmu"} bisa mengubah karya ini sampai batas waktu. Yang dinilai adalah karya yang tersimpan saat pengumpulan ditutup.` : "Ini karya yang dinilai."}</p>
  </section>;
}

/**
 * The captain's form while handing in is open (#180, PRD 8.6): the category's items from `leagueWorks`, filled with what
 * is handed in (or empty before the first time). Typing a link or choosing a file changes only the form: a chosen file
 * is uploaded and checked at once, but nothing replaces the submission until "Kumpulkan karya" or "Simpan perubahan",
 * which sends the whole form in one save. A refusal names the item. "Batal" drops the pending edits, and leaving the
 * page with pending edits asks first. Without a bucket (`uploadsReady` false) the file items say so.
 */
export function WorksForm({ track, submission, verification, onSaved, onCancel }: { track: LeagueTrack; submission: Submission; verification?: Verification | null; onSaved?: () => void; onCancel?: () => void }) {
  const save = useMutation(api.leagueSubmissions.save);
  const fields = leagueWorks[track];
  const book = guidebookFor(track);
  const links = fields.filter((field): field is LinkField => field.kind === "link");
  // The latest attempted form takes precedence over the receipt. Never silently fill a rejected field
  // from the previous version, or replace the captain's local edits on a live refresh.
  const [opened] = useState(() => ({
    works: verification?.form ?? submission.final ?? submission.draft ?? noWorks,
    base: submission.final?.version ?? 0, edit: Boolean(submission.final),
    pendingAt: verification?.error === null ? verification.submittedAt : null,
  }));
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(opened.works.links.map((item) => [item.field, item.url])));
  const [files, setFiles] = useState<Record<string, StoredFile | undefined>>(() => Object.fromEntries(opened.works.files.map((file) => [file.field, file])));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState("");
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  const value = (field: LinkField) => typed[field.key] ?? "";
  const chosen = fields.flatMap((field) => field.kind === "file" && files[field.key] ? [files[field.key]!] : []);
  const dirty = links.some((field) => value(field).trim() !== (opened.works.links.find((item) => item.field === field.key)?.url ?? ""))
    || fields.some((field) => field.kind === "file" && files[field.key]?.uploadId !== opened.works.files.find((file) => file.field === field.key)?.uploadId);
  // One file in two items (the same SHA-256) is almost always a slip, so each item says so and the save waits.
  const same = duplicateFiles(chosen.filter((file) => !file.checking));
  const action = opened.edit ? "Simpan perubahan" : "Kumpulkan karya";
  // The pending form or an earlier passing fallback can earn the next receipt while we edit.
  const published = opened.pendingAt !== null && submission.final?.version === opened.base + 1 && submission.final.submittedAt <= opened.pendingAt;
  const base = published ? opened.base + 1 : opened.base;
  const stale = (submission.final?.version ?? 0) !== base;

  // Pending edits live only here, so leaving asks first: the browser's own question on reload or close, ours on a link.
  useEffect(() => {
    if (!dirty) return;
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    const click = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!link || link.getAttribute("target") === "_blank" || link.getAttribute("href")!.startsWith("#") || event.defaultPrevented) return;
      if (!window.confirm(unsaved)) event.preventDefault();
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", unload); document.removeEventListener("click", click, true); };
  }, [dirty]);

  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (stale) { setError(elsewhere); return; }
    const found: Record<string, string> = {};
    for (const field of links) { const problem = linkProblem(field, value(field)); if (problem) found[field.key] = problem; }
    setErrors(found);
    const first = links.find((field) => found[field.key]);
    if (first) { inputs.current[first.key]?.focus(); return; }
    if (uploading) { setError("Tunggu sampai unggahan berkas selesai."); return; }
    const missing = missingWorks(track, { files: chosen, links: links.filter((field) => value(field).trim()).map((field) => ({ field: field.key })) });
    if (missing.length) { setError(`Belum lengkap: ${missing.join(", ")}.`); return; }
    if (same[0]) { setError(duplicateProblem(track, same[0])); return; }
    if (opened.edit && !dirty) { setError("Belum ada yang diubah."); return; }
    if (submission.documentsMissing) { setError(documentsFirst(submission.documentsMissing)); return; }
    if (!accepted) { setError(`Centang pernyataan di atas tombol ${action}.`); return; }
    setBusy(true);
    try {
      await save({ base, accepted, links: links.map((field) => ({ field: field.key, url: value(field) })), files: chosen.map((file) => ({ field: file.field, uploadId: file.uploadId as Id<"leagueUploads"> })) });
      record("kumpulkan_submitted");
      onSaved?.();
    } catch (cause) {
      const fromServer = serverErrors(cause);
      setErrors(fromServer); setError(readableError(cause));
      inputs.current[Object.keys(fromServer)[0]]?.focus();
    } finally { setBusy(false); }
  }

  const id = (field: WorkField, part = "") => `league-work-${field.key}${part}`;
  return <form className="league-works-form" onSubmit={(event) => void onSave(event)} noValidate aria-busy={busy}>
    {stale && <p className="app-notice league-works-unsent" role="alert"><strong>Karya timmu diubah dari perangkat lain.</strong> Formulir ini dibuka sebelum perubahan itu, jadi tidak bisa disimpan. Muat ulang halaman ini, lalu ubah lagi.</p>}
    {!submission.uploadsReady && <p className="app-notice" role="status">Unggahan berkas belum siap. Coba lagi nanti.</p>}
    {fields.map((field) => field.kind === "file"
      ? <FileItem key={field.key} field={field} file={files[field.key]} ready={submission.uploadsReady} disabled={busy}
        onChange={(file) => { setFiles((current) => ({ ...current, [field.key]: file })); setError(""); }} onBusy={(on) => setUploading((count) => count + (on ? 1 : -1))}
        sameAs={workLabels(track, same.find((group) => group.includes(field.key))?.filter((key) => key !== field.key) ?? [])} />
      : <div className="app-field" key={field.key}><label htmlFor={id(field)}>{field.label} {field.required && required}</label>
        <input id={id(field)} ref={(node) => { inputs.current[field.key] = node; }} type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={field.placeholder} value={value(field)} disabled={busy}
          onChange={(event) => { setTyped((current) => ({ ...current, [field.key]: event.target.value })); setErrors((current) => ({ ...current, [field.key]: "" })); setError(""); }}
          aria-invalid={Boolean(errors[field.key])} aria-describedby={`${id(field, "-hint")}${errors[field.key] ? ` ${id(field, "-error")}` : ""}`} />
        <p className="field-hint" id={id(field, "-hint")}>{field.hint}</p>
        {errors[field.key] && <p className="field-error" id={id(field, "-error")}>{errors[field.key]}</p>}
      </div>)}
    <fieldset className="league-works-submit" disabled={busy}>
      <legend>{opened.edit ? "Simpan" : "Kumpulkan"}</legend>
      <p>{verification?.error === null ? `Tekan ${action} untuk mengirim perubahan. Jika perubahan ini gagal, formulir sebelumnya masih bisa lolos.`
        : opened.edit ? "Karya yang terkumpul baru berganti setelah kamu menekan Simpan perubahan. Sebelum itu, yang berlaku tetap yang sudah terkumpul."
        : "Isian di atas baru tersimpan setelah kamu menekan Kumpulkan karya, jadi isi semua butir bertanda * dulu. Setelah terkumpul, karya masih bisa diubah sampai batas waktu."}</p>
      {submission.documentsMissing > 0 && <p className="app-notice league-works-unsent" role="status">
        <strong>Dokumen pendaftaran dulu.</strong> {submission.documentsMissing} dokumen anggota timmu belum diunggah. Karya baru bisa dikumpulkan setelah semuanya diunggah di <Link href={pesertaHref("dokumen")}>menu Dokumen</Link>.
      </p>}
      {chosen.some((file) => file.checking) && <p className="app-notice" role="status">
        <strong>Berkas sedang diperiksa.</strong> Kamu sudah bisa menekan {action}. Waktu pengumpulan dicatat saat server menerima formulir, bukan saat pemeriksaan selesai.
      </p>}
      <label className="league-consent">
        <input type="checkbox" checked={accepted} onChange={(event) => { setAccepted(event.target.checked); setError(""); }} aria-describedby={error ? "league-works-error" : undefined} />
        <span>Karya ini hasil kerja tim kami dan mengikuti ketentuan lomba{book && <> di <a href={book} target="_blank" rel="noreferrer">guidebook</a></>}.</span>
      </label>
      <div className="league-actions">
        <button type="submit" className="button button-blue">{busy ? "Menyimpan…" : action} <Arrow /></button>
        {onCancel && <button type="button" className="button button-quiet" onClick={onCancel}>Batal</button>}
      </div>
    </fieldset>
    {error && <p className="field-error" id="league-works-error" role="alert">{error}</p>}
  </form>;
}

/**
 * One file item: the file the form holds now, and a file picker that uploads as soon as a file is chosen. The browser
 * checks the type and size first. After the server secures its own copy it can check the bytes in the background.
 * The file is the form's until the save: "Hapus" only takes it out of the form. A refusal
 * says what to fix, under the field, and so does a file that another item already holds (`sameAs`).
 */
function FileItem({ field, file, ready, disabled, sameAs, onChange, onBusy }: { field: FileField; file?: StoredFile; ready: boolean; disabled: boolean; sameAs: string; onChange: (file: StoredFile | undefined) => void; onBusy: (busy: boolean) => void }) {
  const request = useAction(api.leagueUploads.request);
  const confirm = useAction(api.leagueUploads.confirm);
  const [progress, setProgress] = useState<number | "checking" | null>(null);
  const [waiting, setWaiting] = useState(0);
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const [error, setError] = useState("");
  const id = `league-work-${field.key}`;
  const busy = progress !== null;

  // Reconfirm reads the verdict of the same private copy. Never let a late reply replace a new selection.
  const pendingId = file?.checking ? file.uploadId : null;
  const verdict = useEffectEvent(async (uploadId: string, signal: AbortSignal) => {
    const result: Verdict = await confirm({ uploadId: uploadId as Id<"leagueUploads"> });
    if (signal.aborted || result.checking) return;
    onChange(result.file);
    if (!result.file) setError(result.error ?? "Berkas ini ditolak. Unggah ulang.");
  });
  useEffect(() => {
    if (!pendingId || busy || disabled) return;
    const controller = new AbortController();
    let delay = 3000;
    let timer: ReturnType<typeof setTimeout>;
    async function read(id: string) {
      try { await verdict(id, controller.signal); }
      catch (cause) {
        if (!transientUploadError(cause)) {
          if (!controller.signal.aborted) setError(readableError(cause));
          return;
        }
      }
      delay = Math.min(15000, delay * 2);
      if (!controller.signal.aborted) timer = setTimeout(() => void read(id), delay);
    }
    timer = setTimeout(() => void read(pendingId), delay);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [pendingId, busy, disabled]);

  async function upload(input: HTMLInputElement, sent?: Id<"leagueUploads">, requestId = elysia ? crypto.randomUUID() : undefined) {
    const chosen = input.files?.[0];
    if (!chosen || active.current) return;
    setRetry(null);
    const type = declaredType(field, chosen.name, chosen.type);
    const problem = fileProblem(field, type, chosen.size);
    setError(problem ?? "");
    if (problem) { input.value = ""; return; }
    active.current = new AbortController();
    const { signal } = active.current;
    setProgress(sent ? "checking" : 0); onBusy(true);
    let keep = false;
    try {
      if (!sent) {
        record("upload_started", field.key);
        const args = { field: field.key, name: chosen.name, type, size: chosen.size, ...(requestId && { requestId }) };
        for (let renewed = false; ; renewed = true) {
          const grant = await uploadStep(() => request(args), signal, setWaiting);
          try {
            await uploadStep(() => putFile(grant.url, chosen, type, setProgress, signal), signal, setWaiting);
            sent = grant.uploadId;
            break;
          } catch (cause) {
            // Only R2 can expire a PUT. Renew once, never retry a refusal from request or confirm.
            if (renewed || !(cause instanceof Error && "status" in cause && (cause.status === 400 || cause.status === 403))) throw cause;
          }
        }
        setProgress("checking");
      }
      const uploadId = sent;
      const result: Verdict = await uploadStep(() => confirm({ uploadId }), signal, setWaiting);
      if (signal.aborted) return;
      if (result.file) {
        record("upload_finished", field.key);
        onChange(result.checking ? { ...result.file, checking: true } : result.file);
      } else setError(result.error ?? "Berkas ini ditolak. Unggah ulang.");
    } catch (cause) {
      if (signal.aborted) return;
      keep = transientUploadError(cause);
      if (keep) setRetry(() => () => void upload(input, sent, requestId));
      setError(cause instanceof Error && !("data" in cause) && cause.message.startsWith("Unggahan") ? cause.message : readableError(cause));
    } finally {
      active.current = null;
      if (!signal.aborted) {
        setProgress(null); setWaiting(0); onBusy(false);
        if (!keep) input.value = "";
      }
    }
  }

  return <div className="app-field league-work-file">
    <label htmlFor={id}>{field.label} {field.required && required}</label>
    {file && <p className="league-work-stored"><span>{file.name} · {megabytes(file.size)} · diunggah {wibLabel(file.uploadedAt)}</span>
      {file.checking ? <strong>Sedang diperiksa</strong> : <Download file={file} label={field.label} />}
      <button type="button" className="text-button league-danger" aria-label={`Hapus ${field.label}`} disabled={busy || disabled} onClick={() => { setError(""); setRetry(null); onChange(undefined); }}>Hapus</button></p>}
    <input id={id} type="file" accept={acceptOf(field)} disabled={!ready || busy || disabled} onChange={(event) => void upload(event.target)}
      aria-invalid={Boolean(error || sameAs)} aria-describedby={`${id}-hint${sameAs ? ` ${id}-same` : ""}${error ? ` ${id}-error` : ""}`} />
    <p className="field-hint" id={`${id}-hint`}>{fileRule(field)}. {field.hint}{file && " Memilih berkas baru mengganti yang ini."}</p>
    {busy && <p className="league-work-progress" role="status">
      <progress aria-label={`Unggahan ${field.label}`} max={1} value={progress === "checking" ? 1 : progress} />
      <span>{waiting ? `Koneksi terganggu. Mencoba lagi (${waiting}/3)…`
        : progress === "checking" ? "Berkas sedang diperiksa. Tunggu hasilnya di sini." : `Mengunggah… ${Math.round(progress * 100)}%`}</span>
    </p>}
    {sameAs && <p className="field-error" id={`${id}-same`} role="alert">Berkas ini sama persis dengan {sameAs}. Tiap butir perlu berkasnya sendiri.</p>}
    {error && <p className="field-error" id={`${id}-error`} role="alert">{error}</p>}
    {retry && <button type="button" className="text-button" disabled={disabled} onClick={retry}>Coba lagi tanpa memilih ulang</button>}
  </div>;
}
