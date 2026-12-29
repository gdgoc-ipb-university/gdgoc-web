"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { useMutation, useQuery } from "@/lib/backend/hooks";
import { api } from "@/lib/backend/api";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import { assignmentAudience, assignmentLimits, assignmentListFilterLabels, assignmentListFilters, assignmentMaxScore, assignmentPath, audienceGroups, audienceLabels, defaultAudience, defaultMaxScore, maxSlugLength, memberTaskTabLabels, memberTaskTabs, normalizeAssignment, rubricTotal, slugify, toJakartaInput, validateAssignment, type AssignmentListFilter, type AssignmentErrors, type AssignmentValues, type AudienceGroup, type RubricInput } from "@/lib/assignment";
import { readableError } from "@/lib/draft-session";
import { editorDoc, richText, type RichDoc } from "@/lib/rich-text";
import { defaultFlagInput, flagLimits, normalizeFlag, validateFlag, type FlagErrors, type FlagInput } from "@/lib/flag-task";
import type { CohortRole } from "@/lib/cohort";
import { LoadingPanel } from "../appreciation/shared";
import { Arrow, PixelSpark } from "../icons";
import { AssignmentStatusBadge, AudienceBadge, CopyLinkButton, DueLabel, ScoreBadge, SubmissionBadge, useNow } from "./shared";
import { can, useDashboardViewer } from "./viewer";
import { Pagination, useKeptResult } from "./data-table";
import { ListEmpty, ListSearch, StateTabs, useListParams, useServerPage } from "./list-tools";
import { NoAccess } from "./no-access";
import type { Detail } from "./assignment-detail";
import { FlagBadge, FlagFields, KindSwitch, SolveBadge, flagFields } from "./flag-task";
import { PixelIcon } from "../pixel-icons";
import { Select } from "../select";
import { RichTextEditor } from "./rich-text-editor";
import { Breadcrumbs } from "./breadcrumbs";

export function AssignmentsPage() {
  const viewer = useDashboardViewer();
  // A role that only reviews sees every task to review, without creating or changing them (#700).
  return can(viewer, "assignments.manage") || can(viewer, "assignments.review") ? <StaffAssignments manage={can(viewer, "assignments.manage")} /> : <MemberAssignments />;
}

/** Assignments a member was asked to review, above their own tasks. */
function ReviewingAssignments() {
  const reviewing = useQuery(api.assignments.reviewing, {});
  if (!reviewing?.length) return null;
  return <section aria-labelledby="reviewing-title"><div className="app-section-heading"><div><p className="eyebrow">PENILAI</p><h2 id="reviewing-title">Tugas yang kamu nilai</h2></div></div>
    <div className="dash-card-grid">{reviewing.map((item) => <article className="app-record" key={item._id}>
      <div className="app-record-top"><AssignmentStatusBadge status={item.status} />{item.cohort && <AudienceBadge audience={[]} cohort={item.cohort} cohortRoles={item.cohortRoles} />}<span className="app-small">{item.submissionCount} kiriman{item.waiting ? ` · ${item.waiting} menunggu dinilai` : ""}</span></div>
      <h3><Link href={assignmentPath(item)}>{item.title}</Link></h3>
      <div className="app-record-bottom"><Link className="text-button" href={assignmentPath(item)}>Nilai kiriman <Arrow /></Link></div>
    </article>)}</div>
  </section>;
}

/** A participant's team in each cohort: its name and their active teammates' names and roles (#107). Nothing outside a team. */
function MyTeams() {
  const teams = useQuery(api.cohorts.myTeams, {});
  if (!teams?.length) return null;
  return <section aria-labelledby="my-team-title"><div className="app-section-heading"><div><p className="eyebrow">TIM</p><h2 id="my-team-title">Tim kamu</h2></div></div>
    {teams.map((team) => <div className="app-panel dash-my-team" key={team._id}>
      <div className="dash-team-head"><h3>{team.name}</h3><span className="app-small">{team.cohort}</span></div>
      {team.teammates.length ? <ul className="dash-mentee-list">{team.teammates.map((mate, index) => <li key={index}>{mate.name} <span className="app-small">· {mate.role}</span></li>)}</ul>
        : <p className="app-small">Belum ada rekan setim lain.</p>}
    </div>)}
  </section>;
}

