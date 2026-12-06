"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useAction, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Arrow } from "@/components/icons";
import { readableError } from "@/lib/draft-session";
import {
  acceptOf, declaredType, documentsFirst, duplicateFiles, duplicateProblem, fileProblem, fileRule, leagueWorks, linkProblem, megabytes, missingWorks, workLabels, type FileField, type LinkField, type WorkField,
} from "@/lib/league-submission";
import { pesertaHref } from "@/lib/league-peserta";
import type { LeagueTrack } from "@/lib/league-team";
import { wibLabel } from "@/lib/league-time";
import { techLeague } from "@/lib/tech-league";
import { putFile } from "@/lib/upload";

type Submission = NonNullable<FunctionReturnType<typeof api.leagueSubmissions.current>>;
type Works = Pick<NonNullable<Submission["draft"]>, "links" | "files">;
type StoredFile = Works["files"][number];
const required = <span className="field-required" aria-hidden="true">*</span>;
const noWorks: Works = { links: [], files: [] };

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

/** What is in a draft or a submitted version, item by item, for reading: each link, and each file's name, size and hash. */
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

/** The latest submitted version, for every member: when, by whom, its receipt number and what was handed in. */
export function WorksReceipt({ track, submission, open, unsent = false }: { track: LeagueTrack; submission: Submission; open: boolean; unsent?: boolean }) {
  const final = submission.final;
  if (!final) return null;
  return <section className="league-works-receipt" aria-labelledby="league-works-receipt-title">
    <h3 id="league-works-receipt-title" tabIndex={-1}>Karya terkumpul</h3>
    <p>Versi {final.version}, dikumpulkan {wibLabel(final.submittedAt)} oleh {final.submittedBy}. Nomor tanda terima <code>{final.receipt}</code>.</p>
    <WorksSummary track={track} works={final} hashes />
    <p className="field-hint">{open ? "Timmu boleh mengumpulkan ulang sampai batas waktu. Versi terakhir yang dinilai; versi sebelumnya tetap tersimpan."
      : unsent ? "Ini versi yang dinilai. Perubahan draf setelah versi ini tidak ikut terkumpul." : "Ini versi yang dinilai."}</p>
  </section>;
}

/**
 * The captain's form while handing in is open (#180, PRD 8.6): the category's items from `leagueWorks`, each link in a
 * field and each file uploaded straight to the bucket as it is chosen, "Simpan draf" for the links, and "Kumpulkan",
 * which hands in the draft as the page shows it. With a version already handed in it says whether the draft has changes
 * that are not handed in yet, and "Batal" closes the form: at once when nothing changed, else after saying so and
 * offering to set the draft back to that version. Without a bucket (`uploadsReady` false) the file items say so and the
 * links still save.
 */
/**
 * "Kembalikan ke versi N": sets the draft back to the latest submitted version, for a captain who does not want to hand
 * in what changed since. The files taken out of the draft stay stored.
 */
