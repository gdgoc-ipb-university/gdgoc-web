"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { useNow } from "@/components/dashboard/shared";
import { Arrow } from "@/components/icons";
import { communityLinks } from "@/lib/community";
import { leagueHref, mainHref } from "@/lib/league";
import { documentsOpensAt, documentsWindow, leagueDocuments } from "@/lib/league-document";
import { fileRule, leagueWorks, submissionOpensAt, submissionWindow } from "@/lib/league-submission";
import { registrationState } from "@/lib/league-team";
import { countdownLabel, deviceLabel, wibLabel, windowLabels } from "@/lib/league-time";
import { dayLabel } from "@/lib/schedule";
import { leagueArt, type LeagueArt } from "@/lib/league-art";
import { techLeague } from "@/lib/tech-league";
import { DocumentsBoard } from "./documents";
import { LeagueLinks } from "./links";
import { usePeserta } from "./peserta";
import { gogoMoods, PesertaArt } from "./peserta-art";
import { WorksForm, WorksReceipt, WorksRestore, WorksSummary } from "./works";

/**
 * Dashboard Peserta's sections beside Status Tim and Pendaftaran (#512). Dokumen takes each member's registration
 * documents (#520) and Karya is the submission intake (#180). Bantuan (#521) is not built yet: it says what it will hold
 * from the season's settings and Program & Development's guidebooks, and never offers an action that does nothing.
 */
function Section({ id, title, status, art, children }: { id: string; title: string; status?: string; art: LeagueArt; children: ReactNode }) {
  return <section className="app-panel league-peserta-section" aria-labelledby={id}>
    <PesertaArt art={art} />
    <div className="league-peserta-section-head"><h2 id={id}>{title}</h2>{status && <span className="app-status">{status}</span>}</div>
    {children}
  </section>;
}

const statusTim = <Link href={leagueHref("/peserta")}>Bentuk atau gabung ke tim di Status Tim</Link>;
const guidebook = () => techLeague.guidebookUrl ? <a href={techLeague.guidebookUrl} target="_blank" rel="noreferrer">guidebook</a> : null;

/**
 * Dokumen (#520, PRD 8.2): each member's three registration documents. It opens and closes with registration
 * (`leagueDocuments.window`, or as staging's switches move it), the captain uploads for every member, and every member
 * sees where each document stands; a file opens only for the member it is about and the captain. "Diterima" is the
 * team's once it is paid and every document is accepted. After the close nothing can be uploaded.
 */
