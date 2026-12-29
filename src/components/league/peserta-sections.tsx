"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@/lib/backend/hooks";
import { api } from "@/lib/backend/api";
import { useNow } from "@/components/dashboard/shared";
import { Arrow } from "@/components/icons";
import { communityLinks } from "gdgoc-api/packages/shared/src/lib/community";
import { leagueHref, mainHref } from "gdgoc-api/packages/shared/src/lib/league";
import { documentsOpensAt, documentsWindow, leagueDocuments } from "gdgoc-api/packages/shared/src/lib/league-document";
import { fileRule, formatsLabel, leagueWorks, megabytes, submissionOpensAt, submissionWindow } from "gdgoc-api/packages/shared/src/lib/league-submission";
import { guidebookFor } from "gdgoc-api/packages/shared/src/lib/league-guidebook";
import { registrationState, type LeagueTrack } from "gdgoc-api/packages/shared/src/lib/league-team";
import { countdownLabel, deviceLabel, wibLabel, windowLabels } from "gdgoc-api/packages/shared/src/lib/league-time";
import { dayLabel } from "gdgoc-api/packages/shared/src/lib/schedule";
import { leagueArt, type LeagueArt } from "@/lib/league-art";
import { techLeague } from "gdgoc-api/packages/shared/src/lib/tech-league";
import { DocumentsBoard, KindHint } from "./documents";
import { GuidebookLinks, LeagueGuidebooks, LeagueLinks } from "./links";
import { usePeserta } from "./peserta";
import { gogoMoods, PesertaArt } from "./peserta-art";
import { WorksForm, WorksReceipt, type Verification } from "./works";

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
/** The guidebook of a team's category as a word to link in a sentence, once it is set (#512). */
const guidebook = (track: LeagueTrack | undefined) => {
  const url = track ? guidebookFor(track) : null;
  return url ? <a href={url} target="_blank" rel="noreferrer">guidebook</a> : null;
};