export function WorksRestore({ version, onRestored, className = "button button-quiet" }: { version: number; onRestored?: () => void; className?: string }) {
  const restore = useMutation(api.leagueSubmissions.restore);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run() {
    setBusy(true); setError("");
    try { await restore({}); onRestored?.(); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  return <>
    <button type="button" className={className} disabled={busy} onClick={() => void run()}>{busy ? "Mengembalikan…" : `Kembalikan ke versi ${version}`}</button>
    {error && <p className="field-error" role="alert">{error}</p>}
  </>;
}

export function WorksForm({ track, submission, onSubmitted, onCancel }: { track: LeagueTrack; submission: Submission; onSubmitted?: () => void; onCancel?: () => void }) {
  const save = useMutation(api.leagueSubmissions.saveDraft);
  const submit = useMutation(api.leagueSubmissions.submit);
  const fields = leagueWorks[track];
  const draft = submission.draft ?? noWorks;
  const saved = (field: LinkField) => draft.links.find((item) => item.field === field.key)?.url ?? "";
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState<"save" | "submit" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  const links = fields.filter((field): field is LinkField => field.kind === "link");
  const value = (field: LinkField) => edits[field.key] ?? saved(field);
  const dirty = links.some((field) => value(field).trim() !== saved(field));
  // One file in two items (the same SHA-256) is almost always a slip, so each item says so and "Kumpulkan" waits.
  const same = duplicateFiles(draft.files);
  // Nothing to hand in: the draft holds what the latest version does (by content, as the server compares) and no link is being typed.
  const handedIn = Boolean(submission.final && !submission.unsent && !dirty);
  const [leaving, setLeaving] = useState(false);
  const leave = useRef<HTMLDivElement>(null);
  useEffect(() => { if (leaving) leave.current?.focus(); }, [leaving]);

  /** Checks the links as the server will, saves them when they changed, and returns the draft's revision; null on a problem. */
  async function saveLinks() {
    const found: Record<string, string> = {};
    for (const field of links) { const problem = linkProblem(field, value(field)); if (problem) found[field.key] = problem; }
    setErrors(found);
    const first = links.find((field) => found[field.key]);
    if (first) { inputs.current[first.key]?.focus(); return null; }
    if (!dirty && submission.draft) return submission.draft.revision;
    try {
      const revision = await save({ links: links.map((field) => ({ field: field.key, url: value(field) })) });
      setEdits({});
      return revision;
    } catch (cause) {
      const fromServer = serverErrors(cause);
      setErrors(fromServer); setError(readableError(cause));
      inputs.current[Object.keys(fromServer)[0]]?.focus();
      return null;
    }
  }
  async function onSave(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy("save"); setError(""); setNotice("");
    if (await saveLinks() !== null) setNotice("Draf tersimpan.");
    setBusy(null);
  }
  async function onSubmit() {
    if (busy) return;
    setError(""); setNotice("");
    const filled = { files: draft.files, links: links.filter((field) => value(field).trim()).map((field) => ({ field: field.key })) };
    const missing = missingWorks(track, filled);
    if (missing.length) { setError(`Belum lengkap: ${missing.join(", ")}.`); return; }
    if (same[0]) { setError(duplicateProblem(track, same[0])); return; }
    if (submission.documentsMissing) { setError(documentsFirst(submission.documentsMissing)); return; }
    if (!accepted) { setError("Centang pernyataan di atas tombol Kumpulkan."); return; }
    setBusy("submit");
    try {
      const revision = await saveLinks();
      if (revision !== null) { const receipt = await submit({ revision, accepted }); setAccepted(false); setNotice(`Karya terkumpul sebagai versi ${receipt.version}.`); onSubmitted?.(); }
    } catch (cause) { setError(readableError(cause)); } finally { setBusy(null); }
  }

  const id = (field: WorkField, part = "") => `league-work-${field.key}${part}`;
  return <form className="league-works-form" onSubmit={(event) => void onSave(event)} noValidate aria-busy={busy !== null}>
    {!submission.uploadsReady && <p className="app-notice" role="status">Unggahan berkas belum siap. Tautan sudah bisa disimpan; berkasnya menyusul begitu unggahan dibuka.</p>}
    {fields.map((field) => field.kind === "file"
      ? <FileItem key={field.key} field={field} file={draft.files.find((item) => item.field === field.key)} ready={submission.uploadsReady}
        sameAs={workLabels(track, same.find((group) => group.includes(field.key))?.filter((key) => key !== field.key) ?? [])} />
      : <div className="app-field" key={field.key}><label htmlFor={id(field)}>{field.label} {field.required && required}</label>
        <input id={id(field)} ref={(node) => { inputs.current[field.key] = node; }} type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={field.placeholder} value={value(field)} disabled={busy !== null}
          onChange={(event) => { setEdits((current) => ({ ...current, [field.key]: event.target.value })); setErrors((current) => ({ ...current, [field.key]: "" })); setNotice(""); }}
          aria-invalid={Boolean(errors[field.key])} aria-describedby={`${id(field, "-hint")}${errors[field.key] ? ` ${id(field, "-error")}` : ""}`} />
        <p className="field-hint" id={id(field, "-hint")}>{field.hint}</p>
        {errors[field.key] && <p className="field-error" id={id(field, "-error")}>{errors[field.key]}</p>}
      </div>)}
    {links.length > 0 && <div className="league-actions">
      <button type="submit" className="button button-quiet" disabled={busy !== null}>{busy === "save" ? "Menyimpan…" : "Simpan draf"}</button>
      {dirty && <span className="app-small">Ada tautan yang belum disimpan.</span>}
    </div>}
    <fieldset className="league-works-submit" disabled={busy !== null}>
      <legend>Kumpulkan</legend>
      {handedIn ? <>
        <p>Belum ada yang berubah sejak versi {submission.final!.version}. Ganti tautan atau berkas di atas, lalu kumpulkan ulang.</p>
      </> : <>
        {submission.final ? <p className="app-notice league-works-unsent" role="status"><strong>Ada perubahan yang belum dikumpulkan.</strong> Versi {submission.final.version} yang masih berlaku sampai kamu menekan Kumpulkan ulang.</p>
          : <p>Kumpulkan setelah semua butir bertanda * terisi. Timmu boleh mengumpulkan ulang sampai batas waktu; versi terakhir yang dinilai.</p>}
        {submission.documentsMissing > 0 && <p className="app-notice league-works-unsent" role="status">
          <strong>Dokumen pendaftaran dulu.</strong> {submission.documentsMissing} dokumen anggota timmu belum diunggah. Karya bisa disimpan sebagai draf, tetapi baru bisa dikumpulkan setelah semuanya diunggah di <Link href={pesertaHref("dokumen")}>menu Dokumen</Link>.
        </p>}
        <label className="league-consent">
          <input type="checkbox" checked={accepted} onChange={(event) => { setAccepted(event.target.checked); setError(""); }} aria-describedby={error ? "league-works-error" : undefined} />
          <span>Karya ini hasil kerja tim kami dan mengikuti ketentuan lomba{techLeague.guidebookUrl && <> di <a href={techLeague.guidebookUrl} target="_blank" rel="noreferrer">guidebook</a></>}.</span>
        </label>
        <button type="button" className="button button-blue" onClick={() => void onSubmit()}>{busy === "submit" ? "Mengumpulkan…" : submission.final ? "Kumpulkan ulang" : "Kumpulkan karya"} <Arrow /></button>
      </>}
    </fieldset>
    {error && <p className="field-error" id="league-works-error" role="alert">{error}</p>}
    {notice && <p className="app-notice" role="status">{notice}</p>}
    {onCancel && submission.final && (leaving ? <div className="app-notice league-works-leave" role="group" aria-labelledby="league-works-leave-title" tabIndex={-1} ref={leave}>
      <p><strong id="league-works-leave-title">Draf berbeda dari versi {submission.final.version}.</strong> Perubahan ini belum dikumpulkan{dirty && ", dan tautan yang belum disimpan akan hilang"}. Kembalikan draf ke versi {submission.final.version}, atau tutup dan lanjutkan nanti.</p>
      <div className="league-actions">
        <WorksRestore version={submission.final.version} onRestored={() => { setEdits({}); onCancel(); }} />
        <button type="button" className="button button-quiet" onClick={onCancel}>Tutup, simpan draf</button>
        <button type="button" className="text-button" onClick={() => setLeaving(false)}>Lanjut mengubah</button>
      </div>
    </div> : <div className="league-actions league-works-cancel">
      <button type="button" className="button button-quiet" disabled={busy !== null} onClick={() => { if (handedIn) onCancel(); else setLeaving(true); }}>Batal</button>
    </div>)}
  </form>;
}

/**
 * One file item: what is stored now, and a file picker that uploads as soon as a file is chosen. The browser checks the
 * type and size first; the server signs an address only for a file it accepts, and reads the upload back before it
 * counts. A refusal says what to fix, under the field, and so does a file that another item already holds (`sameAs`).
 */
function FileItem({ field, file, ready, sameAs }: { field: FileField; file?: StoredFile; ready: boolean; sameAs: string }) {
  const request = useAction(api.leagueUploads.request);
  const confirm = useAction(api.leagueUploads.confirm);
  const remove = useMutation(api.leagueUploads.remove);
  const [progress, setProgress] = useState<number | "checking" | null>(null);
  const [error, setError] = useState("");
  const id = `league-work-${field.key}`;
  const busy = progress !== null;

  async function upload(input: HTMLInputElement) {
    const chosen = input.files?.[0];
    if (!chosen || busy) return;
    const type = declaredType(field, chosen.name, chosen.type);
    const problem = fileProblem(field, type, chosen.size);
    setError(problem ?? "");
    if (problem) { input.value = ""; return; }
    setProgress(0);
    try {
      const { uploadId, url } = await request({ field: field.key, name: chosen.name, type, size: chosen.size });
      await putFile(url, chosen, type, setProgress);
      setProgress("checking");
      const result = await confirm({ uploadId });
      if (result.error) setError(result.error);
    } catch (cause) { setError(cause instanceof Error && !("data" in cause) && cause.message.startsWith("Unggahan") ? cause.message : readableError(cause)); } finally { setProgress(null); input.value = ""; }
  }
  async function clear() {
    setError("");
    try { await remove({ field: field.key }); } catch (cause) { setError(readableError(cause)); }
  }

  return <div className="app-field league-work-file">
    <label htmlFor={id}>{field.label} {field.required && required}</label>
    {file && <p className="league-work-stored"><span>{file.name} · {megabytes(file.size)} · diunggah {wibLabel(file.uploadedAt)}</span>
      <Download file={file} label={field.label} />
      <button type="button" className="text-button league-danger" aria-label={`Hapus ${field.label}`} disabled={busy} onClick={() => void clear()}>Hapus</button></p>}
    <input id={id} type="file" accept={acceptOf(field)} disabled={!ready || busy} onChange={(event) => void upload(event.target)}
      aria-invalid={Boolean(error || sameAs)} aria-describedby={`${id}-hint${sameAs ? ` ${id}-same` : ""}${error ? ` ${id}-error` : ""}`} />
    <p className="field-hint" id={`${id}-hint`}>{fileRule(field)}. {field.hint}{file && " Memilih berkas baru mengganti yang ini."}</p>
    {busy && <p className="league-work-progress" role="status">
      <progress aria-label={`Unggahan ${field.label}`} max={1} value={progress === "checking" ? 1 : progress} />
      <span>{progress === "checking" ? "Memeriksa berkas…" : `Mengunggah… ${Math.round(progress * 100)}%`}</span>
    </p>}
    {sameAs && <p className="field-error" id={`${id}-same`} role="alert">Berkas ini sama persis dengan {sameAs}. Tiap butir perlu berkasnya sendiri.</p>}
    {error && <p className="field-error" id={`${id}-error`} role="alert">{error}</p>}
  </div>;
}
