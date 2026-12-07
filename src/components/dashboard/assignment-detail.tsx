"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useConvex, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import type { Doc } from "../../../convex/_generated/dataModel";
import { assignmentAudience, assignmentLimits, assignmentMaxScore, assignmentPath, matchesRubric, scoreLabel, submissionFilterLabels, submissionFilters, type RubricCriterion, type RubricScore, type SubmissionFilter } from "@/lib/assignment";
import { exportFileName, submissionsCsv, type ExportRow } from "@/lib/assignment-export";
import { readableError } from "@/lib/draft-session";
import { editorDoc, richText, type RichDoc } from "@/lib/rich-text";
import { sendFile } from "@/lib/upload";
import { LoadingPanel, dateLabel } from "../appreciation/shared";
import { Arrow } from "../icons";
import { MissingAssignment } from "./assignments";
import { AssignmentStatusBadge, AudienceBadge, CopyLinkButton, DueLabel, FileLink, ScoreBadge, SubmissionBadge, useNow } from "./shared";
import { RichTextView } from "../rich-text-view";
import { RichTextEditor } from "./rich-text-editor";
import { SubmissionForm, type SubmissionActions } from "./submission-form";
import { PixelIcon } from "../pixel-icons";
import { Pagination, useKeptResult } from "./data-table";
import { DEFAULT_PAGE_SIZE, pageSizes } from "@/lib/member-table";
import { ListEmpty, ListSearch, StateTabs, useListParams, useServerPage } from "./list-tools";
import { FlagBadge, FlagSolves, FlagStats, FlagSummary, MemberFlag, SolveBadge, type Challenge } from "./flag-task";

type Detail = NonNullable<FunctionReturnType<typeof api.assignments.get>>;

export function AssignmentDetail({ id }: { id: string }) {
  const data = useQuery(api.assignments.get, { id });
  const now = useNow();
  const router = useRouter();
  // Old IDs and renamed slugs land on the current link.
  const slug = data?.assignment.slug;
  useEffect(() => { if (slug && slug !== id) router.replace(`/dashboard/tugas/${slug}`); }, [slug, id, router]);
  if (data === undefined) return <LoadingPanel label="Memuat tugas…" />;
  if (!data) return <MissingAssignment />;
  const { assignment } = data;
  return <>
    <Link className="text-button app-back" href="/dashboard/tugas"><PixelIcon name="arrow-left" size={24} />{data.canReview ? "Kelola tugas" : "Semua tugas"}</Link>
    <article className="dash-assignment" aria-labelledby="assignment-title">
      <div className="app-record-top"><AssignmentStatusBadge status={assignment.status} />{assignment.kind === "flag" && <FlagBadge />}{data.canReview && <AudienceBadge audience={assignmentAudience(assignment)} cohort={data.cohort} cohortRoles={assignment.cohortRoles} />}{!data.canReview && data.challenge && <SolveBadge points={data.challenge.mine?.points ?? null} />}{!data.canReview && !data.challenge && <SubmissionBadge submittedAt={data.submission?.submittedAt ?? null} late={data.submission?.late ?? false} />}{!data.canReview && data.submission && <ScoreBadge score={data.submission.score} maxScore={assignmentMaxScore(assignment)} reviewedAt={data.submission.reviewedAt} stale={data.submission.stale} revisionRequestedAt={data.submission.revisionRequestedAt} />}</div>
      <h1 id="assignment-title">{assignment.title}</h1>
      <div className="dash-assignment-meta"><DueLabel dueAt={assignment.dueAt} now={now} open={assignment.status === "published"} /><CopyLinkButton path={assignmentPath(assignment)} /></div>
      <RichTextView className="dash-instructions" json={assignment.descriptionDoc} text={assignment.description} plain={<div className="dash-instructions">{assignment.description}</div>} />
      {assignment.rubric && assignment.rubric.length > 0 && <div className="dash-rubric" aria-labelledby="rubric-title"><p className="eyebrow" id="rubric-title">RUBRIK PENILAIAN · {assignmentMaxScore(assignment)} POIN</p>
        <ol className="dash-rubric-list">{assignment.rubric.map((criterion, index) => <li key={index}><span>{criterion.name}</span><b>{criterion.max} poin</b></li>)}</ol></div>}
    </article>
    {data.canManage && assignment.kind === "flag" ? <><StaffControls assignment={assignment} />{data.challenge && <FlagStats challenge={data.challenge} />}<FlagSummary task={assignment} flag={data.flag} /><FlagSolves id={assignment._id} /></>
      : data.canManage ? <><StaffControls assignment={assignment} /><AssignmentReviewers assignment={assignment} reviewers={data.reviewers} /><SubmissionList assignment={assignment} now={now} />{assignment.status !== "draft" && <MissingList assignment={assignment} />}</>
      : data.canReview ? <><p className="app-notice">{data.cohort ? `Kamu menilai tugas ini sebagai mentor ${data.cohort.name} atau penilai yang ditunjuk.` : "Kamu ditunjuk sebagai penilai tugas ini."} Kamu bisa menilai kiriman dan meminta revisi, tetapi tidak bisa mengubah atau menutup tugas. Email member tidak ditampilkan.</p><SubmissionList assignment={assignment} now={now} />{assignment.status !== "draft" && <MissingList assignment={assignment} />}</>
      : data.challenge ? <MemberFlagTask assignment={assignment} challenge={data.challenge} now={now} />
      : <MemberSubmission data={data} now={now} />}
  </>;
}