export function PesertaDocuments() {
  const { mine } = usePeserta();
  const team = mine.team;
  const now = useNow();
  const documents = useQuery(api.leagueDocuments.current, team ? {} : "skip");
  const closesAt = mine.documentsClosesAt;
  const state = documentsWindow(now, mine.openEarly, closesAt);
  const at = state === "upcoming" ? documentsOpensAt : closesAt;
  const [countdown, device] = [countdownLabel(at, now), deviceLabel(at)];
  const progress = team?.documents;
  const uploaded = progress ? progress.needed - progress.missing : 0;
  const status = team?.accepted ? "Diterima" : progress?.again ? "Diminta ulang" : progress?.complete ? "Dokumen lengkap" : progress?.submitted ? "Menunggu pemeriksaan"
    : state === "upcoming" ? `Dibuka ${dayLabel(leagueDocuments.window.opensAt)}` : state === "closed" ? "Sudah ditutup" : progress && uploaded ? `${uploaded} dari ${progress.needed} diunggah` : "Dibuka";
  const book = guidebook();
  return <Section id="peserta-dokumen-title" title="Dokumen pendaftaran" status={status} art={team?.accepted ? gogoMoods.done : leagueArt.objectClipboard}>
    <p>{state === "upcoming" ? `Panitia memeriksa tiga dokumen dari setiap anggota sebelum tim dinyatakan diterima. Unggahannya ditutup ${wibLabel(closesAt)}.`
      : state === "open" ? `Panitia memeriksa tiga dokumen dari setiap anggota sebelum tim dinyatakan diterima. Kapten mengunggah dokumen semua anggota di sini sebelum ${wibLabel(closesAt)}.`
        : `Unggahan dokumen ditutup ${wibLabel(closesAt)}.`}</p>
    {state !== "closed" && <p className="league-deadline">
      <span>{state === "upcoming" ? "Dibuka" : "Sebelum"} <strong>{wibLabel(at)}</strong>{device && <> ({device})</>}</span>
      {countdown && <span className="league-countdown">{countdown}</span>}
    </p>}
    {team?.accepted ? <p className="app-notice" role="status"><strong>{team.name} diterima.</strong> Pembayaran lunas dan semua dokumen anggota diterima panitia.</p>
      : progress?.complete ? <p className="app-notice" role="status"><strong>Semua dokumen diterima.</strong> {team!.name} dinyatakan diterima begitu pembayarannya lunas di <Link href={leagueHref("/peserta/pendaftaran")}>menu Pendaftaran</Link>.</p>
        : progress?.again ? <p className="app-notice" role="status"><strong>{progress.again} dokumen diminta ulang.</strong> Baca alasan panitia di bawah{state === "open" && team?.captain ? ", lalu unggah berkas penggantinya." : "."}</p> : null}
    {!team ? <>
      <h3>Siapkan untuk setiap anggota</h3>
      <ol className="league-peserta-list">{leagueDocuments.kinds.map((kind) => <li key={kind.key}>{kind.label}. {kind.hint}</li>)}</ol>
      <p>Dokumen dikumpulkan per tim. {statusTim} dulu.</p>
    </> : state === "upcoming" ? <>
      <h3>Siapkan untuk setiap anggota</h3>
      <ol className="league-peserta-list">{leagueDocuments.kinds.map((kind) => <li key={kind.key}>{kind.label}. {kind.hint}</li>)}</ol>
      <p>{team.name} berisi {team.members.length} anggota. Kapten mengunggah dokumen semua anggota di sini begitu unggahan dibuka.</p>
    </> : documents === undefined ? <p role="status">Memuat dokumen timmu…</p> : documents && <>
      {state === "open" && !documents.uploadsReady && team.captain && <p className="app-notice" role="status">Unggahan berkas belum siap. Coba lagi nanti; daftar dokumennya sudah bisa dibaca di bawah.</p>}
      {state === "open" && !team.captain && <p>Kapten timmu yang mengunggah dokumen semua anggota. Kirim berkasmu ke kapten, lalu pantau statusnya di sini.</p>}
      {state === "closed" && progress && progress.missing > 0 && <p className="app-notice" role="status"><strong>{progress.missing} dokumen tidak diunggah sampai batas waktu.</strong></p>}
      <p className="field-hint">Tiap dokumen berupa {fileRule(leagueDocuments.kinds[0])}. Untuk dua bukti Instagram, tangkapan layar sudah cukup.</p>
      <DocumentsBoard documents={documents} canUpload={state === "open" && team.captain} closed={state === "closed"} />
    </>}
    <p className="field-hint">Dokumen ini data pribadi: berkasnya hanya bisa dibuka anggota yang bersangkutan, kapten tim, dan panitia pemeriksa. Rinciannya ada di <a href={mainHref("/privasi")}>Kebijakan Privasi</a>.</p>
    <p className="field-hint">Daftar dan pembayaran tidak menunggu dokumen: gelombang dan harga timmu terkunci saat kapten menekan Daftar.{book && <> Ketentuan lengkapnya ada di {book}.</>}</p>
  </Section>;
}

/**
 * Karya (#180, PRD 8.6): when handing in opens and closes (`techLeague.submission`, or as staging's
 * `LEAGUE_SUBMISSIONS_OPEN` and `LEAGUE_SUBMISSIONS_CLOSES_AT` move it), what the team's category hands in, and, once the team is registered and the window is
 * open, the captain's form. Once a version is handed in and the draft has not moved since, what was handed in leads and
 * the form waits behind "Ubah dan kumpulkan ulang", which "Batal" closes again; a draft that differs from that version says its
 * changes are not handed in yet and can be set back to it. Every
 * member sees the draft's state and what was handed in, never the form; after the deadline the section is read-only.
 */
