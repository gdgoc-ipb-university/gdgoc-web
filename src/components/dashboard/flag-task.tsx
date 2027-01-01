"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQuery } from "@/lib/backend/hooks";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/lib/backend/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { readableError } from "@/lib/draft-session";
import type { ListSpec } from "@/lib/list-params";
import { LoadingPanel, dateLabel } from "../appreciation/shared";
import { Pagination, useKeptResult } from "./data-table";
import { ListEmpty, ListSearch, useListParams, useServerPage } from "./list-tools";
import { Arrow } from "../icons";
import type { FlagTutorial } from "@/lib/backend/flag-tutorial";
import { RichTextView } from "../rich-text-view";
import { flagLimits, flagPointsFor, flagPointsOf, flagPreview, floorPlace, parseFlagPoints, validateFlag, type FlagErrors, type FlagInput, type FlagPoints } from "@/lib/flag-task";

/** Flag tasks (#240): the kind switch, the flag with its points and the staff summary in Kelola tugas, and the member's panel. */

const number = new Intl.NumberFormat("id-ID");
const clock = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Jakarta" });

export function FlagBadge() {
  return <span className="app-status dash-status" data-status="flag">Flag</span>;
}

/** Chosen once, on a new task: hand-graded, or a flag the site grades. */
export function KindSwitch({ flag, onChange }: { flag: boolean; onChange: (flag: boolean) => void }) {
  return <fieldset className="dash-audience-editor" aria-describedby="kind-hint">
    <legend>Jenis tugas</legend>
    <div className="dash-audience-options">
      <label className="dash-audience-option"><input type="radio" name="kind" checked={!flag} onChange={() => onChange(false)} />Dinilai penilai</label>
      <label className="dash-audience-option"><input type="radio" name="kind" checked={flag} onChange={() => onChange(true)} />Flag, dinilai otomatis</label>
    </div>
    <p className="field-hint" id="kind-hint">{flag ? "Member mengirim flag yang mereka temukan, misalnya di Discord. Situs mencocokkannya, dan poinnya turun setiap ada yang memecahkan." : "Member mengirim jawaban dan file, lalu admin atau penilai memberi nilai."} Jenis tugas tidak bisa diubah setelah dibuat.</p>
  </fieldset>;
}

export const flagFields = ["flag", "maxPoints", "minPoints", "decrement"] as const;
const pointFields = [
  { key: "maxPoints", label: "Poin maksimal", hint: "Untuk solver pertama." },
  { key: "minPoints", label: "Poin minimal", hint: "Poin tidak turun di bawah ini." },
  { key: "decrement", label: "Turun per solve", hint: "Isi 0 agar poinnya tetap." },
] as const;

/** What the next solver gets without and with the tutorial (#970), as numbers and as a sentence. */
export function optionsNow(value: FlagPoints, solves: number) {
  const floor = floorPlace(value);
  const [without, withTutorial] = [flagPointsFor(value, solves + 1), flagPointsFor(value, solves + 1, true)];
  const text = `${floor === null ? "" : "Sekarang: "}${number.format(without)} poin, atau ${number.format(withTutorial)} poin dengan tutorial.`;
  return { without, withTutorial, text, fixed: floor === null, dropping: floor !== null && solves + 1 < floor };
}

/** The flag and its points, with a live preview of what each solver gets; `solves` are those so far. The tutorial's editor is a child. */
export function FlagFields({ value, errors, editing, solves = 0, children, onChange }: { value: FlagInput; errors: FlagErrors; editing: boolean; solves?: number; children?: ReactNode; onChange: (field: keyof FlagInput, value: string) => void }) {
  const priced = Boolean(value.tutorial?.trim());
  const preview = (points: FlagPoints) => {
    const now = optionsNow(points, solves);
    return `${flagPreview(points, priced)}${priced && !now.fixed ? ` ${now.text}${now.dropping ? " Nilainya terus turun sampai member memecahkannya." : ""}` : ""}`;
  };
  // The preview needs only the numbers.
  const ready = !Object.keys(validateFlag({ ...value, flag: "x", tutorial: undefined, tutorialDoc: undefined })).length;
  const described = (field: keyof FlagInput, hint: string) => [hint, errors[field] && `${field}-error`].filter(Boolean).join(" ");
  return <fieldset className="dash-rubric-editor dash-flag-editor" aria-describedby="flag-preview">
    <legend>Flag dan poin <span className="field-required" aria-hidden="true">*</span></legend>
    <div className="app-field"><label htmlFor="flag">Flag</label>
      <input id="flag" className="dash-flag-input" required maxLength={flagLimits.flag} value={value.flag} onChange={(event) => onChange("flag", event.target.value)} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={Boolean(errors.flag)} aria-describedby={described("flag", "flag-hint")} placeholder="Contoh: GDGOC{selamat-datang}" />
      <p className="field-hint" id="flag-hint">Dicocokkan persis, huruf besar dan kecil dibedakan; spasi di awal dan akhir diabaikan. Hanya admin dan pemilik yang bisa melihatnya.</p>
      {errors.flag && <p className="field-error" id="flag-error">{errors.flag}</p>}</div>
    <div className="dash-flag-points">{pointFields.map(({ key, label, hint }) => <div className="app-field" key={key}><label htmlFor={key}>{label}</label>
      <input id={key} type="number" inputMode="numeric" required min={0} max={flagLimits.points} step={1} value={value[key]} onChange={(event) => onChange(key, event.target.value)} aria-invalid={Boolean(errors[key])} aria-describedby={described(key, `${key}-hint`)} />
      <p className="field-hint" id={`${key}-hint`}>{hint}</p>{errors[key] && <p className="field-error" id={`${key}-error`}>{errors[key]}</p>}</div>)}</div>
    <p className="dash-flag-preview" id="flag-preview" aria-live="polite">{ready ? preview(parseFlagPoints(value)) : "Isi ketiga angka poin untuk melihat pratinjaunya."}</p>
    {editing && <p className="field-hint">Flag dan poin baru berlaku untuk solve berikutnya. Poin yang sudah didapat tidak berubah.</p>}
    {children}
  </fieldset>;
}