/** A flag task (#240) takes flags while it is open and before its due date; without one (#276), until it is closed. */
function MemberFlagTask({ assignment, challenge, now }: { assignment: Doc<"assignments">; challenge: Challenge; now: number }) {
  const submitFlag = useMutation(api.assignments.submitFlag);
  const open = assignment.status === "published" && (assignment.dueAt === undefined || now <= assignment.dueAt);
  return <MemberFlag challenge={challenge} open={open} closedText={assignment.status === "closed" ? "Tugas ini sudah ditutup." : "Tenggatnya sudah lewat."} onSubmit={(flag) => submitFlag({ assignmentId: assignment._id, flag })} />;
}

function MemberSubmission({ data, now }: { data: Detail; now: number }) {
  const { assignment, submission, files } = data;
  const generateUploadUrl = useMutation(api.assignments.generateUploadUrl);
  const attachFile = useMutation(api.assignments.attachFile);
  const removeFile = useMutation(api.assignments.removeFile);
  const submit = useMutation(api.assignments.submit);
  const actions: SubmissionActions = {
    async upload(file, { onProgress, signal }) {
      const url = await generateUploadUrl({ assignmentId: assignment._id });
      const storageId = await sendFile(url, file, onProgress, signal);
      return attachFile({ assignmentId: assignment._id, storageId, name: file.name });
    },
    removeFile: (fileId) => removeFile({ fileId }),
    submit: (args) => submit({ assignmentId: assignment._id, ...args }),
  };
  const result = submission?.reviewedAt ? <ReviewResult submission={submission} maxScore={assignmentMaxScore(assignment)} /> : null;
  const revising = submission?.revisionRequestedAt != null;
  if (assignment.status === "closed" && !revising) {
    return <>{result}<section className="app-form-section dash-closed" aria-labelledby="closed-title"><h2 id="closed-title">Pengumpulan sudah ditutup.</h2>
      {submission ? <><p>Kamu mengirim pada {dateLabel(submission.submittedAt)}{submission.late ? " (terlambat)" : ""}.</p>{submission.answer && <RichTextView className="dash-answer" json={submission.answerDoc} text={submission.answer} />}<ul className="dash-file-list">{files.filter((file) => file.attached).map((file) => <li key={file._id}><FileLink file={file} /></li>)}</ul></>
        : <p>Kamu belum mengirim tugas ini sebelum pengumpulan ditutup.</p>}
    </section></>;
  }
  return <>{result}{revising && <p className="app-notice">{assignment.status === "closed" ? "Pengumpulan sudah ditutup, tetapi formulir ini dibuka kembali untukmu." : "Perbaiki kirimanmu sesuai umpan balik di atas."} Setelah kamu mengirim ulang, peninjau akan menilainya lagi.</p>}<SubmissionForm key={assignment._id} submission={submission} files={files} dueAt={assignment.dueAt} now={now} actions={actions} /></>;
}