/** A mentor's roles with their active participants, by name only (#32, decision 5). Nothing for anyone else. */
function MentoredParticipants() {
  const mentoring = useQuery(api.cohorts.mentoring, {});
  if (!mentoring?.length) return null;
  return <section aria-labelledby="mentoring-title"><div className="app-section-heading"><div><p className="eyebrow">MENTOR</p><h2 id="mentoring-title">Peserta yang kamu dampingi</h2></div></div>
    {mentoring.flatMap((cohort) => cohort.roles.map((role) => <details className="app-panel dash-mentees" key={`${cohort._id}-${role.key}`} open={mentoring.length === 1 && cohort.roles.length === 1}>
      <summary><strong>{role.name}</strong><span>{cohort.name}</span><span className="app-small">{role.participants.length} peserta aktif</span></summary>
      {role.participants.length ? <ul className="dash-mentee-list">{role.participants.map((name, index) => <li key={index}>{name}</li>)}</ul> : <p className="app-small">Belum ada peserta aktif di peran ini.</p>}
    </details>))}
  </section>;
}

const memberSpec = { status: memberTaskTabs };
const memberEmpty = {
  published: ["Belum ada tugas yang dibuka.", "Tugas baru akan muncul di sini."],
  closed: ["Belum ada tugas yang ditutup.", "Tugas pindah ke sini setelah pengumpulannya ditutup."],
} as const;

/**
 * A member's tasks, a page at a time (#787): Sedang dibuka, soonest deadline first, and Sudah ditutup, latest first,
 * each with its count. The tab and page are in the URL.
 */
function MemberAssignments() {
  const list = useListParams(memberSpec);
  const { filters: { status }, page, pageSize } = list.state;
  const { data, reloading } = useKeptResult(useQuery(api.assignments.mine, { status, page, pageSize }));
  useServerPage(list, data && !reloading ? data.page : undefined);
  const now = useNow();
  const top = useRef<HTMLDivElement>(null);
  return <>
    <div className="dash-intro"><h1>Tugas.</h1><p>Buka tugas untuk membaca instruksi, menulis jawaban, dan melampirkan file hasil kerjamu.</p></div>
    <MyTeams />
    <ReviewingAssignments />
    <MentoredParticipants />
    {!data ? <LoadingPanel label="Memuat tugas…" /> : <section aria-labelledby="my-tasks-title"><div className="app-section-heading"><h2 id="my-tasks-title">Tugas kamu</h2></div>
      <StateTabs label="Tugas yang ditampilkan" value={status} onChange={(value) => list.filter("status", value)}
        tabs={memberTaskTabs.map((value) => ({ value, label: memberTaskTabLabels[value], count: data.counts[value] }))} />
      {!data.total ? <div className="app-empty"><PixelSpark /><h3>{memberEmpty[status][0]}</h3><p>{memberEmpty[status][1]}</p></div> : <>
        <div ref={top} className="dash-card-grid" aria-busy={reloading}>{data.rows.map((item) => <article className="app-record" key={item._id}>
          <div className="app-record-top">{item.kind === "flag" ? <><SolveBadge points={item.points} /><FlagBadge /></> : <SubmissionBadge submittedAt={item.submittedAt} late={item.late} />}<ScoreBadge score={item.score} maxScore={item.maxScore} reviewedAt={item.reviewedAt} stale={item.stale} revisionRequestedAt={item.revisionRequestedAt} />{item.status === "closed" && <AssignmentStatusBadge status="closed" />}</div>
          <h3><Link href={assignmentPath(item)}>{item.title}</Link></h3><p className="dash-summary">{item.summary}</p>
          <div className="app-record-bottom"><DueLabel dueAt={item.dueAt} now={now} open={item.status === "published"} /><Link className="text-button" href={assignmentPath(item)}>{item.kind === "flag" ? (item.submittedAt || item.status !== "published" ? "Lihat" : "Kirim flag") : item.revisionRequestedAt !== null ? "Revisi kiriman" : item.status === "published" ? (item.submittedAt ? "Lihat & perbarui" : "Kerjakan") : "Lihat kiriman"}<Arrow /></Link></div>
        </article>)}</div>
        <Pagination label="Halaman tugas" noun="tugas" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
          onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
      </>}
    </section>}
  </>;
}

const listSpec = { status: assignmentListFilters };
const emptyTabs: Record<Exclude<AssignmentListFilter, "all">, [string, string]> = {
  draft: ["Tidak ada draft.", "Tugas yang disimpan sebagai draft muncul di sini sampai dibuka."],
  published: ["Tidak ada tugas yang dibuka.", "Tugas pindah ke sini saat dibuka untuk member."],
  closed: ["Belum ada tugas yang ditutup.", "Tugas pindah ke sini setelah pengumpulannya ditutup."],
};

