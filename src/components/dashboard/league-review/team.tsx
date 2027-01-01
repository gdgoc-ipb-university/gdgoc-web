"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAction, useMutation } from "@/lib/backend/hooks";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/lib/backend/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { readableError } from "@/lib/draft-session";
import { documentKind, maxReasonLength, reviewLabels, type DocumentReview } from "@/lib/league-document";
import { presetReasons } from "@/lib/league-review";
import { megabytes, signedUrlSeconds } from "@/lib/league-submission";
import { leagueWithdrawals, withdrawalLabels } from "@/lib/league-withdrawal";
import { dateLabel, LoadingPanel } from "../../appreciation/shared";
import { DocumentDownload } from "../../league/documents";
import { PixelIcon } from "../../pixel-icons";
import { ConfirmDialog, DashboardDialog, DialogContent, DialogFooter } from "../data-table";
import { LoadedQueryScope, STAFF_RELOAD_MS, useLoadedQuery, useReloadLoaded } from "../loaded-query";
import { memberPath } from "../members";
import { can, useDashboardViewer } from "../viewer";
import { documentTone, ReviewStateBadge, reviewTeamPath, useReviewListHref } from "./shared";
import { NoAccess } from "../no-access";
import { Breadcrumbs } from "../breadcrumbs";

type Team = NonNullable<FunctionReturnType<typeof api.leagueDocuments.reviewTeam>>;
type Member = Team["members"][number];
type Item = Member["documents"][number];
/** One document on the page, with whose it is, in the order the page shows them. */
type Entry = { id: string; member: Member; item: Item };

/**
 * One team's registration documents for a reviewer (#681): each member with their three documents, the team's
 * withdrawal letters and payment, and the next team waiting. A document opens in a preview, and is accepted or asked
 * again with a reason; "Terima semua" accepts what a member has waiting, and "Terima semua yang menunggu" what the whole
 * team has, each after a confirmation that counts them. J and K move between documents, P previews, A accepts and R
 * asks again; after a decision the next waiting document takes the focus.
 */
export function LeagueReviewTeam({ code }: { code: string }) {
  return <LoadedQueryScope><ReviewTeam code={code} /></LoadedQueryScope>;
}

function ReviewTeam({ code }: { code: string }) {
  const viewer = useDashboardViewer();
  const team = useLoadedQuery(api.leagueDocuments.reviewTeam, can(viewer, "league.documents.review") ? { code } : "skip", { everyMs: STAFF_RELOAD_MS });
  const listHref = useReviewListHref();
  const back = (page?: string) => <Breadcrumbs trail={[{ label: "Dokumen Tech League", href: listHref }, ...(page ? [{ label: page }] : [])]} />;
  if (!can(viewer, "league.documents.review")) return <NoAccess permission="league.documents.review" />;
  if (team === undefined) return <>{back()}<LoadingPanel label="Memuat dokumen tim…" /></>;
  if (team === null) return <>{back()}<div className="app-empty"><h1>Tim tidak ditemukan.</h1><p>Kode {code.toUpperCase()} tidak cocok dengan tim musim ini. Periksa kodenya, atau cari tim dari daftar.</p></div></>;
  return <>{back(team.name)}<TeamReview key={team._id} team={team} /></>;
}