export function PesertaWorks() {
  const { mine } = usePeserta();
  const team = mine.team;
  const now = useNow();
  const submission = useQuery(api.leagueSubmissions.current, team ? {} : "skip");
  // The close is the deployment's: the works deadline, unless staging moved it to test (`LEAGUE_SUBMISSIONS_CLOSES_AT`).
  const closesAt = mine.submissionsClosesAt;
  const state = submissionWindow(now, mine.submissionsOpenEarly, closesAt);
  const closes = wibLabel(closesAt);
  const at = state === "upcoming" ? submissionOpensAt : closesAt;
  const [countdown, device] = [countdownLabel(at, now), deviceLabel(at)];
  const registered = team ? registrationState(team, now) === "paid" : false;
  const book = guidebook();
  const fields = team ? leagueWorks[team.track] : [];
  const final = submission?.final ?? null;
  // The draft holds something the last "Kumpulkan" did not (the server compares links and file hashes): not handed in until the captain presses it again.
  const unsent = Boolean(submission?.unsent);
  const [editing, setEditing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  // Opening the form moves focus to its heading; "Batal" gives it back to the button that opened it.
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editing) heading.current?.focus(); else if (wasEditing.current) again.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  // A new version closes the captain's form, so focus goes to what was handed in instead of being lost with the button.
  const seen = useRef<number | null>(null);
  const [version, captain] = [final?.version ?? 0, Boolean(team?.captain)];
  useEffect(() => {
    if (captain && seen.current !== null && version > seen.current) document.getElementById("league-works-receipt-title")?.focus();
    if (submission) seen.current = version;
  }, [version, captain, submission]);
  const status = final ? (unsent && state === "open" ? "Ada perubahan" : "Terkumpul") : state === "upcoming" ? `Dibuka ${dayLabel(techLeague.submission.opensAt)}` : state === "closed" ? "Tidak terkumpul" : submission?.draft ? "Draf tersimpan" : "Dibuka";
  return <Section id="peserta-karya-title" title="Pengumpulan karya" art={final ? gogoMoods.done : state === "open" ? leagueArt.objectHourglass : leagueArt.objectRocket} status={status}>
    <p>{state === "upcoming" ? `Timmu mengumpulkan karya dan posternya di sini. Pengumpulan ditutup ${closes}.`
      : state === "open" ? `Kumpulkan karya dan poster timmu di sini sebelum ${closes}. Jam server yang berlaku; terlambat satu menit pun ditolak.`
        : `Pengumpulan karya dan poster ditutup ${closes}.`}</p>
    {state !== "closed" && <p className="league-deadline">
      <span>{state === "upcoming" ? "Dibuka" : "Sebelum"} <strong>{wibLabel(at)}</strong>{device && <> ({device})</>}</span>
      {countdown && <span className="league-countdown">{countdown}</span>}
    </p>}
    {!team ? <p>Karya dikumpulkan per tim. {statusTim} dulu.</p>
      : !registered ? <p>Karya bisa dikumpulkan setelah {team.name} terdaftar. Selesaikan pendaftarannya di <Link href={leagueHref("/peserta/pendaftaran")}>menu Pendaftaran</Link> sebelum {windowLabels(techLeague.registration).closes}.</p>
        : state === "upcoming" ? <p>{team.name} sudah terdaftar. Sambil menunggu, kerjakan karya {team.trackName} timmu.</p> : null}
    {team && submission === undefined && <p role="status">Memuat karya timmu…</p>}
    {team && submission && <WorksReceipt track={team.track} submission={submission} open={state === "open"} unsent={unsent} />}
    {team?.withdrawnAt && <p className="app-notice" role="status"><strong>{team.name} sudah mengundurkan diri.</strong> Karya tidak bisa lagi disimpan atau dikumpulkan.</p>}
    {team && !team.withdrawnAt && registered && state === "open" && submission && (!team.captain ? <>
      <h3>Draf tim</h3>
      <p>Kapten timmu yang menyimpan dan mengumpulkan karya.{unsent ? " Ada perubahan yang belum dikumpulkan; ini draf terakhirnya." : final ? " Draf tim sama dengan versi yang terkumpul." : submission.draft ? ` Draf terakhir disimpan ${wibLabel(submission.draft.updatedAt)}.` : " Belum ada yang disimpan."}</p>
      {submission.draft && (unsent || !final) && <WorksSummary track={team.track} works={submission.draft} />}
    </> : final && !editing ? <>
      {unsent && <p className="app-notice league-works-unsent" role="status"><strong>Ada perubahan yang belum dikumpulkan.</strong> Versi {final.version} yang masih berlaku sampai kamu mengumpulkan ulang.</p>}
      <div className="league-actions league-works-again">
        <button type="button" className="button button-quiet" ref={again} onClick={() => setEditing(true)}>{unsent ? "Lanjut mengubah dan kumpulkan ulang" : "Ubah dan kumpulkan ulang"}</button>
        {unsent && <WorksRestore version={final.version} />}
      </div>
    </> : <>
      {final && <>
        <h3 ref={heading} tabIndex={-1}>Ubah dan kumpulkan ulang</h3>
        <p>Versi terakhir yang dikumpulkan yang dinilai; versi {final.version} tetap tersimpan.</p>
      </>}
      <WorksForm track={team.track} submission={submission} onSubmitted={() => setEditing(false)} onCancel={final ? () => setEditing(false) : undefined} />
    </>)}
    {team && state === "closed" && submission && !final && <p className="app-notice" role="status"><strong>Tidak ada karya yang terkumpul.</strong> {team.name} tidak mengumpulkan karya sampai batas waktu.</p>}
    {team && !(registered && state === "open") && !submission?.final && <>
      <h3>Yang dikumpulkan {team.trackName}</h3>
      <ul className="league-peserta-list">{fields.map((field) => <li key={field.key}>{field.label}{field.kind === "file" ? ` (${fileRule(field)})` : " (tautan)"}{!field.required && ", kalau ada"}</li>)}</ul>
    </>}
    <p className="field-hint">Ketentuan lengkap tiap butir ada di {book ?? "guidebook, yang ditautkan di sini setelah terbit"}.</p>
  </Section>;
}

