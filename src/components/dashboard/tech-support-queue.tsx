"use client";

import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { whatsappLabel, whatsappLink } from "@/lib/contact";
import { readableError } from "@/lib/draft-session";
import { memberTagLabel } from "@/lib/onboarding";
import {
  isOverdue, needsMentor, participationLabels, techSupportLimits, techSupportQueueFilterLabels, techSupportQueueFilters, techSupportResponseDays,
  techSupportStatusLabels, techSupportTransitions, workingDaysLabel, workingTime, type TechSupportQueueFilter, type TechSupportStatus,
} from "@/lib/tech-support-request";
import { Select } from "../select";
import { PixelIcon } from "../pixel-icons";
import { dateLabel, LoadingPanel } from "../appreciation/shared";
import { CopyIconButton, DashboardDialog, DialogContent, DialogFooter, Pagination, useKeptResult } from "./data-table";
import { ListEmpty, ListSearch, StateTabs, useListParams, useServerPage } from "./list-tools";
import { useNow } from "./shared";
import { deadlineLabel, TechSupportStatusBadge } from "./tech-support";
import { can, useDashboardViewer } from "./viewer";
import { NoAccess } from "./no-access";
import { RichTextView } from "../rich-text-view";

type Request = FunctionReturnType<typeof api.techSupport.queue>["rows"][number];
const listSpec = { status: techSupportQueueFilters };
const emptyTabs: Record<Exclude<TechSupportQueueFilter, "all">, [string, string]> = {
  open: ["Semua permintaan sudah selesai.", "Permintaan baru muncul di sini begitu member mengirimnya."],
  new: ["Tidak ada permintaan baru.", "Semua permintaan sudah dicocokkan dengan mentor atau ditutup."],
  matched: ["Tidak ada permintaan yang menunggu pendampingan.", "Permintaan pindah ke sini setelah dicocokkan dengan mentor."],
  inProgress: ["Tidak ada pendampingan yang berjalan.", "Permintaan pindah ke sini saat mentor mulai mendampingi."],
  closed: ["Belum ada permintaan yang selesai.", "Permintaan pindah ke sini setelah ditutup."],
};

/** Time since the request arrived, in working days against the target; once matched, how long the match took. */
function ResponseClock({ request, now }: { request: Request; now: number }) {
  const overdue = isOverdue(request, now);
  const label = request.matchedAt ? `Dicocokkan dalam ${workingDaysLabel(workingTime(request.submittedAt, request.matchedAt))}`
    : request.status === "new" ? `${overdue ? "Lewat target · " : ""}${workingDaysLabel(workingTime(request.submittedAt, now))} dari ${techSupportResponseDays}`
    : "Ditutup tanpa mentor";
  return <span className="dash-support-clock" data-overdue={overdue}>{label}</span>;
}