/**
 * Kelola tugas: a page of tasks at a time (#685), most recently changed first, by status with counts and searchable by
 * title or slug. The search, tab and page are in the URL.
 */
function StaffAssignments({ manage }: { manage: boolean }) {
  const list = useListParams(listSpec);
  const { search, filters: { status }, page, pageSize } = list.state;
  const { data, reloading } = useKeptResult(useQuery(api.assignments.staffList, { search, status, page, pageSize }));
  useServerPage(list, data && !reloading ? data.page : undefined);
  const now = useNow();
  const top = useRef<HTMLDivElement>(null);
  const none = data && !data.counts.all && !search;
  return <>
    <div className="dash-intro dash-intro-action"><div><h1>Kelola tugas.</h1><p>Draft hanya terlihat oleh admin. Tugas yang dibuka bisa dikerjakan member aktif dari kelompok sasarannya.</p></div>{manage && <Link className="button button-blue" href="/dashboard/tugas/baru">Buat tugas <PixelIcon name="plus" size={18} /></Link>}</div>
    {data === undefined ? <LoadingPanel label="Memuat tugas…" /> : none ? <div className="app-empty"><PixelSpark /><h2>Belum ada tugas.</h2><p>Mulai dari judul, instruksi, dan tenggat. Kamu bisa menyimpannya sebagai draft sebelum dibuka.</p>{manage && <Link className="text-button" href="/dashboard/tugas/baru">Buat tugas pertama <Arrow /></Link>}</div> : <>
      <div className="dash-toolbar dash-review-toolbar" role="search" aria-label="Cari tugas">
        <ListSearch id="task-search" label="Cari judul atau slug tugas" value={list.input} onChange={list.setInput} />
      </div>
      <StateTabs label="Status tugas" value={status} onChange={(value) => list.filter("status", value)}
        tabs={assignmentListFilters.map((value) => ({ value, label: assignmentListFilterLabels[value], count: data.counts[value] }))} />
      {!data.total ? (search || status === "all"
        ? <ListEmpty title="Tidak ada tugas yang cocok." onReset={list.reset}>Tidak ada judul atau slug tugas yang cocok dengan “{search}”{status !== "all" && ` di tab “${assignmentListFilterLabels[status]}”`}.</ListEmpty>
        : <ListEmpty title={emptyTabs[status][0]}>{emptyTabs[status][1]}</ListEmpty>)
        : <>
          <div ref={top} className="dash-card-grid" aria-busy={reloading}>{data.rows.map((item) => <article className="app-record" key={item._id}>
            <div className="app-record-top"><AssignmentStatusBadge status={item.status} /><AudienceBadge audience={assignmentAudience(item)} cohort={item.cohort} cohortRoles={item.cohortRoles} />{item.kind === "flag" && <FlagBadge />}<span className="app-small">{item.kind === "flag" ? `${item.solveCount} solve` : <>{item.submissionCount} kiriman{item.lateCount ? ` · ${item.lateCount} terlambat` : ""}{item.submissionCount ? ` · ${item.reviewedCount} dinilai` : ""}</>}</span></div>
            <h3><Link href={assignmentPath(item)}>{item.title}</Link></h3><p className="dash-summary">{item.summary}</p>
            <div className="app-record-bottom"><DueLabel dueAt={item.dueAt} now={now} open={item.status === "published"} /><span className="dash-card-actions"><CopyLinkButton path={assignmentPath(item)} /><Link className="text-button" href={assignmentPath(item)}>{manage ? "Kelola" : "Nilai"}<Arrow /></Link></span></div>
          </article>)}</div>
          <Pagination label="Halaman tugas" noun="tugas" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
            onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
        </>}
    </>}
  </>;
}

type SaveAssignment = (values: AssignmentValues, publish: boolean) => Promise<void>;

/** The form's values as the mutations take them: the cohort is an ID once chosen. */
function assignmentInput(values: AssignmentValues) {
  return { ...values, cohortId: values.cohortId as Id<"cohorts"> | null | undefined };
}