/**
 * Bantuan: the questions page, the guidebook, rubric and report form once each is set, and where the contact for the
 * team's category will show (#521). Until the form exists, questions go to the chapter's Instagram, as the FAQ says.
 */
export function PesertaHelp() {
  const { mine: { team } } = usePeserta();
  return <Section id="peserta-bantuan-title" title="Bantuan" art={gogoMoods.act}>
    <p>Jawaban untuk pertanyaan yang sering muncul ada di Tanya jawab.</p>
    <div className="league-actions">
      <Link className="button button-quiet" href={leagueHref("/faq")}>Buka Tanya jawab <Arrow /></Link>
      <LeagueLinks />
    </div>
    <h3>Lapor masalah</h3>
    {techLeague.helpdeskUrl ? <p>Laporkan masalah pendaftaran, pembayaran, atau pengumpulan lewat formulir panitia di atas, dengan bukti seperti tangkapan layar.</p>
      : <p>Formulir laporan panitia sedang disiapkan dan ditautkan di sini setelah terbit. Sementara itu, kirim pertanyaanmu lewat pesan ke <a href={communityLinks.instagram} target="_blank" rel="noreferrer">Instagram @gdgoc.ipb</a>, dengan bukti seperti tangkapan layar.</p>}
    <h3>Narahubung kategori</h3>
    <p>{team ? `Narahubung ${team.trackName} untuk ${team.name} ditampilkan di sini setelah ditetapkan panitia.` : "Setiap kategori punya narahubung. Narahubung kategori timmu ditampilkan di sini setelah kamu punya tim dan panitia menetapkannya."}</p>
    <p className="field-hint">Laporkan masalah selagi tahapnya masih berjalan. Menurut guidebook, laporan setelah sebuah tahap berakhir tidak ditangani.</p>
  </Section>;
}