function HandleDialog({ request, onClose }: { request: Request; onClose: () => void }) {
  const handle = useMutation(api.techSupport.handle);
  const [status, setStatus] = useState<TechSupportStatus>(request.status);
  const [mentorName, setMentorName] = useState(request.mentorName ?? "");
  const [note, setNote] = useState(request.note ?? "");
  const [mentorError, setMentorError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    setError(""); setMentorError("");
    if (needsMentor(status) && !mentorName.trim()) { setMentorError("Tulis nama mentornya."); return; }
    setBusy(true);
    try { await handle({ id: request._id, status, mentorName, note }); onClose(); }
    catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  const options = [request.status, ...techSupportTransitions[request.status]].map((value) => ({ value, label: value === request.status ? `${techSupportStatusLabels[value]} (sekarang)` : techSupportStatusLabels[value] }));
  return <form className="dash-dialog-form" onSubmit={(event) => void save(event)} noValidate>
    <DialogContent>
      <dl className="dash-support-detail">
        <dt>Pemohon</dt><dd>{request.member.name}{request.member.memberType && ` · ${memberTagLabel(request.member.memberType, request.member.division)}`}{request.member.campus && ` · ${request.member.campus}`}</dd>
        {request.member.email && <><dt>Email</dt><dd className="dash-support-email">{request.member.email} <CopyIconButton text={request.member.email} label="Salin email" /></dd></>}
        <dt>WhatsApp</dt><dd>{request.whatsapp ? <a href={whatsappLink(request.whatsapp)} target="_blank" rel="noreferrer">{whatsappLabel(request.whatsapp)}</a> : "—"}</dd>
        <dt>Discord</dt><dd className="dash-support-email">{request.discord ? <>{request.discord} <CopyIconButton text={request.discord} label="Salin username Discord" /></> : "—"}</dd>
        <dt>Kompetisi</dt><dd><a href={request.competitionUrl} target="_blank" rel="noreferrer">{request.competition}</a>, tenggat {deadlineLabel(request.deadline)}</dd>
        <dt>Ikut sebagai</dt><dd>{request.participation === "team" ? `Tim: ${request.teamName}` : participationLabels.solo}</dd>
        <dt>Bantuan</dt><dd>{request.helpKinds.join(", ")}</dd>
        <dt>Progres</dt><dd><RichTextView json={request.progressDoc} text={request.progress} plain={request.progress} /></dd>
      </dl>
      <fieldset disabled={busy} className="dash-support-handle">
        <Select id="support-status" label="Status" value={status} onChange={setStatus} options={options} />
        <div className="app-field"><label htmlFor="support-mentor">Mentor {needsMentor(status) && <span className="field-required" aria-hidden="true">*</span>}</label>
          <input id="support-mentor" maxLength={techSupportLimits.mentorName} value={mentorName} onChange={(event) => { setMentorName(event.target.value); setMentorError(""); }} placeholder="Nama mentor" aria-invalid={Boolean(mentorError)} aria-describedby={mentorError ? "support-mentor-error" : "support-mentor-hint"} />
          {mentorError ? <p className="field-error" id="support-mentor-error">{mentorError}</p> : <p className="field-hint" id="support-mentor-hint">Ditampilkan ke member. Hubungi mentornya di luar dashboard.</p>}</div>
        <div className="app-field"><label htmlFor="support-note">Catatan pengelola</label>
          <textarea data-lenis-prevent id="support-note" rows={3} maxLength={techSupportLimits.note} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Misalnya kapan mentor dihubungi." aria-describedby="support-note-hint" />
          <p className="field-hint" id="support-note-hint">Hanya terlihat oleh pengelola. {note.length}/{techSupportLimits.note} karakter.</p></div>
      </fieldset>
      {error && <p className="field-error" role="alert">{error}</p>}
    </DialogContent>
    <DialogFooter>
      <button type="button" className="dash-dialog-button" disabled={busy} onClick={onClose}>Batal</button>
      <button type="submit" className="dash-dialog-button" data-primary disabled={busy}>{busy ? "Menyimpan…" : "Simpan"}</button>
    </DialogFooter>
  </form>;
}

/**
 * The handlers' queue: the program's counts, then a page of requests by tab (#685), each with its response clock and a
 * dialog to move it on. The search, tab and page are in the URL.
 */
export function TechSupportQueue() {
  const viewer = useDashboardViewer();
  const allowed = can(viewer, "techSupport.handle");
  const list = useListParams(listSpec);
  const { search, filters: { status }, page, pageSize } = list.state;
  const { data, reloading } = useKeptResult(useQuery(api.techSupport.queue, allowed ? { search, status, page, pageSize } : "skip"));
  useServerPage(list, data && !reloading ? data.page : undefined);
  const now = useNow();
  const [handling, setHandling] = useState<Request | null>(null);
  const top = useRef<HTMLDivElement>(null);
  if (!allowed) return <NoAccess permission="techSupport.handle" />;
  if (data === undefined) return <LoadingPanel label="Memuat antrean…" />;
  const overdue = data.waiting.filter((submittedAt) => isOverdue({ status: "new", submittedAt }, now)).length;
  const none = !data.counts.all && !search;
  return <>
    <div className="dash-intro"><p className="eyebrow">KELOLA · TECH SUPPORT</p><h1>Antrean Tech Support.</h1>
      <p>Cocokkan setiap permintaan baru dengan mentor dalam {techSupportResponseDays} hari kerja (Senin sampai Jumat, WIB). Hubungi mentor dan member di luar dashboard, lalu catat statusnya di sini.</p></div>
    <dl className="dash-stats" aria-label="Capaian Tech Support">
      <div><dt>Permintaan difasilitasi</dt><dd>{data.kpis.facilitated}</dd></div>
      <div><dt>Tim didampingi</dt><dd>{data.kpis.teams}</dd></div>
      <div><dt>Baru, lewat target</dt><dd>{overdue}<small className="app-small"> dari {data.kpis.byStatus.new}</small></dd></div>
    </dl>
    {none ? <ListEmpty title="Belum ada permintaan.">Permintaan dari form Tech Support di dashboard member muncul di sini.</ListEmpty> : <>
      <div className="dash-toolbar dash-review-toolbar" role="search" aria-label="Cari permintaan">
        <ListSearch id="support-search" label="Cari kompetisi, tim, pemohon atau mentor" value={list.input} onChange={list.setInput} />
      </div>
      <StateTabs label="Status permintaan" value={status} onChange={(value) => list.filter("status", value)}
        tabs={techSupportQueueFilters.map((value) => ({ value, label: techSupportQueueFilterLabels[value], count: data.counts[value] }))} />
      {!data.total ? (search || status === "all"
        ? <ListEmpty title="Tidak ada permintaan yang cocok." onReset={list.reset}>Tidak ada kompetisi, tim, pemohon atau mentor yang cocok dengan “{search}”{status !== "all" && ` di tab “${techSupportQueueFilterLabels[status]}”`}.</ListEmpty>
        : <ListEmpty title={emptyTabs[status][0]}>{emptyTabs[status][1]}</ListEmpty>)
        : <>
          <div ref={top} className="dash-table-wrap" tabIndex={0} role="region" aria-label="Antrean permintaan"><table className="dash-table dash-table-cards dash-support-table" aria-busy={reloading}>
            <thead><tr><th scope="col">Kompetisi</th><th scope="col">Pemohon</th><th scope="col">Kontak</th><th scope="col">Masuk</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Aksi</span></th></tr></thead>
            <tbody>{data.rows.map((request) => <tr key={request._id} data-overdue={isOverdue(request, now) || undefined}>
              <th scope="row" className="dash-table-member"><a className="dash-support-competition" href={request.competitionUrl} target="_blank" rel="noreferrer"><strong>{request.competition}</strong><PixelIcon name="external-link" size={14} /></a>
                <small className="app-small dash-support-clock">Tenggat {deadlineLabel(request.deadline)} · {request.participation === "team" ? `Tim: ${request.teamName}` : "Sendiri"} · {request.helpKinds.join(", ")}</small></th>
              <td data-label="Pemohon"><span className="dash-table-stack">{request.member.name}<small className="app-small dash-support-clock">{request.member.campus}</small></span></td>
              <td data-label="Kontak"><span className="dash-table-stack">{request.whatsapp ? <a className="dash-support-competition dash-support-whatsapp" href={whatsappLink(request.whatsapp)} target="_blank" rel="noreferrer" aria-label={`Chat WhatsApp ${request.member.name}, ${whatsappLabel(request.whatsapp)}`}>{whatsappLabel(request.whatsapp)}<PixelIcon name="external-link" size={14} /></a> : "—"}
                {request.discord && <small className="app-small dash-support-clock">Discord: {request.discord}</small>}</span></td>
              <td data-label="Masuk"><span className="dash-table-stack">{dateLabel(request.submittedAt)}<ResponseClock request={request} now={now} /></span></td>
              <td data-label="Status"><span className="dash-table-stack"><TechSupportStatusBadge status={request.status} />{request.mentorName && <small className="app-small dash-support-clock">Mentor: {request.mentorName}</small>}</span></td>
              <td><button type="button" className="text-button" onClick={() => setHandling(request)} aria-label={`Kelola permintaan ${request.member.name} untuk ${request.competition}`}>Kelola</button></td>
            </tr>)}</tbody>
          </table></div>
          <Pagination label="Halaman antrean" noun="permintaan" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
            onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
        </>}
    </>}
    <DashboardDialog open={Boolean(handling)} onClose={() => setHandling(null)} title="Kelola permintaan" wide>
      {handling && <HandleDialog key={handling._id} request={handling} onClose={() => setHandling(null)} />}
    </DashboardDialog>
  </>;
}