/** What staff see of a flag task's setup on its page; the solves are listed below it. */
export function FlagSummary({ task, flag, tutorial }: { task: { maxPoints?: number; minPoints?: number; decrement?: number }; flag: string | null; tutorial?: FlagTutorial | null }) {
  return <section className="dash-flag-summary" aria-labelledby="flag-summary-title">
    <div className="app-section-heading"><div><p className="eyebrow">KHUSUS ADMIN</p><h2 id="flag-summary-title">Flag dan poin</h2></div></div>
    <dl className="dash-flag-facts">
      <div><dt>Flag</dt><dd><code className="dash-flag-code">{flag}</code></dd></div>
      <div><dt>Poin</dt><dd>{flagPreview(flagPointsOf(task), Boolean(tutorial))}</dd></div>
      {tutorial && <div><dt>Tutorial</dt><dd><details className="dash-tutorial-staff"><summary>Lihat tutorial</summary><RichTextView json={tutorial.doc} text={tutorial.text} /></details></dd></div>}
    </dl>
    <p className="app-small">Member tidak pernah menerima flag ini. Mereka mengirim tebakan, dan situs yang mencocokkannya.</p>
  </section>;
}

/** A member's state on a flag task, in place of the submission badge. */
export function SolveBadge({ points }: { points: number | null }) {
  return points === null ? <span className="app-status dash-status" data-status="missing">Belum dipecahkan</span>
    : <span className="app-status dash-status" data-status="scored">Terpecahkan · {number.format(points)} poin</span>;
}

type Summary = NonNullable<NonNullable<FunctionReturnType<typeof api.assignments.get>>["challenge"]>;
/** The tutorial fields (#970) come from gdgoc-api; a server from before them sends none, as for a task without a tutorial. */
export type Challenge = Omit<Summary, "mine"> & {
  mine: (NonNullable<Summary["mine"]> & { withTutorial?: boolean }) | null;
  tutorial?: { cost: number; opened: boolean; text: string | null; doc: string | null } | null;
};
export type SubmitFlag = (flag: string) => Promise<FunctionReturnType<typeof api.assignments.submitFlag>>;
type Feedback = { tone: "error" | "status"; text: string } | null;

/** Re-renders when `until` passes, so a rate-limited form opens on time rather than on the next minute tick. */
function useOpensAt(until: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until <= now) return;
    const timer = setTimeout(() => setNow(Date.now()), until - now + 50);
    return () => clearTimeout(timer);
  }, [until, now]);
  return now;
}

/**
 * The member's side of a flag task: what the next solver gets, the solves and first blood, then the flag form, or their
 * own solve with its locked points. Only correct solves lower the points; wrong flags are limited per member and task.
 */