export function AssignmentForm({ initial, onSave, onCancel, creating, assignmentId, solves, tutorial = true }: { initial: AssignmentValues; onSave: SaveAssignment; onCancel: () => void; creating: boolean; assignmentId?: Id<"assignments">; solves?: number; tutorial?: boolean }) {
  const [values, setValues] = useState(initial);
  // The slug follows the title until someone edits it by hand.
  const [slugEdited, setSlugEdited] = useState(!creating);
  const requestedSlug = slugify(values.slug) || slugify(values.title) || "tugas";
  const previewSlug = useQuery(api.assignments.slugPreview, { slug: requestedSlug, id: assignmentId });
  const [errors, setErrors] = useState<AssignmentErrors>({});
  // A flag task (#240) is chosen on a new task and kept on edit; the typed flag survives switching back and forth.
  const [isFlag, setIsFlag] = useState(Boolean(initial.flag));
  const [flag, setFlag] = useState<FlagInput>(initial.flag ?? defaultFlagInput);
  const [flagErrors, setFlagErrors] = useState<FlagErrors>({});
  const focusTutorial = useRef<(() => void) | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const titleField = useRef<HTMLInputElement>(null);
  // The instructions editor (#288) opens with the stored document, or an older task's plain text as paragraphs.
  const [descriptionSeed] = useState(() => editorDoc(initial.descriptionDoc, initial.description));
  const focusDescription = useRef<(() => void) | null>(null);
  const dueField = useRef<HTMLInputElement>(null);
  const maxScoreField = useRef<HTMLInputElement>(null);
  const audienceField = useRef<HTMLInputElement>(null);
  const rolesField = useRef<HTMLInputElement>(null);
  const cohorts = useQuery(api.cohorts.list, {});
  function update(field: Exclude<keyof AssignmentValues, "rubric" | "audience" | "cohortId" | "cohortRoles" | "noDue">, value: string) {
    setValues((current) => ({ ...current, [field]: value, ...(field === "title" && !slugEdited ? { slug: slugify(value) } : {}) }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }
  function updateDescription(doc: RichDoc) {
    setValues((current) => ({ ...current, description: richText(doc), descriptionDoc: JSON.stringify(doc) }));
    setErrors((current) => ({ ...current, description: undefined }));
  }
  // "Tanpa tenggat" (#276) keeps the typed date, so unticking brings it back.
  function setNoDue(noDue: boolean) {
    setValues((current) => ({ ...current, noDue }));
    setErrors((current) => ({ ...current, dueAt: undefined }));
  }
  const dueHint = values.noDue
    ? isFlag ? "Flag diterima sampai tugas ini ditutup." : "Kiriman diterima sampai pengumpulan ditutup, dan tidak ada yang ditandai terlambat."
    : isFlag ? "Flag tidak diterima lagi setelah tenggat." : "Kiriman setelah tenggat tetap diterima dan ditandai terlambat, sampai pengumpulan ditutup.";
  const rubric = values.rubric ?? [];
  const rubricSum = rubric.length ? rubricTotal(rubric) : null;
  function setRubric(next: RubricInput[]) {
    setValues((current) => ({ ...current, rubric: next }));
    setErrors((current) => ({ ...current, rubric: undefined, maxScore: undefined }));
  }
  const audience = values.audience ?? defaultAudience;
  function toggleAudience(group: AudienceGroup, on: boolean) {
    setValues((current) => {
      const now = current.audience ?? defaultAudience;
      return { ...current, audience: audienceGroups.filter((item) => item === group ? on : now.includes(item)) };
    });
    setErrors((current) => ({ ...current, audience: undefined }));
  }
  // A program task picks a cohort, then its roles: one, several, or all (every role starts ticked).
  const cohort = cohorts?.find((item) => item._id === values.cohortId);
  function target(cohortId: string | null) {
    const roles = cohorts?.find((item) => item._id === cohortId)?.roles ?? [];
    setValues((current) => ({ ...current, cohortId, cohortRoles: roles.map((role) => role.key) }));
    setErrors((current) => ({ ...current, audience: undefined, cohortRoles: undefined }));
  }
  function toggleRole(roles: CohortRole[], key: string, on: boolean) {
    setValues((current) => ({ ...current, cohortRoles: roles.map((role) => role.key).filter((item) => item === key ? on : (current.cohortRoles ?? []).includes(item)) }));
    setErrors((current) => ({ ...current, cohortRoles: undefined }));
  }
  function updateFlag(field: keyof FlagInput, value: string) {
    setFlag((current) => ({ ...current, [field]: value }));
    setFlagErrors((current) => ({ ...current, [field]: undefined }));
  }
  function updateTutorial(tutorial: string, tutorialDoc: string) {
    setFlag((current) => ({ ...current, tutorial, tutorialDoc }));
    setFlagErrors((current) => ({ ...current, tutorial: undefined }));
  }
  async function save(publish: boolean) {
    const found = validateAssignment(values);
    const foundFlag = isFlag ? validateFlag(flag) : {};
    setErrors(found); setFlagErrors(foundFlag); setError("");
    const first = (["title", "description", "audience", "cohortRoles", "dueAt", "maxScore"] as const).find((field) => found[field]);
    if (first === "description") { focusDescription.current?.(); return; }
    if (first) { ({ title: titleField, dueAt: dueField, maxScore: maxScoreField, audience: audienceField, cohortRoles: rolesField })[first].current?.focus(); return; }
    const firstFlag = flagFields.find((field) => foundFlag[field]);
    if (firstFlag) { document.getElementById(firstFlag)?.focus(); return; }
    if (foundFlag.tutorial) { focusTutorial.current?.(); return; }
    setBusy(true);
    try { await onSave({ ...normalizeAssignment(values), flag: isFlag ? normalizeFlag(flag) : undefined }, publish); }
    catch (cause) { setError(readableError(cause)); setBusy(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    void save(submitter?.value === "publish");
  }
  const described = (field: keyof AssignmentValues, hint?: string) => [hint, errors[field] && `${field}-error`].filter(Boolean).join(" ") || undefined;
  return <form className="app-form dash-form" onSubmit={submit} noValidate><fieldset disabled={busy}><legend className="sr-only">Detail tugas</legend>
    <div className="app-form-section">
      {creating && <KindSwitch flag={isFlag} onChange={setIsFlag} />}
      <div className="app-field"><label htmlFor="title">Judul tugas <span className="field-required" aria-hidden="true">*</span></label><input id="title" ref={titleField} required maxLength={assignmentLimits.title} value={values.title} onChange={(event) => update("title", event.target.value)} aria-invalid={Boolean(errors.title)} aria-describedby={described("title")} placeholder="Contoh: Landing page dengan Tailwind" />{errors.title && <p className="field-error" id="title-error">{errors.title}</p>}</div>
      <div className="app-field dash-slug-field"><label htmlFor="slug">Slug link</label>
        <div className="dash-slug-input"><span aria-hidden="true">/dashboard/tugas/</span><input id="slug" value={values.slug} maxLength={maxSlugLength + 20} autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(event) => { setSlugEdited(true); update("slug", event.target.value); }} onBlur={() => setValues((current) => ({ ...current, slug: slugify(current.slug) }))} aria-describedby="slug-hint" placeholder={slugify(values.title) || "judul-tugas"} /></div>
        <p className="field-hint" id="slug-hint" aria-live="polite">{previewSlug && previewSlug !== requestedSlug ? <>Slug ini sudah dipakai tugas lain, jadi akan disimpan sebagai <b>{previewSlug}</b>. </> : null}Terisi otomatis dari judul, huruf kecil dan tanda hubung. Link lama tetap diarahkan jika slug diubah.{slugEdited && <> <button type="button" className="text-button dash-inline-button" onClick={() => { setSlugEdited(false); setValues((current) => ({ ...current, slug: slugify(current.title) })); }}>Samakan dengan judul</button></>}</p>
      </div>
      <div className="app-field"><span className="dash-label" id="description-label">Instruksi <span className="field-required" aria-hidden="true">*</span></span>
        <p className="field-hint dash-hint-above" id="description-hint">Gunakan toolbar untuk judul, daftar, kode, atau tautan. Tautan bisa diklik member.</p>
        <RichTextEditor id="description" labelledBy="description-label" describedBy={described("description", "description-hint")} initialDoc={descriptionSeed} onChange={updateDescription}
          disabled={busy} required invalid={Boolean(errors.description)} maxLength={assignmentLimits.description} placeholder="Tujuan, langkah pengerjaan, dan apa yang perlu dikumpulkan." focusRef={focusDescription} toolbarLabel="Format instruksi" />
        {errors.description && <p className="field-error" id="description-error">{errors.description}</p>}</div>
      <fieldset className="dash-audience-editor" aria-describedby={described(values.cohortId ? "cohortRoles" : "audience", "audience-hint")}>
        <legend>Untuk siapa <span className="field-required" aria-hidden="true">*</span></legend>
        {cohorts && cohorts.length > 0 && <div className="dash-target-options" role="radiogroup" aria-label="Jenis sasaran">
          <label className="dash-audience-option"><input type="radio" name="target" checked={!values.cohortId} onChange={() => target(null)} />Tag komunitas</label>
          <label className="dash-audience-option"><input type="radio" name="target" checked={Boolean(values.cohortId)} onChange={() => target(values.cohortId || cohorts[0]._id)} />Peserta program</label>
        </div>}
        {!values.cohortId ? <>
          <p className="field-hint" id="audience-hint">Hanya member dengan tag komunitas yang dicentang yang bisa melihat dan mengumpulkan tugas ini. Centang ketiganya untuk semua member. Admin dan pemilik selalu bisa melihat semua tugas.</p>
          <div className="dash-audience-options">{audienceGroups.map((group, index) => <label className="dash-audience-option" key={group}><input ref={index === 0 ? audienceField : undefined} type="checkbox" checked={audience.includes(group)} onChange={(event) => toggleAudience(group, event.target.checked)} aria-invalid={Boolean(errors.audience)} />{audienceLabels[group]}</label>)}</div>
          {errors.audience && <p className="field-error" id="audience-error">{errors.audience}</p>}
        </> : <>
          <p className="field-hint" id="audience-hint">Hanya peserta aktif dengan peran yang dicentang, mentor peran itu, dan admin yang bisa melihat tugas ini. Centang semua peran untuk seluruh peserta. Tag komunitas tidak dipakai.</p>
          {cohorts && cohorts.length > 1 && <Select id="cohort" label="Program" value={values.cohortId} onChange={(id) => target(id)} options={cohorts.map((item) => ({ value: item._id as string, label: item.name }))} />}
          {cohort ? <div className="dash-audience-options" role="group" aria-label={`Peran di ${cohort.name}`}>{cohort.roles.map((role, index) => <label className="dash-audience-option" key={role.key}><input ref={index === 0 ? rolesField : undefined} type="checkbox" checked={(values.cohortRoles ?? []).includes(role.key)} onChange={(event) => toggleRole(cohort.roles, role.key, event.target.checked)} aria-invalid={Boolean(errors.cohortRoles)} />{role.name}</label>)}</div>
            : <p className="app-small" role="status">Memuat program…</p>}
          {errors.cohortRoles && <p className="field-error" id="cohortRoles-error">{errors.cohortRoles}</p>}
        </>}
      </fieldset>
      <div className="app-field-grid">
      <div className="app-field dash-due-field"><label htmlFor="dueAt">Tenggat (WIB){!values.noDue && <> <span className="field-required" aria-hidden="true">*</span></>}</label><input id="dueAt" ref={dueField} type="datetime-local" required={!values.noDue} disabled={values.noDue} value={values.dueAt} onChange={(event) => update("dueAt", event.target.value)} aria-invalid={Boolean(errors.dueAt)} aria-describedby={described("dueAt", "due-hint")} />
        <label className="dash-audience-option"><input type="checkbox" checked={Boolean(values.noDue)} onChange={(event) => setNoDue(event.target.checked)} aria-describedby="due-hint" />Tanpa tenggat</label>
        <p className="field-hint" id="due-hint" aria-live="polite">{dueHint}</p>{errors.dueAt && <p className="field-error" id="dueAt-error">{errors.dueAt}</p>}</div>
      {!isFlag && <div className="app-field dash-score-field"><label htmlFor="maxScore">Nilai maksimal</label><input id="maxScore" ref={maxScoreField} type="number" inputMode="numeric" min={1} max={assignmentLimits.maxScore} step={1} value={rubric.length ? (rubricSum === null ? "" : String(rubricSum)) : values.maxScore} readOnly={rubric.length > 0} onChange={(event) => update("maxScore", event.target.value)} aria-invalid={Boolean(errors.maxScore)} aria-describedby={described("maxScore", "max-score-hint")} /><p className="field-hint" id="max-score-hint">{rubric.length ? "Mengikuti jumlah poin rubrik di bawah." : `Nilai kiriman diberikan dari 0 sampai angka ini. Biarkan ${defaultMaxScore} jika tidak yakin.`}</p>{errors.maxScore && <p className="field-error" id="maxScore-error">{errors.maxScore}</p>}</div>}
      </div>
      {isFlag ? <FlagFields value={flag} errors={flagErrors} editing={!creating} solves={solves} onChange={updateFlag}>
        {tutorial && <TutorialField value={flag} error={flagErrors.tutorial} disabled={busy} onChange={updateTutorial} focusRef={focusTutorial} />}
      </FlagFields> : <fieldset className="dash-rubric-editor" aria-describedby={described("rubric", "rubric-hint")}>
        <legend>Rubrik <span className="app-small">(opsional)</span></legend>
        <p className="field-hint" id="rubric-hint">Pecah penilaian menjadi kriteria dengan poin maksimal masing-masing. Peninjau mengisi poin per kriteria dan totalnya menjadi nilai. Member melihat kriterianya di halaman tugas.</p>
        {rubric.length > 0 && <ol className="dash-rubric-rows">{rubric.map((criterion, index) => <li key={index} className="dash-rubric-row">
          <div className="app-field"><label htmlFor={`rubric-${index}-name`}>Kriteria {index + 1}</label><input id={`rubric-${index}-name`} maxLength={assignmentLimits.rubricName} value={criterion.name} onChange={(event) => setRubric(rubric.map((item, i) => i === index ? { ...item, name: event.target.value } : item))} placeholder={index === 0 ? "Contoh: Kejelasan masalah" : ""} /></div>
          <div className="app-field"><label htmlFor={`rubric-${index}-max`}>Poin maks</label><input id={`rubric-${index}-max`} type="number" inputMode="numeric" min={1} max={assignmentLimits.maxScore} step={1} value={criterion.max} onChange={(event) => setRubric(rubric.map((item, i) => i === index ? { ...item, max: event.target.value } : item))} /></div>
          <button type="button" className="text-button text-danger dash-rubric-remove" onClick={() => setRubric(rubric.filter((_, i) => i !== index))} aria-label={`Hapus kriteria ${index + 1}`}><PixelIcon name="close" size={16} />Hapus</button>
        </li>)}</ol>}
        <div className="app-inline-actions"><button type="button" className="text-button" disabled={rubric.length >= assignmentLimits.rubricCriteria} onClick={() => setRubric([...rubric, { name: "", max: "" }])}><PixelIcon name="plus" size={18} />Tambah kriteria</button>{rubric.length > 0 && <span className="app-small">{rubric.length} kriteria{rubricSum !== null ? ` · total ${rubricSum} poin` : ""}</span>}</div>
        {errors.rubric && <p className="field-error" id="rubric-error">{errors.rubric}</p>}
      </fieldset>}
    </div>
    {error && <p className="app-notice" role="alert">{error}</p>}
    <div className="dash-form-actions"><button type="button" className="text-button" onClick={onCancel}>Batal</button>
      {creating ? <><button className="button button-quiet" type="submit" value="draft">{busy ? "Menyimpan…" : "Simpan sebagai draft"}</button><button className="button button-blue" type="submit" value="publish">{busy ? "Menyimpan…" : "Buka untuk sasaran"}</button></>
        : <button className="button button-blue" type="submit" value="save">{busy ? "Menyimpan…" : "Simpan perubahan"}</button>}
    </div>
  </fieldset></form>;
}

/** A flag task's optional tutorial (#970), in the instructions' editor. */
function TutorialField({ value, error, disabled, onChange, focusRef }: { value: FlagInput; error?: string; disabled: boolean; onChange: (tutorial: string, tutorialDoc: string) => void; focusRef: RefObject<(() => void) | null> }) {
  const [seed] = useState(() => editorDoc(value.tutorialDoc, value.tutorial ?? ""));
  return <div className="app-field dash-tutorial-field"><span className="dash-label" id="tutorial-label">Tutorial <span className="app-small">(opsional)</span></span>
    <p className="field-hint dash-hint-above" id="tutorial-hint">Langkah pengerjaan untuk member yang belum pernah mengerjakan tugas seperti ini. Member yang membukanya sebelum memecahkan tugas kehilangan 20% dari poin maksimal dan kesempatan first blood. Sebelum dibuka, mereka hanya tahu tutorialnya ada dan berapa biayanya. Kosongkan jika tidak perlu.</p>
    <RichTextEditor id="tutorial" labelledBy="tutorial-label" describedBy={error ? "tutorial-hint tutorial-error" : "tutorial-hint"} initialDoc={seed} onChange={(doc) => onChange(richText(doc), JSON.stringify(doc))}
      disabled={disabled} invalid={Boolean(error)} maxLength={flagLimits.tutorial} placeholder="Jelaskan dulu bahwa flag adalah kode rahasia, lalu tulis satu langkah per baris." focusRef={focusRef} toolbarLabel="Format tutorial" />
    {error && <p className="field-error" id="tutorial-error">{error}</p>}</div>;
}

export function NewAssignmentPage() {
  const viewer = useDashboardViewer();
  const router = useRouter();
  const create = useMutation(api.assignments.create);
  const [initial] = useState<AssignmentValues>(() => ({ title: "", slug: "", description: "", dueAt: toJakartaInput(defaultDue()), noDue: false, maxScore: String(defaultMaxScore), rubric: [], audience: defaultAudience, cohortId: null, cohortRoles: [] }));
  if (!can(viewer, "assignments.manage")) return <NoAccess permission="assignments.manage" />;
  return <>
    <Breadcrumbs trail={[{ label: "Kelola tugas", href: "/dashboard/tugas" }, { label: "Buat tugas" }]} />
    <div className="dash-intro"><h1>Buat tugas.</h1><p>Tulis instruksi yang bisa dikerjakan tanpa perlu bertanya lagi, lalu tentukan tenggatnya.</p></div>
    <AssignmentForm creating initial={initial} onCancel={() => router.push("/dashboard/tugas")} onSave={async (values, publish) => {
      // The detail page swaps the ID for the saved slug.
      const id = await create({ values: assignmentInput(values), publish });
      router.push(`/dashboard/tugas/${id}`);
    }} />
  </>;
}

export function EditAssignmentPage({ id }: { id: string }) {
  const viewer = useDashboardViewer();
  const router = useRouter();
  const data: Detail | null | undefined = useQuery(api.assignments.get, can(viewer, "assignments.manage") ? { id } : "skip");
  const slug = data?.assignment.slug;
  useEffect(() => { if (slug && slug !== id) router.replace(`/dashboard/tugas/${slug}/ubah`); }, [slug, id, router]);
  if (!can(viewer, "assignments.manage")) return <NoAccess permission="assignments.manage" />;
  if (data === undefined) return <LoadingPanel label="Memuat tugas…" />;
  if (!data) return <MissingAssignment />;
  return <EditAssignment assignment={data.assignment} cohortRoles={data.cohort?.roles ?? []} flag={data.flag} tutorial={data.tutorial} solves={data.challenge?.solves} />;
}

function EditAssignment({ assignment, cohortRoles, flag, tutorial, solves }: { assignment: Doc<"assignments">; cohortRoles: CohortRole[]; flag: string | null; tutorial: Detail["tutorial"]; solves?: number }) {
  const router = useRouter();
  const update = useMutation(api.assignments.update);
  const [initial] = useState<AssignmentValues>(() => ({
    title: assignment.title, slug: assignment.slug ?? slugify(assignment.title), description: assignment.description, descriptionDoc: assignment.descriptionDoc,
    // A task without a deadline (#276) opens with "Tanpa tenggat" ticked and next week in the date, ready if it is unticked.
    dueAt: toJakartaInput(assignment.dueAt ?? defaultDue()), noDue: assignment.dueAt === undefined,
    maxScore: String(assignmentMaxScore(assignment)), rubric: (assignment.rubric ?? []).map((criterion) => ({ name: criterion.name, max: String(criterion.max) })),
    audience: assignmentAudience(assignment),
    // Stored without roles means every role, which the form shows ticked.
    cohortId: assignment.cohortId ?? null, cohortRoles: assignment.cohortRoles?.length ? assignment.cohortRoles : cohortRoles.map((role) => role.key),
    flag: assignment.kind === "flag" ? { flag: flag ?? "", maxPoints: String(assignment.maxPoints ?? 0), minPoints: String(assignment.minPoints ?? 0), decrement: String(assignment.decrement ?? 0), ...(tutorial ? { tutorial: tutorial.text, tutorialDoc: tutorial.doc ?? undefined } : {}) } : undefined,
  }));
  const back = assignmentPath(assignment);
  return <>
    <Breadcrumbs trail={[{ label: "Kelola tugas", href: "/dashboard/tugas" }, { label: assignment.title, href: back }, { label: "Ubah tugas" }]} />
    <div className="dash-intro"><h1>Ubah tugas.</h1><p>Perubahan langsung terlihat oleh member. Mengubah tenggat juga memperbarui tanda terlambat pada kiriman. Member yang dikeluarkan dari sasaran tidak lagi melihat tugas ini, tetapi kirimannya tetap tersimpan.</p></div>
    {/* A server from before tutorials (#970) sends none and would refuse one, so its form leaves the field out. */}
    <AssignmentForm creating={false} solves={solves} tutorial={tutorial !== undefined} assignmentId={assignment._id} initial={initial} onCancel={() => router.push(back)} onSave={async (values) => {
      const slug = await update({ id: assignment._id, revision: assignment.revision, values: assignmentInput(values) });
      router.push(`/dashboard/tugas/${slug ?? values.slug}`);
    }} />
  </>;
}

// One week from now at 23:59 WIB.
function defaultDue() {
  const week = toJakartaInput(Date.now() + 7 * 24 * 60 * 60 * 1000);
  return Date.parse(`${week.slice(0, 10)}T23:59:00+07:00`);
}

export function MissingAssignment() {
  return <div className="app-panel"><h2>Tugas tidak ditemukan.</h2><p>Tugas ini mungkin sudah dihapus atau belum dibuka untuk member.</p><Link className="button button-blue" href="/dashboard/tugas">Ke daftar tugas</Link></div>;
}
