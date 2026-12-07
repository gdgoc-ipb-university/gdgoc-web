"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Arrow } from "@/components/icons";
import { readableError } from "@/lib/draft-session";
import { acceptOf, declaredType, fileProblem, fileRule, megabytes } from "@/lib/league-submission";
import { wibLabel } from "@/lib/league-time";
import { leagueWithdrawals, noRefund, withdrawalLabels, withdrawalStatement, withdrawnLabel, type OwnWithdrawalKind } from "@/lib/league-withdrawal";
import { putFile } from "@/lib/upload";

type Current = NonNullable<FunctionReturnType<typeof api.leagueWithdrawals.current>>;
type Request = NonNullable<Current["member"]>;

/**
 * Withdrawing from a registered team (#589), at the bottom of the team area in place of "Keluar dari tim": a member who
 * is not the captain asks to leave, and the captain asks to withdraw the whole team. The template for the statement
 * shows before anything is opened, the member's to a member and the team's to the captain (#656). Each opens a form
 * with one field, the signed statement (PDF, 2 MB, from that template), and says the fee is not returned. A request then
 * waits for the committee and can be taken back; a refusal shows its reason. Both buttons are quiet, and the team's
 * waits behind a confirmation. Nothing here acts at once: only the committee's confirmation changes the team.
 */
export function LeagueWithdrawal({ team }: { team: { name: string; captain: boolean; withdrawnAt: number | null } }) {
  const current = useQuery(api.leagueWithdrawals.current, {});
  const [open, setOpen] = useState<OwnWithdrawalKind | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  // Closing the form gives focus back to the button that opened it.
  useEffect(() => { if (!open && wasOpen.current) opener.current?.focus(); wasOpen.current = open !== null; }, [open]);
  if (team.withdrawnAt) return <div className="league-leave league-withdrawal">
    <h3>Pengunduran diri</h3>
    <p className="app-notice" role="status"><strong>{team.name} {withdrawnLabel.toLowerCase()}.</strong> Panitia mengonfirmasinya {wibLabel(team.withdrawnAt)}. Tim ini tidak lagi mengikuti Tech League dan tidak bisa mengumpulkan karya.</p>
  </div>;
  if (!current) return null;
  const kind: OwnWithdrawalKind = team.captain ? "team" : "member";
  const request = team.captain ? current.team : current.member;
  return <div className="league-leave league-withdrawal">
    <h3>Pengunduran diri</h3>
    {/* What a teammate sees of the captain's request: that it waits, never the statement. */}
    {!team.captain && current.team?.state === "waiting" && <p className="app-notice" role="status"><strong>Kapten timmu mengajukan pengunduran diri tim.</strong> {withdrawalLabels.waiting}.</p>}
    {request?.state === "waiting" ? <Waiting kind={kind} request={request} />
      : open ? <WithdrawalForm kind={open} teamName={team.name} ready={current.uploadsReady} onClose={() => setOpen(null)} />
        : <>
          {request?.state === "refused" && <p className="app-notice" role="status"><strong>Pengajuan {leagueWithdrawals[kind].who === "tim" ? "pengunduran diri tim" : "pengunduran dirimu"} ditolak panitia.</strong> Alasan: {request.reason} Kamu bisa mengajukan lagi.</p>}
          <p className="field-hint">{team.captain ? `${team.name} sudah terdaftar. Tim mengundurkan diri lewat surat pernyataan yang dikonfirmasi panitia. Untuk keluar sendiri, serahkan peran kapten ke anggota lain dulu.`
            : `${team.name} sudah terdaftar, jadi keluar dari tim perlu surat pernyataan yang dikonfirmasi panitia.`}</p>
          <p className="league-withdrawal-template"><a href={leagueWithdrawals[kind].template} target="_blank" rel="noreferrer">{leagueWithdrawals[kind].templateTitle} <Arrow external size={18} /></a></p>
          <button type="button" className="text-button league-danger" ref={opener} onClick={() => setOpen(kind)}>{leagueWithdrawals[kind].label}</button>
        </>}
  </div>;
}

/** A request that waits for the committee: when it was sent, the statement for the one who asked, and "Batalkan". */
function Waiting({ kind, request }: { kind: OwnWithdrawalKind; request: Request }) {
  const cancel = useMutation(api.leagueWithdrawals.cancel);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run() {
    setBusy(true); setError("");
    try { await cancel({ withdrawalId: request._id }); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); setAsking(false); }
  }
  return <div className="league-withdrawal-waiting">
    <p><span className="app-status" data-status="submitted">{withdrawalLabels.waiting}</span></p>
    <p>{kind === "team" ? "Pengunduran diri tim" : "Pengunduran dirimu dari tim"} diajukan {wibLabel(request.askedAt)}. Sampai panitia mengonfirmasi, {kind === "team" ? "timmu tetap terdaftar" : "kamu tetap anggota tim ini"}.</p>
    {request.file && <p className="league-work-stored"><span>{request.file.name} · {megabytes(request.file.size)}</span> <StatementDownload withdrawalId={request._id} /></p>}
    {request.own && (asking ? <span className="league-confirm" role="group">
      <span>Batalkan pengajuan ini? Suratnya dihapus.</span>
      <button type="button" className="text-button league-danger" disabled={busy} onClick={() => void run()}>Ya, batalkan</button>
      <button type="button" className="text-button" onClick={() => setAsking(false)}>Tidak</button>
    </span> : <button type="button" className="text-button" onClick={() => setAsking(true)}>Batalkan pengajuan</button>)}
    {error && <p className="field-error" role="alert">{error}</p>}
  </div>;
}