export function MemberFlag({ challenge, open, closedText, onSubmit }: { challenge: Challenge; open: boolean; closedText: string; onSubmit: SubmitFlag }) {
  const [flag, setFlag] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [retryAt, setRetryAt] = useState(0);
  const [solvedHere, setSolvedHere] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const solvedHeading = useRef<HTMLHeadingElement>(null);
  const solved = Boolean(challenge.mine);
  // Focus moves to the result once the solve shows, whichever arrives first: the query update or the mutation's answer.
  useEffect(() => { if (solvedHere && solved) solvedHeading.current?.focus(); }, [solvedHere, solved]);
  const limitedUntil = Math.max(retryAt, challenge.nextTryAt ?? 0);
  const now = useOpensAt(limitedUntil);
  const limited = limitedUntil > now;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!flag.trim()) { setFeedback({ tone: "error", text: "Tulis flag yang kamu temukan." }); input.current?.focus(); return; }
    setBusy(true); setFeedback(null);
    try {
      const result = await onSubmit(flag);
      if (result.ok) { setSolvedHere(true); return; }
      if (result.code === "LIMITED") { setRetryAt(result.retryAt); setFeedback({ tone: "error", text: result.message }); }
      else setFeedback({ tone: "error", text: `${result.message} ${result.triesLeft ? `Sisa ${result.triesLeft} percobaan sebelum harus menunggu.` : "Tunggu sebentar sebelum mencoba lagi."}` });
      input.current?.select();
    } catch (cause) { setFeedback({ tone: "error", text: readableError(cause) }); }
    finally { setBusy(false); }
  }
  const { mine, firstBlood } = challenge;
  return <>
    <FlagStats challenge={challenge} member />
    {mine ? <section className="app-panel dash-result dash-flag-solved" aria-labelledby="solved-title">
      <p className="eyebrow">TERPECAHKAN</p>
      <h2 id="solved-title" tabIndex={-1} ref={solvedHeading}>{solvedHere ? "Flag-mu tepat!" : "Kamu sudah memecahkan tugas ini."}</h2>
      <p className="dash-score">{number.format(mine.points)}<small>poin</small></p>
      <p className="app-small">Solver ke-{mine.order}{firstBlood?.you ? " · first blood" : ""}{mine.withTutorial ? " · dengan tutorial" : ""} · {dateLabel(mine.solvedAt)}. Poinnya terkunci dan tidak berubah, meski poin tugas ini {challenge.tutorial && floorPlace(challenge) === null ? "" : "turun atau "}diubah.</p>
      <Link className="text-button" href="/dashboard/papan-skor#challenge">Lihat papan Challenge <Arrow /></Link>
    </section>
      : !open ? <section className="app-form-section dash-closed" aria-labelledby="closed-title"><h2 id="closed-title">Flag tidak diterima lagi.</h2><p>{closedText}</p></section>
      : <form className="app-form-section dash-flag-form" onSubmit={submit} noValidate aria-labelledby="flag-form-title">
        <h2 id="flag-form-title">Kirim flag</h2>
        <div className="app-field"><label htmlFor="flag-answer">Flag</label>
          <div className="dash-flag-row">
            <input id="flag-answer" ref={input} className="dash-flag-input" value={flag} onChange={(event) => { setFlag(event.target.value); if (feedback?.tone === "error" && !limited) setFeedback(null); }}
              maxLength={flagLimits.flag * 2} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={feedback?.tone === "error" || undefined} aria-describedby={feedback ? "flag-answer-hint flag-feedback" : "flag-answer-hint"} placeholder="GDGOC{…}" readOnly={busy} />
            <button className="button button-blue" type="submit" disabled={busy || limited}>{busy ? "Memeriksa…" : "Kirim flag"}</button>
          </div>
          <p className="field-hint" id="flag-answer-hint">Huruf besar dan kecil dibedakan; spasi di awal dan akhir diabaikan.{limited ? ` ${feedback ? "" : "Terlalu banyak flag yang belum tepat. "}Percobaan berikutnya pukul ${clock.format(limitedUntil)} WIB.` : ""}</p>
          {feedback && <p className={feedback.tone === "error" ? "field-error" : "app-small"} id="flag-feedback" role={feedback.tone === "error" ? "alert" : "status"}>{feedback.text}</p>}
        </div>
      </form>}
  </>;
}

/** What goes with "Poin sekarang" and "First blood" on a task with a tutorial (#970). */
function tutorialNotes(challenge: Challenge, member: boolean) {
  const { mine, solves, firstBlood, tutorial } = challenge;
  const { withTutorial, fixed, dropping } = optionsNow(challenge, solves);
  const solving = member && !mine, paid = solving && tutorial!.opened;
  const price = paid ? `sudah dikurangi ${number.format(tutorial!.cost)} karena tutorial` : `atau ${number.format(withTutorial)} dengan tutorial`;
  return {
    points: `Untuk ${fixed ? "setiap solver" : `solver ke-${number.format(solves + 1)}`}, ${price}.${solving && dropping ? " Terus turun sampai kamu memecahkannya." : ""}`,
    blood: firstBlood ? firstBlood.you ? "Itu kamu!" : "Solver pertama tanpa tutorial."
      : paid ? "Belum ada. Kamu sudah membuka tutorial, jadi tidak bisa mendapatkannya."
      : solving ? "Belum ada. Jadilah yang pertama tanpa tutorial." : "Belum ada yang memecahkannya tanpa tutorial.",
  };
}