type Reviewed = { score: number | null; breakdown: RubricScore[] | null; feedback: string | null; feedbackDoc: string | null; reviewedAt: number | null; reviewerName: string | null; stale: boolean; revisionRequestedAt: number | null };

/** What the member sees once a reviewer has scored or commented. A rubric score shows the criteria as they were when scored. */
function ReviewResult({ submission, maxScore }: { submission: Reviewed; maxScore: number }) {
  const breakdown = submission.breakdown?.length ? submission.breakdown : null;
  return <section className="app-panel dash-result" aria-labelledby="result-title">
    <p className="eyebrow">HASIL PENILAIAN</p>
    <h2 id="result-title">{submission.revisionRequestedAt !== null ? "Peninjau meminta revisi." : submission.score === null ? "Ada umpan balik untukmu." : "Kirimanmu sudah dinilai."}</h2>
    {submission.score !== null && <p className="dash-score">{submission.score}<small>dari {breakdown ? breakdown.reduce((sum, entry) => sum + entry.max, 0) : maxScore}</small></p>}
    {breakdown && <ol className="dash-rubric-list dash-rubric-result">{breakdown.map((entry, index) => <li key={index}><span>{entry.name}</span><b>{scoreLabel(entry.points, entry.max)}</b></li>)}</ol>}
    {submission.feedback && <RichTextView className="dash-feedback" json={submission.feedbackDoc} text={submission.feedback} plain={<p className="dash-feedback">{submission.feedback}</p>} />}
    <p className="app-small">{submission.revisionRequestedAt !== null ? "Revisi diminta" : "Dinilai"} {submission.reviewedAt ? dateLabel(submission.reviewedAt) : ""}{submission.reviewerName ? ` oleh ${submission.reviewerName}` : ""}.</p>
    {submission.stale && <p className="app-notice">Kamu memperbarui kiriman setelah penilaian ini. Nilai di atas berlaku untuk versi sebelumnya sampai ditinjau lagi.</p>}
  </section>;
}

/** Staff choose members who may review this assignment, e.g. a Catalyst role's mentors. */
function AssignmentReviewers({ assignment, reviewers }: { assignment: Doc<"assignments">; reviewers: Detail["reviewers"] }) {
  const setReviewer = useMutation(api.assignments.setReviewer);
  const [search, setSearch] = useState("");
  const term = search.trim();
  const found = useQuery(api.dashboard.members, term.length >= 2 ? { search: term, filters: {}, page: 1, pageSize: 6 } : "skip");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function change(ownerId: string, reviewer: boolean) {
    setBusy(true); setError("");
    try { await setReviewer({ id: assignment._id, ownerId, reviewer }); if (reviewer) setSearch(""); }
    catch (cause) { setError(readableError(cause)); }
    finally { setBusy(false); }
  }
  const candidates = (found?.rows ?? []).filter((row) => row.active && !row.permissions.includes("assignments.review") && !reviewers.some((reviewer) => reviewer.ownerId === row.ownerId));
  return <section className="dash-reviewers" aria-labelledby="reviewers-title">
    <div className="app-section-heading"><div><p className="eyebrow">PENILAI</p><h2 id="reviewers-title">Penilai tugas ini</h2></div><span className="app-small">Admin dan pemilik selalu bisa menilai.</span></div>
    <p className="app-small">Penilai bisa melihat kiriman, memberi nilai, dan meminta revisi untuk tugas ini saja, tanpa email member dan tanpa akses admin.</p>
    {reviewers.length > 0 && <ul className="dash-reviewer-list">{reviewers.map((reviewer) => <li key={reviewer.ownerId}><span>{reviewer.name}</span><button type="button" className="text-button text-danger" disabled={busy} onClick={() => void change(reviewer.ownerId, false)} aria-label={`Hapus ${reviewer.name} dari penilai`}>Hapus</button></li>)}</ul>}
    <div className="app-field"><label htmlFor="reviewer-search">Tambah penilai</label><input id="reviewer-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama member" /></div>
    {term.length >= 2 && (found === undefined ? <p className="app-small" role="status">Mencari…</p> : !candidates.length ? <p className="app-small">Tidak ada member aktif yang cocok.</p>
      : <ul className="dash-reviewer-list">{candidates.map((row) => <li key={row.ownerId}><span>{row.fullName}<small className="app-small"> · {row.campus}</small></span><button type="button" className="text-button" disabled={busy} onClick={() => void change(row.ownerId, true)}>Tambahkan</button></li>)}</ul>)}
    {error && <p className="field-error" role="alert">{error}</p>}
  </section>;
}