/** Opens the statement through a signed link that lasts five minutes. */
export function StatementDownload({ withdrawalId, label = "surat pernyataan" }: { withdrawalId: Id<"leagueWithdrawals">; label?: string }) {
  const download = useAction(api.leagueWithdrawals.download);
  const [error, setError] = useState("");
  async function open() {
    setError("");
    try { window.location.assign(await download({ withdrawalId })); } catch (cause) { setError(readableError(cause)); }
  }
  return <><button type="button" className="text-button" aria-label={`Unduh ${label}`} onClick={() => void open()}>Unduh</button>{error && <span className="field-error" role="alert">{error}</span>}</>;
}

/**
 * The form of one withdrawal: the template, the signed statement, the fee rule, and for the team a box to tick. The
 * statement uploads when the form is sent, straight to the bucket; the server reads it back before the request exists.
 */
function WithdrawalForm({ kind, teamName, ready, onClose }: { kind: OwnWithdrawalKind; teamName: string; ready: boolean; onClose: () => void }) {
  const request = useAction(api.leagueWithdrawals.request);
  const confirm = useAction(api.leagueWithdrawals.confirm);
  const [file, setFile] = useState<File | null>(null);
  const [sure, setSure] = useState(false);
  const [progress, setProgress] = useState<number | "checking" | null>(null);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const busy = progress !== null;
  const what = leagueWithdrawals[kind];
  const id = `league-withdrawal-${kind}`;

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!file) { setError("Pilih surat pernyataan yang sudah ditandatangani."); input.current?.focus(); return; }
    const type = declaredType(withdrawalStatement, file.name, file.type);
    const problem = fileProblem(withdrawalStatement, type, file.size);
    if (problem) { setError(problem); input.current?.focus(); return; }
    if (kind === "team" && !sure) { setError("Centang pernyataan di atas tombol untuk mengajukan."); return; }
    setError(""); setProgress(0);
    try {
      const { withdrawalId, url } = await request({ kind, name: file.name, type, size: file.size });
      await putFile(url, file, type, setProgress);
      setProgress("checking");
      const result = await confirm({ withdrawalId });
      if (result.error) setError(result.error);
    } catch (cause) { setError(cause instanceof Error && !("data" in cause) && cause.message.startsWith("Unggahan") ? cause.message : readableError(cause)); } finally { setProgress(null); }
  }

  return <form className="league-withdrawal-form" onSubmit={(event) => void send(event)} noValidate aria-labelledby={`${id}-title`} aria-busy={busy}>
    <h4 id={`${id}-title`} ref={heading} tabIndex={-1}>{what.label}</h4>
    <p>{kind === "team" ? `${teamName} berhenti mengikuti Tech League setelah panitia mengonfirmasi. Tim yang sudah mengundurkan diri tidak bisa lagi mengumpulkan karya.`
      : `Kamu keluar dari ${teamName} setelah panitia mengonfirmasi. Dokumen pendaftaranmu ikut dihapus dari tim.`} <strong>{noRefund}</strong></p>
    <p>Isi dan tanda tangani <a href={what.template} target="_blank" rel="noreferrer">{what.templateTitle}</a>, lalu unggah sebagai PDF.</p>
    {!ready && <p className="app-notice" role="status">Unggahan berkas belum siap. Coba lagi nanti.</p>}
    <div className="app-field league-work-file">
      <label htmlFor={id}>{withdrawalStatement.label} <span aria-hidden="true">*</span></label>
      <input id={id} ref={input} type="file" required accept={acceptOf(withdrawalStatement)} disabled={!ready || busy} onChange={(event) => { setFile(event.target.files?.[0] ?? null); setError(""); }}
        aria-invalid={Boolean(error)} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`} />
      <p className="field-hint" id={`${id}-hint`}>{fileRule(withdrawalStatement)}. {withdrawalStatement.hint}</p>
    </div>
    {kind === "team" && <label className="league-consent">
      <input type="checkbox" checked={sure} disabled={busy} onChange={(event) => { setSure(event.target.checked); setError(""); }} />
      <span>Saya kapten {teamName} dan mengajukan pengunduran diri seluruh tim.</span>
    </label>}
    {busy && <p className="league-work-progress" role="status">
      <progress aria-label="Unggahan surat pernyataan" max={1} value={progress === "checking" ? 1 : progress} />
      <span>{progress === "checking" ? "Memeriksa berkas…" : `Mengunggah… ${Math.round(progress * 100)}%`}</span>
    </p>}
    {error && <p className="field-error" id={`${id}-error`} role="alert">{error}</p>}
    <div className="league-actions">
      <button type="submit" className="button button-quiet" disabled={!ready || busy}>{busy ? "Mengajukan…" : "Ajukan pengunduran diri"}</button>
      <button type="button" className="button button-quiet" disabled={busy} onClick={onClose}>Batal</button>
    </div>
  </form>;
}