/**
 * Dokumen (#520, PRD 8.2): each member's three registration documents. It opens and closes with registration
 * (`leagueDocuments.window`, or as staging's switches move it), the captain uploads for every member once the team has
 * paid (#857: pay, then documents, then works), and every member sees where each document stands; a file opens only
 * for the member it is about and the captain. Once every document is uploaded it reads "Terkumpul", as Karya does;
 * "Diminta ulang" and "Diterima" (paid and every document accepted) take over when they apply. After the close nothing
 * can be uploaded.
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
  const registered = team ? registrationState(team, now) === "paid" : false;
  const status = team?.accepted ? "Diterima" : progress?.again ? "Diminta ulang" : progress?.submitted ? "Terkumpul"
    : state === "upcoming" ? `Dibuka ${dayLabel(leagueDocuments.window.opensAt)}` : state === "closed" ? "Sudah ditutup" : team && !registered ? "Bayar dulu" : progress && uploaded ? `${uploaded} dari ${progress.needed} diunggah` : "Dibuka";
  const book = guidebook(team?.track);
  return <Section id="peserta-dokumen-title" title="Dokumen pendaftaran" status={status} art={team?.accepted ? gogoMoods.done : leagueArt.objectClipboard}>
    <p>{state === "upcoming" ? `Panitia memeriksa tiga dokumen dari setiap anggota sebelum tim dinyatakan diterima. Unggahannya ditutup ${wibLabel(closesAt)}.`
      : state === "open" ? `Panitia memeriksa tiga dokumen dari setiap anggota sebelum tim dinyatakan diterima. Setelah timmu terdaftar, kapten mengunggah dokumen semua anggota di sini sebelum ${wibLabel(closesAt)}.`
        : `Unggahan dokumen ditutup ${wibLabel(closesAt)}.`}</p>
    {state !== "closed" && <p>Berkas berformat {formatsLabel(leagueDocuments.kinds[0])}, maksimal {megabytes(leagueDocuments.kinds[0].maxBytes)} per dokumen. Untuk dua bukti Instagram, tangkapan layar sudah cukup.</p>}
    {state !== "closed" && <p className="league-deadline">
      <span>{state === "upcoming" ? "Dibuka" : "Sebelum"} <strong>{wibLabel(at)}</strong>{device && <> ({device})</>}</span>
      {countdown && <span className="league-countdown">{countdown}</span>}
    </p>}
    {team && state === "open" && !registered && <p className="app-notice" role="status"><strong>Bayar pendaftaran dulu.</strong> Dokumen bisa diunggah setelah {team.name} terdaftar, yaitu setelah pembayarannya lunas di <Link href={leagueHref("/peserta/pendaftaran")}>menu Pendaftaran</Link>. Urutannya pembayaran, dokumen, lalu karya.</p>}
    {team?.accepted ? <p className="app-notice" role="status"><strong>{team.name} diterima.</strong> Pembayaran lunas dan semua dokumen anggota diterima panitia.</p>
      : progress?.complete ? <p className="app-notice" role="status"><strong>Semua dokumen diterima.</strong> {team!.name} dinyatakan diterima begitu pembayarannya lunas di <Link href={leagueHref("/peserta/pendaftaran")}>menu Pendaftaran</Link>.</p>
        : progress?.again ? <p className="app-notice" role="status"><strong>{progress.again} dokumen diminta ulang.</strong> Baca alasan panitia di bawah{state === "open" && team?.captain ? ", lalu unggah berkas penggantinya." : "."}</p> : null}
    {!team ? <>
      <h3>Siapkan untuk setiap anggota</h3>
      <ol className="league-peserta-list">{leagueDocuments.kinds.map((kind) => <li key={kind.key}>{kind.label}. <KindHint kind={kind} /></li>)}</ol>
      <p>Dokumen dikumpulkan per tim. {statusTim} dulu.</p>
    </> : state === "upcoming" ? <>
      <h3>Siapkan untuk setiap anggota</h3>
      <ol className="league-peserta-list">{leagueDocuments.kinds.map((kind) => <li key={kind.key}>{kind.label}. <KindHint kind={kind} /></li>)}</ol>
      <p>{team.name} berisi {team.members.length} anggota. Kapten mengunggah dokumen semua anggota di sini begitu unggahan dibuka.</p>
    </> : documents === undefined ? <p role="status">Memuat dokumen timmu…</p> : documents && <>
      {state === "open" && !documents.uploadsReady && team.captain && <p className="app-notice" role="status">Unggahan berkas belum siap. Coba lagi nanti; daftar dokumennya sudah bisa dibaca di bawah.</p>}
      {state === "open" && !team.captain && <p>Kapten timmu yang mengunggah dokumen semua anggota. Kirim berkasmu ke kapten, lalu pantau statusnya di sini.</p>}
      {state === "closed" && progress && progress.missing > 0 && <p className="app-notice" role="status"><strong>{progress.missing} dokumen tidak diunggah sampai batas waktu.</strong></p>}
      <DocumentsBoard documents={documents} canUpload={state === "open" && team.captain && registered} closed={state === "closed"} />
    </>}
    <p className="field-hint">Dokumen ini data pribadi: berkasnya hanya bisa dibuka anggota yang bersangkutan, kapten tim, dan panitia pemeriksa. Rinciannya ada di <a href={mainHref("/privasi")}>Kebijakan Privasi</a>.</p>
    <p className="field-hint">Gelombang dan harga timmu terkunci saat kapten menekan Daftar, jadi menunggu pembayaran lunas tidak menaikkan harganya.{book && <> Ketentuan lengkapnya ada di {book}.</>}</p>
  </Section>;
}

/**
 * Karya (#180, PRD 8.6): when handing in opens and closes (`techLeague.submission`, or as staging's
 * `LEAGUE_SUBMISSIONS_OPEN` and `LEAGUE_SUBMISSIONS_CLOSES_AT` move it), what the team's category hands in, and, once the team is registered and the window is
 * open, the captain's form. Once the work is handed in, what was handed in leads, with "Ubah karya" for the captain
 * inside the window; the form it opens changes nothing until "Simpan perubahan", and "Batal" drops its edits. Every
 * member sees what was handed in, never the form; after the deadline the section is read-only.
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
  const book = team ? guidebookFor(team.track) : null;
  const fields = team ? leagueWorks[team.track] : [];
  const final = submission?.final ?? null;
  const verification = (submission as typeof submission & { verification?: Verification | null })?.verification;
  const pending = verification?.error === null;
  const [editing, setEditing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  // Opening the form moves focus to its heading; "Batal" and a save close it and move focus to what is handed in, so
  // it is never lost with the button that was pressed. The first hand-in closes the form the same way.
  const wasEditing = useRef(false);
  const receipt = final?.receipt ?? null;
  const seen = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const handedIn = seen.current !== undefined && receipt !== null && receipt !== seen.current && Boolean(team?.captain);
    if (editing) heading.current?.focus();
    else if (wasEditing.current || handedIn) document.getElementById("league-works-receipt-title")?.focus();
    wasEditing.current = editing;
    if (submission) seen.current = receipt;
  }, [editing, receipt, submission, team?.captain]);
  const status = pending ? "Sedang diperiksa" : final ? "Terkumpul" : state === "upcoming" ? `Dibuka ${dayLabel(techLeague.submission.opensAt)}` : state === "closed" ? "Tidak terkumpul" : "Dibuka";
  const canWrite = Boolean(team && !team.withdrawnAt && registered && state === "open" && submission && (!pending || verification.form));
  const revising = Boolean(final || pending);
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
    {pending && <p className="app-notice" role="status">
      {verification.refused && <>Formulir terbaru gagal: {verification.refused} Formulir sebelumnya sedang diperiksa. </>}
      <strong>Formulir diterima {wibLabel(verification.submittedAt)}.</strong> {!verification.refused && "Berkas sedang diperiksa. "}
      Yang berlaku adalah formulir terakhir yang lolos pemeriksaan dan diterima tepat waktu. Tanda terima akan mencantumkan waktu pengumpulan formulir itu.
    </p>}
    {verification?.error && <p className="app-notice league-works-unsent" role="alert">
      <strong>Pemeriksaan gagal.</strong> {verification.error} {final ? "Karya sebelumnya tetap berlaku." : "Belum ada karya yang terkumpul."}
      {canWrite && (verification.form ? " Berkas yang lolos tetap ada di formulir. Perbaiki lalu kumpulkan ulang sebelum batas waktu." : " Kapten bisa memperbaiki dan mengumpulkan ulang sebelum batas waktu.")}
    </p>}
    {team && submission && <WorksReceipt track={team.track} submission={submission} open={state === "open" && !team.withdrawnAt} captain={team.captain} pending={pending} />}
    {team?.withdrawnAt && <p className="app-notice" role="status"><strong>{team.name} sudah mengundurkan diri.</strong> Karya tidak bisa lagi dikumpulkan atau diubah.</p>}
    {team && submission && canWrite && (!team.captain ? !final && <p>Kapten timmu yang mengumpulkan karya. Belum ada yang dikumpulkan.</p>
      : revising && !editing ? <div className="league-actions league-works-again">
        <button type="button" className="button button-quiet" onClick={() => setEditing(true)}>{pending ? "Ubah formulir" : "Ubah karya"}</button>
      </div> : <>
        {revising && <>
          <h3 ref={heading} tabIndex={-1}>{pending ? "Ubah formulir" : "Ubah karya"}</h3>
          {!verification && <p>Ganti berkas atau tautan di bawah ini, lalu tekan Simpan perubahan. Batal mengembalikan semuanya seperti yang sudah terkumpul.</p>}
        </>}
        <WorksForm track={team.track} submission={submission} verification={verification} onSaved={() => setEditing(false)} onCancel={revising ? () => setEditing(false) : undefined} />
      </>)}
    {team && state === "closed" && submission && !verification && !final && <p className="app-notice" role="status"><strong>Tidak ada karya yang terkumpul.</strong> {team.name} tidak mengumpulkan karya sampai batas waktu.</p>}
    {team && !pending && !(registered && state === "open") && !submission?.final && <>
      <h3>Yang dikumpulkan {team.trackName}</h3>
      <ul className="league-peserta-list">{fields.map((field) => <li key={field.key}>{field.label}{field.kind === "file" ? ` (${fileRule(field)})` : " (tautan)"}{!field.required && ", kalau ada"}</li>)}</ul>
    </>}
    <p className="field-hint">Ketentuan lengkap tiap butir ada di guidebook{team ? ` ${team.trackName}` : ""}. <GuidebookLinks url={book} name={team?.trackName} /></p>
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
    <h3>Guidebook</h3>
    {team ? <p>Aturan lengkap {team.trackName} ada di guidebook-nya. <GuidebookLinks url={guidebookFor(team.track)} name={team.trackName} /></p>
      : <><p>Aturan lengkap tiap kategori ada di guidebook-nya.</p><LeagueGuidebooks /></>}
    <h3>Lapor masalah</h3>
    {techLeague.helpdeskUrl ? <p>Laporkan masalah pendaftaran, pembayaran, atau pengumpulan lewat formulir panitia di atas, dengan bukti seperti tangkapan layar.</p>
      : <p>Formulir laporan panitia sedang disiapkan dan ditautkan di sini setelah terbit. Sementara itu, kirim pertanyaanmu lewat pesan ke <a href={communityLinks.instagram} target="_blank" rel="noreferrer">Instagram @gdgoc.ipb</a>, dengan bukti seperti tangkapan layar.</p>}
    <h3>Narahubung kategori</h3>
    <p>{team ? `Narahubung ${team.trackName} untuk ${team.name} ditampilkan di sini setelah ditetapkan panitia.` : "Setiap kategori punya narahubung. Narahubung kategori timmu ditampilkan di sini setelah kamu punya tim dan panitia menetapkannya."}</p>
    <p className="field-hint">Laporkan masalah selagi tahapnya masih berjalan. Menurut guidebook, laporan setelah sebuah tahap berakhir tidak ditangani.</p>
  </Section>;
}