function StaffControls({ assignment }: { assignment: Doc<"assignments"> }) {
  const router = useRouter();
  const setStatus = useMutation(api.assignments.setStatus);
  const remove = useMutation(api.assignments.remove);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  async function run(action: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await action(); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  const change = (status: Doc<"assignments">["status"]) => run(() => setStatus({ id: assignment._id, revision: assignment.revision, status }));
  const hint = assignment.kind === "flag" && assignment.status !== "draft" ? (assignment.status === "published" ? `Member dari sasaran bisa mengirim flag sampai ${assignment.dueAt === undefined ? "tugas ini ditutup" : "tenggat"}.` : "Member bisa melihat tugas ini, tetapi tidak bisa mengirim flag lagi.")
    : { draft: "Draft hanya terlihat oleh admin.", published: assignment.cohortId ? "Peserta aktif dari peran sasaran bisa melihat dan mengumpulkan tugas ini." : "Member aktif dari kelompok sasaran bisa melihat dan mengumpulkan tugas ini.", closed: "Member bisa melihat tugas dan kirimannya, tetapi tidak bisa mengirim lagi." }[assignment.status];
  return <section className="dash-controls" aria-label="Kelola tugas">
    <p className="app-small">{hint}</p>
    <div className="app-inline-actions">
      {assignment.status !== "published" && <button className="button button-blue" disabled={busy} onClick={() => void change("published")}>{assignment.status === "draft" ? "Buka untuk member" : "Buka kembali"}</button>}
      {assignment.status === "published" && <button className="button button-quiet" disabled={busy} onClick={() => void change("closed")}>Tutup pengumpulan</button>}
      {assignment.status === "published" && <button className="text-button" disabled={busy} onClick={() => void change("draft")}>Kembalikan ke draft</button>}
      <Link className="text-button" href={`${assignmentPath(assignment)}/ubah`}>Ubah tugas <Arrow /></Link>
      {assignment.status === "draft" && (confirmDelete
        ? <span className="dash-confirm" role="group" aria-label="Konfirmasi hapus"><span>Hapus tugas ini?</span><button className="text-button text-danger" disabled={busy} onClick={() => void run(async () => { await remove({ id: assignment._id, revision: assignment.revision }); router.push("/dashboard/tugas"); })}>Ya, hapus</button><button className="text-button" onClick={() => setConfirmDelete(false)}>Batal</button></span>
        : <button className="text-button text-danger" disabled={busy} onClick={() => setConfirmDelete(true)}>Hapus draft</button>)}
    </div>
    {error && <p className="app-notice" role="alert">{error}</p>}
  </section>;
}

type SubmissionRow = FunctionReturnType<typeof api.assignments.submissions>["rows"][number];

const count = new Intl.NumberFormat("id-ID");
const submissionSpec = { review: submissionFilters };
const emptyReviewTabs: Record<Exclude<SubmissionFilter, "all">, [string, string]> = {
  waiting: ["Semua kiriman sudah dinilai.", "Kiriman baru, dan kiriman yang diperbarui setelah dinilai, menunggu di sini."],
  reviewed: ["Belum ada kiriman yang dinilai.", "Kiriman pindah ke sini setelah diberi nilai atau umpan balik."],
  revision: ["Tidak ada revisi yang diminta.", "Kiriman yang diminta revisi menunggu di sini sampai member mengirim ulang."],
};

/**
 * A task's submissions for its reviewers, a page at a time (#685): newest first, by review state with counts, and
 * searchable by name, with the search, tab and page in the URL. A review that moves a submission out of the open tab is
 * confirmed above the list, and focus returns to the list's heading, since the submission and its form leave the page.
 */
function SubmissionList({ assignment, now }: { assignment: Doc<"assignments">; now: number }) {
  const list = useListParams(submissionSpec);
  const { search, filters: { review }, page, pageSize } = list.state;
  const { data, reloading } = useKeptResult(useQuery(api.assignments.submissions, { id: assignment._id, search, review, page, pageSize }));
  useServerPage(list, data && !reloading ? data.page : undefined);
  const top = useRef<HTMLUListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const where = `${search}|${review}|${page}|${pageSize}`;
  const [moved, setMoved] = useState<{ id: string; message: string; where: string } | null>(null);
  const left = moved && moved.where === where && data && !reloading && !data.rows.some((row) => row._id === moved.id) ? moved.message : "";
  useEffect(() => {
    if (left && (!document.activeElement || document.activeElement === document.body)) heading.current?.focus();
  }, [left]);
  const maxScore = assignmentMaxScore(assignment);
  return <section className="dash-submissions-section" aria-labelledby="submissions-title"><div className="app-section-heading"><div><p className="eyebrow">KIRIMAN MEMBER</p><h2 id="submissions-title" ref={heading} tabIndex={-1}>Kiriman</h2></div>{data && <div className="dash-submissions-summary"><span className="app-small">{count.format(data.submitted)} kiriman · {count.format(data.late)} terlambat</span>{data.submitted > 0 && <ExportButton assignment={assignment} />}</div>}</div>
    {data === undefined ? <LoadingPanel label="Memuat kiriman…" /> : !data.submitted ? <div className="app-empty"><h3>Belum ada kiriman.</h3><p>{assignment.status === "draft" ? "Buka tugas ini agar member bisa mulai mengumpulkan." : assignment.dueAt === undefined || assignment.dueAt > now ? "Kiriman member akan muncul di sini secara otomatis." : "Tenggat sudah lewat dan belum ada member yang mengirim."}</p></div> : <>
      <div className="dash-toolbar dash-review-toolbar" role="search" aria-label="Cari kiriman">
        <ListSearch id="submission-search" label="Cari nama member" value={list.input} onChange={list.setInput} />
      </div>
      <StateTabs label="Status penilaian" value={review} onChange={(value) => list.filter("review", value)}
        tabs={submissionFilters.map((value) => ({ value, label: submissionFilterLabels[value], count: data.counts[value] }))} />
      <p className="app-small dash-submissions-moved" role="status">{left}</p>
      {!data.total ? (search || review === "all"
        ? <ListEmpty title="Tidak ada kiriman yang cocok." onReset={list.reset}>Tidak ada nama member yang cocok dengan “{search}”{review !== "all" && ` di tab “${submissionFilterLabels[review]}”`}.</ListEmpty>
        : <ListEmpty title={emptyReviewTabs[review][0]}>{emptyReviewTabs[review][1]}</ListEmpty>)
        : <>
          <ul ref={top} className="dash-submissions" aria-busy={reloading}>{data.rows.map((item) => <li key={item._id} className="app-panel">
            <div className="app-record-top"><div><strong>{item.name}</strong><span className="app-small">{[item.email, item.campus].filter(Boolean).join(" · ")}</span></div><span className="app-inline-badges"><SubmissionBadge submittedAt={item.submittedAt} late={item.late} /><ScoreBadge score={item.score} maxScore={maxScore} reviewedAt={item.reviewedAt} stale={item.stale} revisionRequestedAt={item.revisionRequestedAt} /></span></div>
            <p className="app-small">Dikirim {dateLabel(item.submittedAt)}</p>
            {item.answer && <RichTextView className="dash-answer" json={item.answerDoc} text={item.answer} />}
            {item.files.length > 0 && <ul className="dash-file-list" aria-label={`Lampiran dari ${item.name}`}>{item.files.map((file) => <li key={file._id}><FileLink file={file} /></li>)}</ul>}
            <ReviewForm key={`${item._id}:${item.revision}`} item={item} maxScore={maxScore} rubric={assignment.rubric ?? null}
              onDone={review === "all" ? undefined : (message) => setMoved({ id: item._id, message: `${item.name}: ${message} Kiriman ini tidak lagi di tab “${submissionFilterLabels[review]}”.`, where })} />
          </li>)}</ul>
          <Pagination label="Halaman kiriman" noun="kiriman" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
            onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
        </>}
    </>}
  </section>;
}

/** Downloads every submission with its score as CSV, read page by page so a large assignment stays within query limits. */
function ExportButton({ assignment }: { assignment: Doc<"assignments"> }) {
  const convex = useConvex();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function download() {
    setBusy(true); setError("");
    try {
      const rows: ExportRow[] = [];
      let cursor: string | null = null;
      let includesEmail = false;
      for (;;) {
        const page: FunctionReturnType<typeof api.assignments.exportPage> = await convex.query(api.assignments.exportPage, { id: assignment._id, paginationOpts: { numItems: 100, cursor } });
        rows.push(...page.page); includesEmail = page.includesEmail;
        if (page.isDone) break;
        cursor = page.continueCursor;
      }
      const csv = submissionsCsv({ maxScore: assignmentMaxScore(assignment), rubric: assignment.rubric ?? null }, rows, includesEmail);
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url; link.download = exportFileName(assignment.slug, Date.now());
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { setError(readableError(cause)); }
    finally { setBusy(false); }
  }
  return <span className="dash-export">
    <button type="button" className="text-button" disabled={busy} onClick={() => void download()}><Arrow download size={16} />{busy ? "Menyiapkan CSV…" : "Unduh CSV"}</button>
    {error && <small role="alert">{error}</small>}
  </span>;
}

/**
 * Who has not submitted, a page at a time by name (#685), with "Salin daftar" copying everyone as "Nama — email" lines for
 * a reminder. Emails come for staff only. A cohort task counts its participants from the roster, so someone who has not
 * signed in yet shows as "Belum masuk". The page is kept here rather than in the URL, which the submissions above use.
 */
function MissingList({ assignment }: { assignment: Doc<"assignments"> }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const { data, reloading } = useKeptResult(useQuery(api.assignments.missing, { id: assignment._id, page, pageSize }));
  const convex = useConvex();
  const top = useRef<HTMLUListElement>(null);
  const who = assignment.cohortId ? "peserta" : "member";
  const [copied, setCopied] = useState<"idle" | "busy" | "copied" | "failed">("idle");
  // The whole list as text, shown to select by hand when the browser refuses to copy.
  const [manual, setManual] = useState<string | null>(null);
  async function copy() {
    setCopied("busy"); setManual(null);
    const text = convex.query(api.assignments.missingContacts, { id: assignment._id })
      .then((rows) => rows.map((row) => row.email ? `${row.name} — ${row.email}` : row.name).join("\n"));
    try {
      // Safari copies only during the click, so the text goes to the clipboard as a promise while it loads.
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((value) => new Blob([value], { type: "text/plain" })) })]);
      else await navigator.clipboard.writeText(await text);
      setCopied("copied");
      setTimeout(() => setCopied((state) => state === "copied" ? "idle" : state), 2500);
    } catch {
      setCopied("failed");
      setManual(await text.catch(() => null));
    }
  }
  function turn(next: number) {
    setPage(next);
    if ((top.current?.getBoundingClientRect().top ?? 0) < 0) top.current?.scrollIntoView({ block: "start", behavior: document.documentElement.dataset.motion === "on" ? "smooth" : "auto" });
  }
  return <section className="dash-missing" aria-labelledby="missing-title">
    <div className="app-section-heading"><div><p className="eyebrow">BELUM MENGUMPULKAN</p><h2 id="missing-title">Siapa yang belum</h2></div>
      {data && <span className="app-small">{count.format(data.total)} dari {count.format(data.active)} {who} sasaran belum mengirim</span>}</div>
    {!data ? <LoadingPanel label="Memeriksa member…" /> : !data.total ? <p className="app-small">{data.active ? `Semua ${who} sasaran sudah mengirim tugas ini.` : `Belum ada ${who} aktif di sasaran tugas ini.`}</p>
      : <><ul ref={top} className="dash-missing-list" aria-busy={reloading}>{data.rows.map((row) => <li key={row.key}><strong>{row.name}</strong>{row.unclaimed && <span className="dash-enrolment" data-status="unclaimed">Belum masuk</span>}<span className="app-small">{[row.email, row.campus].filter(Boolean).join(" · ")}</span></li>)}</ul>
        {data.total > pageSizes[0] && <Pagination label="Halaman yang belum mengumpulkan" noun={who} page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
          onPage={turn} onPageSize={(size) => { setPageSize(size); setPage(1); }} />}
        <div className="app-inline-actions"><button type="button" className="text-button" disabled={copied === "busy"} onClick={() => void copy()}><PixelIcon name={copied === "copied" ? "check" : "copy"} size={16} />{copied === "copied" ? "Daftar tersalin" : copied === "busy" ? "Menyiapkan daftar…" : data.rows.some((row) => row.email) ? `Salin daftar nama dan email (${count.format(data.total)})` : `Salin daftar nama (${count.format(data.total)})`}</button>
          <span className="sr-only" role="status">{copied === "copied" ? `Daftar ${count.format(data.total)} ${who} yang belum mengumpulkan tersalin.` : ""}</span>
          {copied === "failed" && <small role="alert">{manual === null ? "Daftar tidak bisa dimuat. Coba lagi." : "Tidak bisa menyalin otomatis. Pilih dan salin daftar di bawah."}</small>}</div>
        {manual !== null && <textarea className="dash-missing-copy" readOnly rows={6} value={manual} aria-label={`Daftar ${who} yang belum mengumpulkan`} onFocus={(event) => event.currentTarget.select()} />}
        <p className="app-small">{assignment.cohortId ? "Dihitung dari daftar peserta aktif peran sasaran. Peserta yang belum masuk ke dashboard belum bisa mengirim; ingatkan mereka masuk dengan email yang terdaftar." : "Admin dan pemilik tidak dihitung. Member nonaktif tidak ditampilkan."}</p></>}
  </section>;
}