/** Points now, solves and first blood, for members and staff alike. */
export function FlagStats({ challenge, member = false }: { challenge: Challenge; member?: boolean }) {
  const { firstBlood } = challenge;
  const notes = challenge.tutorial ? tutorialNotes(challenge, member) : null;
  return <dl className="dash-stats dash-flag-stats">
    <div><dt>Poin sekarang</dt><dd>{number.format(challenge.pointsNow)}</dd><dd className="dash-flag-note">{notes ? notes.points : <>Untuk solver ke-{challenge.solves + 1}{challenge.pointsNow === challenge.minPoints && challenge.solves ? ", sudah minimum" : ""}.</>}</dd></div>
    <div><dt>Solve</dt><dd>{number.format(challenge.solves)}</dd><dd className="dash-flag-note">Member yang sudah memecahkannya. Angka ini menyusul beberapa detik setelah ada solve baru.</dd></div>
    <div><dt>First blood</dt><dd className="dash-flag-blood">{firstBlood?.name ?? "—"}</dd><dd className="dash-flag-note">{notes ? notes.blood : firstBlood?.you ? "Itu kamu!" : firstBlood ? "Solver pertama." : "Belum ada. Jadilah yang pertama."}</dd></div>
  </dl>;
}

/** First blood skips tutorial solvers (#970); a server from before them sends neither field, and its first solver has it. */
function solveNotes(row: { order: number; firstBlood?: boolean; withTutorial?: boolean }) {
  return `${row.firstBlood ?? row.order === 1 ? "First blood · " : ""}${row.withTutorial ? "Dengan tutorial · " : ""}`;
}

const noFilters: ListSpec<Record<never, string>> = {};

/**
 * Staff: who solved the task, when and for how many points, with the wrong tries per solver and in all. A page of solves
 * at a time in order, searchable by name, with the search and page in the URL (#685).
 */
export function FlagSolves({ id }: { id: Id<"assignments"> }) {
  const list = useListParams(noFilters);
  const { search, page, pageSize } = list.state;
  const { data, reloading } = useKeptResult(useQuery(api.flags.solves, { id, search, page, pageSize }));
  useServerPage(list, data && !reloading ? data.page : undefined);
  const top = useRef<HTMLDivElement>(null);
  return <section className="dash-flag-solves" aria-labelledby="solves-title">
    <div className="app-section-heading"><div><p className="eyebrow">KHUSUS ADMIN</p><h2 id="solves-title">Yang sudah memecahkan</h2></div>
      {data && <span className="app-small">{number.format(data.solved)} solve · {number.format(data.wrong)} flag salah dari {number.format(data.wrongMembers)} member</span>}</div>
    {data === undefined ? <LoadingPanel label="Memuat solve…" /> : !data?.solved ? <p className="app-small">Belum ada yang memecahkan tugas ini.</p>
      : <>
        <div className="dash-toolbar dash-review-toolbar" role="search" aria-label="Cari yang memecahkan">
          <ListSearch id="solve-search" label="Cari nama yang memecahkan" value={list.input} onChange={list.setInput} />
        </div>
        {!data.total ? <ListEmpty title="Tidak ada yang cocok." onReset={list.reset} resetLabel="Hapus pencarian">Tidak ada nama yang memecahkan tugas ini yang cocok dengan “{search}”.</ListEmpty>
          : <>
            <div ref={top} className="dash-board-wrap"><table className="dash-board" aria-busy={reloading}>
              <caption className="sr-only">Solve tugas ini menurut urutan waktu</caption>
              <thead><tr><th scope="col" className="dash-board-rank"><span>Urutan</span></th><th scope="col">Member</th><th scope="col" className="dash-board-score">Poin</th><th scope="col" className="dash-board-when">Waktu (WIB)</th></tr></thead>
              <tbody>{data.rows.map((row) => <tr key={row.order}>
                <td className="dash-board-rank"><span className="dash-rank" data-top={row.order === 1 ? 1 : undefined}>{row.order}</span></td>
                <th scope="row"><span className="dash-board-player"><span className="dash-board-name">{row.name}</span>{row.inactive && <span className="app-status dash-status" data-status="missing">Nonaktif</span>}</span>
                  <span className="dash-board-why">{solveNotes(row)}{row.wrong ? `${number.format(row.wrong)} flag salah sebelumnya` : "Tanpa flag salah"}</span>
                  <span className="dash-board-when-inline">{dateLabel(row.solvedAt)}</span></th>
                <td className="dash-board-score">{number.format(row.points)}</td>
                <td className="dash-board-when">{dateLabel(row.solvedAt)}</td>
              </tr>)}</tbody>
            </table></div>
            {data.total > data.pageSize && <Pagination label="Halaman solve" noun="solve" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
              onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />}
          </>}
      </>}
  </section>;
}