function TeamReview({ team }: { team: Team }) {
  const decide = useMutation(api.leagueDocuments.decide);
  const reload = useReloadLoaded();
  // Decisions made here show at once, before the next load brings them back from the server.
  const [decided, setDecided] = useState<Record<string, DocumentReview>>({});
  const [active, setActive] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<Entry | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [said, setSaid] = useState("");
  // The documents the open confirmation counted, and whose they are (null for the whole team); only these are sent, so one
  // that arrives meanwhile is never accepted unseen.
  const [batch, setBatch] = useState<{ entries: Entry[]; member: Member | null } | null>(null);
  const rows = useRef(new Map<string, HTMLLIElement>());
  const nextLink = useRef<HTMLAnchorElement>(null);

  const canDecide = !team.own && !team.withdrawnAt;
  const entries: Entry[] = team.members.flatMap((member) => member.documents.map((item) => ({ id: `${member._id}:${item.kind}`, member, item })));
  const reviewOf = (entry: Entry): DocumentReview | "missing" => entry.item.file ? decided[entry.item.file._id] ?? entry.item.file.review : "missing";
  const name = (entry: Entry) => `${entry.item.label} · ${entry.member.name}`;

  function focus(id: string | null) {
    setActive(id);
    if (id) rows.current.get(id)?.focus(); else nextLink.current?.focus();
  }
  /** After a decision: the next document still waiting, after this one and then from the top; else "Tim berikutnya". */
  function moveOn(from: string, also: Record<string, DocumentReview>) {
    const index = entries.findIndex((entry) => entry.id === from);
    const order = [...entries.slice(index + 1), ...entries.slice(0, index)];
    const next = order.find((entry) => entry.item.file && (also[entry.item.file._id] ?? decided[entry.item.file._id] ?? entry.item.file.review) === "waiting");
    focus(next?.id ?? null);
  }

  async function send(entry: Entry, decision: DocumentReview, reason?: string) {
    const file = entry.item.file;
    if (!file || !canDecide) return;
    if (decision === "again" && !reason?.trim()) { setErrors({ ...errors, [entry.id]: "Tulis alasan supaya tim tahu apa yang perlu diperbaiki." }); return; }
    setBusy(entry.id); setErrors({ ...errors, [entry.id]: "" });
    try {
      await decide({ documentId: file._id, decision: decision === "accepted" ? "accepted" : "again", ...(decision === "again" ? { reason } : {}) });
      const also = { ...decided, [file._id]: decision };
      setDecided(also); setAsking(null); setPreviewing(null);
      setSaid(`${decision === "accepted" ? "Diterima" : "Diminta ulang"}: ${name(entry)}.`);
      reload();
      moveOn(entry.id, also);
    } catch (cause) { setErrors((now) => ({ ...now, [entry.id]: readableError(cause) })); } finally { setBusy(null); }
  }

  /** The documents still waiting: the whole team's, or one member's. */
  const waitingEntries = (member?: Member) => entries.filter((entry) => entry.item.file && reviewOf(entry) === "waiting" && (!member || entry.member._id === member._id));
  /** Where a batch's busy state and its error show: under the team's header, or under the member's name. */
  const batchKey = (member: Member | null) => member ? `member:${member._id}` : "team";

  /**
   * "Terima semua" for the team or one member: accepts the documents the confirmation counted, one `decide` each and one
   * after the other (not `acceptMember`, which takes whatever waits at that moment). `decide` refuses a file the captain
   * replaced meanwhile, so that one stays waiting for a look; a failure does not stop the rest, and the tally says how
   * many went through.
   */
  async function acceptBatch({ entries: counted, member }: NonNullable<typeof batch>) {
    const key = batchKey(member);
    setBusy(key); setErrors((now) => ({ ...now, [key]: "" }));
    const done: Record<string, DocumentReview> = {};
    let failed = 0, reason = "";
    for (const entry of counted) {
      try { await decide({ documentId: entry.item.file!._id, decision: "accepted" }); done[entry.item.file!._id] = "accepted"; }
      catch (cause) { failed += 1; reason ||= readableError(cause); }
    }
    const accepted = counted.length - failed;
    const also = { ...decided, ...done };
    setDecided(also); setBatch(null); setBusy(null);
    setSaid(`${accepted} dokumen${member ? ` milik ${member.name}` : ""} diterima${failed ? `, ${failed} gagal` : ""}.`);
    if (failed) setErrors((now) => ({ ...now, [key]: `${accepted} dokumen diterima, ${failed} gagal: ${reason} Yang gagal masih menunggu pemeriksaan; muat ulang halaman lalu periksa lagi.` }));
    if (accepted) reload();
    moveOn(counted.at(-1)!.id, also);
  }

  // The shortcuts, while nothing is being typed and no dialog is open.
  const keys = useRef<(event: KeyboardEvent) => void>(() => {});
  keys.current = (event) => {
    const target = event.target as HTMLElement;
    if (event.altKey || event.ctrlKey || event.metaKey || previewing || batch || target.closest("input, textarea, select, [contenteditable], [role='dialog']")) return;
    const index = entries.findIndex((entry) => entry.id === active);
    const entry = index >= 0 ? entries[index] : null;
    const key = event.key.toLowerCase();
    if (key === "j" || key === "k") {
      event.preventDefault();
      const step = key === "j" ? 1 : -1;
      focus(entries[index < 0 ? 0 : Math.min(entries.length - 1, Math.max(0, index + step))].id);
    } else if (entry?.item.file && key === "p") { event.preventDefault(); setPreviewing(entry); }
    else if (entry?.item.file && canDecide && key === "a" && reviewOf(entry) !== "accepted") { event.preventDefault(); void send(entry, "accepted"); }
    else if (entry?.item.file && canDecide && key === "r") { event.preventDefault(); setAsking(entry.id); }
  };
  useEffect(() => {
    const listener = (event: KeyboardEvent) => keys.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const progress = team.progress;
  // The server sends only letters the committee has to decide or has decided.
  const papers = team.papers.flatMap((paper) => paper.state === "pending" || paper.state === "rejected" ? [] : [{ ...paper, state: paper.state }]);
  return <>
    <header className="dash-review-heading">
      <h1>{team.name}</h1>
      <p className="dash-review-meta"><span className="dash-league-code">{team.code}</span> · {team.trackName} · {team.members.length} anggota · {team.paid ? "Lunas" : "Belum bayar"}</p>
      <div className="dash-review-standing">
        {team.accepted ? <ReviewStateBadge state="accepted" label="Diterima" /> : <ReviewStateBadge state={team.state} />}
        <span>{progress.accepted} dari {progress.needed} dokumen diterima{progress.waiting ? ` · ${progress.waiting} menunggu` : ""}{progress.again ? ` · ${progress.again} diminta ulang` : ""}{progress.missing ? ` · ${progress.missing} belum diunggah` : ""}</span>
        {canDecide && waitingEntries().length > 0 && <button type="button" className="button button-blue dash-review-all" disabled={busy !== null} onClick={() => setBatch({ entries: waitingEntries(), member: null })}>
          Terima semua yang menunggu ({waitingEntries().length})</button>}
      </div>
      {errors.team && <p className="field-error" role="alert">{errors.team}</p>}
      {team.next && <Link className="button button-quiet dash-review-next" href={reviewTeamPath(team.next)}>Tim berikutnya <PixelIcon name="arrow-right" size={18} /></Link>}
    </header>
    {team.own && <p className="app-notice">Ini timmu. Dokumen tim sendiri diperiksa pemeriksa lain, jadi di sini kamu hanya melihatnya.</p>}
    {team.withdrawnAt && <p className="app-notice">Tim ini mengundurkan diri pada {dateLabel(team.withdrawnAt)}. Dokumennya tidak perlu diperiksa lagi.</p>}
    {!team.accepted && !team.withdrawnAt && progress.complete && !team.paid && <p className="app-notice">Semua dokumen sudah diterima. Tim ini menjadi “Diterima” setelah pembayarannya lunas.</p>}
    <p className="app-small dash-review-privacy">Dokumen ini data pribadi peserta. Buka seperlunya: pratinjau dan unduhan berlaku {signedUrlSeconds / 60} menit, dan setiap pembukaan serta keputusan tercatat di riwayat akses.</p>
    {canDecide && <p className="app-small dash-review-keys">Pintasan: <kbd>J</kbd> <kbd>K</kbd> pindah dokumen · <kbd>P</kbd> pratinjau · <kbd>A</kbd> terima · <kbd>R</kbd> minta ulang.</p>}
    <p className="sr-only" role="status">{said}</p>

    {team.members.map((member) => {
      const waiting = member.documents.filter((item) => item.file && (decided[item.file._id] ?? item.file.review) === "waiting").length;
      const memberKey = `member:${member._id}`;
      return <section key={member._id} className="app-panel dash-review-member" aria-labelledby={`member-${member._id}`}>
        <div className="dash-review-member-head">
          <h2 id={`member-${member._id}`}>{member.name}{member.you && <span className="app-small"> (kamu)</span>}</h2>
          {member.captain && <span className="app-status">Kapten</span>}
          {member.memberPage && <Link className="text-button" href={memberPath(member.ownerId)}>Halaman anggota</Link>}
          {canDecide && waiting > 0 && <button type="button" className="button button-quiet dash-review-all" disabled={busy !== null} aria-label={`Terima semua (${waiting}) milik ${member.name}`} onClick={() => setBatch({ entries: waitingEntries(member), member })}>
            {busy === memberKey ? "Menyimpan…" : `Terima semua (${waiting})`}</button>}
        </div>
        {errors[memberKey] && <p className="field-error" role="alert">{errors[memberKey]}</p>}
        <ul className="dash-review-docs">{member.documents.map((item) => {
          const entry = { id: `${member._id}:${item.kind}`, member, item };
          return <DocumentRow key={entry.id} entry={entry} review={reviewOf(entry)} active={active === entry.id} canDecide={canDecide} busy={busy === entry.id} error={errors[entry.id] ?? ""}
            asking={asking === entry.id} rowRef={(element) => { if (element) rows.current.set(entry.id, element); else rows.current.delete(entry.id); }}
            onFocus={() => setActive(entry.id)} onPreview={() => setPreviewing(entry)} onAccept={() => void send(entry, "accepted")}
            onAsk={() => setAsking(entry.id)} onCancel={() => { setAsking(null); focus(entry.id); }} onSend={(reason) => void send(entry, "again", reason)} />;
        })}</ul>
      </section>;
    })}

    {papers.length > 0 && <section className="app-panel dash-review-papers" aria-labelledby="review-papers">
      <h2 id="review-papers">Surat pengunduran diri</h2>
      <p className="app-small">Staf memutuskan surat ini di halaman Tech League.</p>
      <ul>{papers.map((paper) => <li key={paper._id}>
        <span>{paper.kind === "removal" ? `Kapten mengeluarkan anggota · ${paper.target ?? "anggota"}` : paper.kind === "member" ? `${leagueWithdrawals.member.label} · ${paper.member}` : leagueWithdrawals.team.label}</span>
        <span className="app-status dash-status" data-status={paper.state === "waiting" ? "missing" : paper.state === "confirmed" ? "done" : "closed"}>{withdrawalLabels[paper.state]}</span>
        <span className="app-small">{dateLabel(paper.decidedAt ?? paper.askedAt)}{paper.reason && ` · ${paper.reason}`}</span>
      </li>)}</ul>
    </section>}

    <div className="dash-review-end">
      {team.next ? <Link ref={nextLink} className="button button-blue" href={reviewTeamPath(team.next)}>Tim berikutnya <PixelIcon name="arrow-right" size={18} /></Link>
        : <p className="app-small" tabIndex={-1}>Tidak ada tim lain yang menunggu pemeriksaan.</p>}
    </div>
    {batch && <ConfirmDialog open title={batch.member ? `Terima semua dokumen ${batch.member.name}?` : "Terima semua dokumen yang menunggu?"} confirmLabel={`Ya, terima ${batch.entries.length} dokumen`} busy={busy === batchKey(batch.member)} error=""
      onClose={() => setBatch(null)} onConfirm={() => void acceptBatch(batch)}
      message={<>Kamu akan menerima {batch.entries.length} dokumen {batch.member ? `milik ${batch.member.name} di tim ${team.name}` : `dari ${new Set(batch.entries.map((entry) => entry.member._id)).size} anggota tim ${team.name}`} yang masih menunggu pemeriksaan. Dokumen yang diminta ulang dan yang belum diunggah tidak diubah. Setiap keputusan tercatat di riwayat akses atas namamu, dan tim melihat dokumennya terkunci sebagai diterima.</>} />}
    {previewing?.item.file && <Preview entry={previewing} review={reviewOf(previewing)} canDecide={canDecide} busy={busy === previewing.id}
      onClose={() => { const id = previewing.id; setPreviewing(null); focus(id); }} onAccept={() => void send(previewing, "accepted")}
      onAsk={() => { setAsking(previewing.id); setPreviewing(null); }} />}
  </>;
}

type RowProps = {
  entry: Entry; review: DocumentReview | "missing"; active: boolean; canDecide: boolean; busy: boolean; error: string; asking: boolean;
  rowRef: (element: HTMLLIElement | null) => void; onFocus: () => void; onPreview: () => void; onAccept: () => void; onAsk: () => void; onCancel: () => void; onSend: (reason: string) => void;
};

function DocumentRow({ entry, review, active, canDecide, busy, error, asking, rowRef, onFocus, onPreview, onAccept, onAsk, onCancel, onSend }: RowProps) {
  const { item, member } = entry;
  const file = item.file;
  const id = `doc-${entry.id.replace(":", "-")}`;
  const what = `${item.label} · ${member.name}`;
  return <li ref={rowRef} className="dash-review-doc" data-active={active || undefined} tabIndex={-1} aria-labelledby={id} onFocus={onFocus}>
    <div className="dash-review-doc-main">
      <h3 id={id}>{item.label}</h3>
      <p className="app-small">{documentKind(item.kind)?.hint}</p>
      {file ? <p className="dash-review-file">{file.name} · {megabytes(file.size)} · diunggah {dateLabel(file.uploadedAt)}</p> : <p className="app-small">Belum diunggah.</p>}
      {file && file.review === review && review !== "waiting" && <p className="app-small">{review === "accepted" ? "Diterima" : "Diminta ulang"}{file.reviewedBy && ` oleh ${file.reviewedBy}`}{file.reviewedAt && `, ${dateLabel(file.reviewedAt)}`}.{file.reason && ` Alasan: ${file.reason}`}</p>}
    </div>
    <span className="app-status dash-status" data-status={documentTone[review]}>{reviewLabels[review]}</span>
    {file && !asking && <div className="dash-review-actions">
      <button type="button" className="button button-quiet" aria-label={`Lihat ${what}`} onClick={onPreview}><PixelIcon name="eye" size={18} />Lihat</button>
      {canDecide && review !== "accepted" && <button type="button" className="button button-blue" disabled={busy} aria-label={`Terima ${what}`} onClick={onAccept}>{busy ? "Menyimpan…" : "Terima"}</button>}
      {canDecide && <button type="button" className="text-button" disabled={busy} aria-label={`Minta ulang ${what}`} onClick={onAsk}>Minta ulang</button>}
      <DocumentDownload documentId={file._id as Id<"leagueDocuments">} label={what} />
    </div>}
    {file && asking && <AskAgain id={id} kind={item.kind} what={what} busy={busy} error={error} onCancel={onCancel} onSend={onSend} />}
    {error && !asking && <p className="field-error" role="alert">{error}</p>}
  </li>;
}

/** "Minta ulang": a reason the team reads in Dokumen, typed or picked from the kind's usual problems, then edited. */
function AskAgain({ id, kind, what, busy, error, onCancel, onSend }: { id: string; kind: string; what: string; busy: boolean; error: string; onCancel: () => void; onSend: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  return <form className="dash-review-ask" onSubmit={(event) => { event.preventDefault(); onSend(reason); }} noValidate>
    <label htmlFor={`${id}-reason`}>Alasan minta ulang</label>
    <div className="dash-review-presets" role="group" aria-label="Alasan yang sering dipakai">
      {(presetReasons[kind] ?? []).map((preset) => <button key={preset} type="button" className="dash-review-preset" aria-pressed={reason === preset} onClick={() => { setReason(preset); box.current?.focus(); }}>{preset}</button>)}
    </div>
    <textarea ref={box} id={`${id}-reason`} aria-label={`Alasan minta ulang ${what}`} rows={3} maxLength={maxReasonLength} value={reason} disabled={busy} onChange={(event) => setReason(event.target.value)}
      onKeyDown={(event) => { if (event.key === "Escape") onCancel(); }} aria-invalid={Boolean(error)} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`} />
    <p className="field-hint" id={`${id}-hint`}>Tim membaca alasan ini di menu Dokumen. Pilih alasan di atas lalu ubah seperlunya, atau tulis sendiri, maksimal {maxReasonLength} karakter.</p>
    {error && <p className="field-error" id={`${id}-error`} role="alert">{error}</p>}
    <div className="dash-actions">
      <button type="submit" className="button button-blue" disabled={busy}>{busy ? "Mengirim…" : "Kirim permintaan"}</button>
      <button type="button" className="button button-quiet" disabled={busy} onClick={onCancel}>Batal</button>
    </div>
  </form>;
}

/** The document itself in a dialog, through a five-minute address that shows it in the browser instead of saving it. */
function Preview({ entry, review, canDecide, busy, onClose, onAccept, onAsk }: { entry: Entry; review: DocumentReview | "missing"; canDecide: boolean; busy: boolean; onClose: () => void; onAccept: () => void; onAsk: () => void }) {
  const open = useAction(api.leagueDocuments.download);
  const file = entry.item.file!;
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    open({ documentId: file._id as Id<"leagueDocuments">, preview: true }).then((address) => { if (current) setUrl(address); }, (cause: unknown) => { if (current) setError(readableError(cause)); });
    return () => { current = false; };
  }, [open, file._id]);
  const what = `${entry.item.label} · ${entry.member.name}`;
  return <DashboardDialog open onClose={onClose} title={what} wide>
    <DialogContent>
      <p className="app-small">{file.name} · {megabytes(file.size)} · {reviewLabels[review]}</p>
      <div className="dash-review-preview">
        {error ? <p className="field-error" role="alert">{error}</p>
          : !url ? <p className="app-small" role="status">Membuka berkas…</p>
            : file.format === "pdf" ? <iframe src={url} title={what} />
              : /* eslint-disable-next-line @next/next/no-img-element -- a five-minute signed address, not an asset to optimise */
              <img src={url} alt={what} />}
      </div>
    </DialogContent>
    <DialogFooter>
      <button type="button" className="button button-quiet" onClick={onClose}>Tutup</button>
      {canDecide && <button type="button" className="button button-quiet" disabled={busy} onClick={onAsk}>Minta ulang</button>}
      {canDecide && review !== "accepted" && <button type="button" className="button button-blue" disabled={busy} onClick={onAccept}>{busy ? "Menyimpan…" : "Terima"}</button>}
    </DialogFooter>
  </DashboardDialog>;
}