const savedMessages = { review: "Penilaian tersimpan. Member bisa melihatnya sekarang.", revision: "Revisi diminta. Member melihat catatanmu dan bisa mengirim ulang.", cancelled: "Permintaan revisi dibatalkan." };

/**
 * Score and feedback for one submission. Keyed by revision upstream, so a resubmission resets the form to the new version.
 * `onDone` hears each saved action, for a list where the submission may then leave the open tab.
 */
function ReviewForm({ item, maxScore, rubric, onDone }: { item: SubmissionRow; maxScore: number; rubric: RubricCriterion[] | null; onDone?: (message: string) => void }) {
  const review = useMutation(api.assignments.review);
  const requestRevision = useMutation(api.assignments.requestRevision);
  const cancelRevision = useMutation(api.assignments.cancelRevision);
  const criteria = rubric?.length ? rubric : null;
  const [score, setScore] = useState(item.score === null ? "" : String(item.score));
  // Previous points only prefill when they were given against the rubric as it is now.
  const [entered, setEntered] = useState<string[]>(() => criteria && item.breakdown && matchesRubric(item.breakdown, criteria) ? item.breakdown.map((entry) => String(entry.points)) : []);
  // One value per current criterion, so an edit to the rubric while this form is open keeps the inputs aligned.
  const points = criteria ? criteria.map((_, index) => entered[index] ?? "") : [];
  // The feedback editor (#288) opens with the stored document, or older plain feedback as paragraphs. Until the reviewer
  // edits it, the form sends back what is stored, so rescoring keeps older feedback as plain text.
  const [seed] = useState(() => editorDoc(item.feedbackDoc, item.feedback ?? ""));
  const [edited, setEdited] = useState<RichDoc | null>(null);
  const feedback = edited ? { feedback: richText(edited), feedbackDoc: JSON.stringify(edited) } : { feedback: item.feedback ?? "", feedbackDoc: item.feedbackDoc ?? undefined };
  const focusFeedback = useRef<(() => void) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<false | "review" | "revision" | "cancelled">(false);
  const id = `review-${item._id}`;
  const filled = points.filter((value) => value.trim() !== "");
  const total = criteria && filled.length === criteria.length && points.every((value) => /^\d+$/.test(value.trim())) ? points.reduce((sum, value) => sum + Number(value), 0) : null;
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let args: { score?: number; points?: number[] } = {};
    if (criteria) {
      if (filled.length && filled.length !== criteria.length) { setError("Isi poin untuk semua kriteria, atau kosongkan semuanya untuk umpan balik saja."); return; }
      if (filled.some((value) => !/^\d+$/.test(value.trim()))) { setError("Poin harus bilangan bulat."); return; }
      if (filled.length) args = { points: points.map((value) => Number(value.trim())) };
    } else {
      const trimmed = score.trim();
      if (trimmed && !/^\d+$/.test(trimmed)) { setError(`Nilai harus bilangan bulat 0 sampai ${maxScore}.`); return; }
      if (trimmed) args = { score: Number(trimmed) };
    }
    setBusy(true); setError(""); setSaved(false);
    try { await review({ submissionId: item._id, submissionRevision: item.revision, ...args, ...feedback }); setSaved("review"); onDone?.(savedMessages.review); }
    catch (cause) { setError(readableError(cause)); }
    finally { setBusy(false); }
  }
  async function run(action: () => Promise<unknown>, done: "revision" | "cancelled") {
    setBusy(true); setError(""); setSaved(false);
    try { await action(); setSaved(done); onDone?.(savedMessages[done]); }
    catch (cause) { setError(readableError(cause)); }
    finally { setBusy(false); }
  }
  function askRevision() {
    if (!feedback.feedback.trim()) { setError("Tulis apa yang perlu direvisi di kolom umpan balik."); focusFeedback.current?.(); return; }
    void run(() => requestRevision({ submissionId: item._id, submissionRevision: item.revision, note: feedback.feedback, noteDoc: feedback.feedbackDoc }), "revision");
  }
  return <form className="dash-review-form" onSubmit={save} aria-label={`Penilaian untuk ${item.name}`}>
    <fieldset disabled={busy}><legend className="sr-only">Penilaian</legend>
      {item.stale && <p className="app-notice">Member memperbarui kiriman setelah dinilai. Periksa versi terbaru, lalu simpan penilaian lagi.</p>}
      {item.revisionRequestedAt !== null && <p className="app-notice">Revisi diminta {dateLabel(item.revisionRequestedAt)}. Formulir member dibuka kembali sampai ia mengirim ulang, juga setelah pengumpulan ditutup. <button type="button" className="text-button" onClick={() => void run(() => cancelRevision({ submissionId: item._id }), "cancelled")}>Batalkan permintaan revisi</button></p>}
      {criteria && <div className="dash-rubric-points" role="group" aria-label="Poin per kriteria">
        {criteria.map((criterion, index) => <div className="app-field" key={index}><label htmlFor={`${id}-point-${index}`}>{criterion.name} <span className="app-small">(0–{criterion.max})</span></label><input id={`${id}-point-${index}`} type="number" inputMode="numeric" min={0} max={criterion.max} step={1} value={points[index]} onChange={(event) => setEntered(points.map((value, i) => i === index ? event.target.value : value))} placeholder="—" /></div>)}
        <p className="app-small dash-rubric-total">Total {total === null ? "—" : total} dari {maxScore}</p>
      </div>}
      <div className="dash-review-fields" data-rubric={Boolean(criteria)}>
        {!criteria && <div className="app-field"><label htmlFor={`${id}-score`}>Nilai (0–{maxScore})</label><input id={`${id}-score`} type="number" inputMode="numeric" min={0} max={maxScore} step={1} value={score} onChange={(event) => setScore(event.target.value)} placeholder="—" /></div>}
        <div className="app-field"><span className="dash-label" id={`${id}-feedback-label`}>Umpan balik untuk member</span>
          <RichTextEditor id={`${id}-feedback`} labelledBy={`${id}-feedback-label`} initialDoc={seed} onChange={setEdited} disabled={busy}
            maxLength={assignmentLimits.feedback} placeholder="Apa yang sudah baik, apa yang perlu diperbaiki." focusRef={focusFeedback} toolbarLabel="Format umpan balik" /></div>
      </div>
      <div className="app-inline-actions"><button className="button button-blue" type="submit">{busy ? "Menyimpan…" : item.reviewedAt === null ? "Simpan penilaian" : "Perbarui penilaian"}</button>
        {item.revisionRequestedAt === null && <button type="button" className="text-button" onClick={askRevision}>Minta revisi</button>}
        {item.reviewedAt !== null && !saved && <span className="app-small">Dinilai {dateLabel(item.reviewedAt)}{item.reviewerName ? ` oleh ${item.reviewerName}` : ""}{item.score !== null ? ` · ${scoreLabel(item.score, maxScore)}` : ""}</span>}
        {saved && <span className="app-small" role="status">{savedMessages[saved]}</span>}</div>
      {error && <p className="field-error" role="alert">{error}</p>}
    </fieldset>
  </form>;
}
