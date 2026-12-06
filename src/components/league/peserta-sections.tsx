"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { useNow } from "@/components/dashboard/shared";
import { Arrow } from "@/components/icons";
import { communityLinks } from "@/lib/community";
import { leagueHref } from "@/lib/league";
import { fileRule, leagueWorks, submissionOpensAt, submissionWindow } from "@/lib/league-submission";
import { registrationState } from "@/lib/league-team";
import { countdownLabel, deviceLabel, wibLabel, windowLabels } from "@/lib/league-time";
import { dayLabel } from "@/lib/schedule";
import { leagueArt, type LeagueArt } from "@/lib/league-art";
import { techLeague } from "@/lib/tech-league";
import { LeagueLinks } from "./links";
import { usePeserta } from "./peserta";
import { gogoMoods, PesertaArt } from "./peserta-art";
import { WorksForm, WorksReceipt, WorksSummary } from "./works";

/**
 * Dashboard Peserta's sections beside Status Tim and Pendaftaran (#512). Dokumen (#520) and Bantuan (#521) are not built
 * yet: each says what it will hold and when it opens, from the season's settings and Program & Development's
 * guidebooks, and never offers an action that does nothing. Karya is the submission intake (#180).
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

/** Dokumen: the three registration documents the guidebooks ask of every member, before the upload exists (#520). */
export function PesertaDocuments() {
  const { mine: { team } } = usePeserta();
  const book = guidebook();
  return <Section id="peserta-dokumen-title" title="Dokumen pendaftaran" status="Belum dibuka" art={leagueArt.objectClipboard}>
    <p>Panitia memeriksa tiga dokumen dari setiap anggota sebelum tim dinyatakan diterima. Unggahannya belum dibuka; tanggalnya diumumkan di halaman ini dan di Instagram @gdgoc.ipb.</p>
    <h3>Siapkan untuk setiap anggota</h3>
    <ol className="league-peserta-list">
      <li>Bukti pelajar atau mahasiswa aktif: kartu pelajar, KTM, atau surat keterangan aktif.</li>
      <li>Bukti mengikuti Instagram @gdgoc.ipb.</li>
      <li>Bukti unggahan twibbon Tech League di Instagram masing-masing, dengan menandai @gdgoc.ipb.</li>
    </ol>
    <p>{team ? `${team.name} berisi ${team.members.length} anggota. Kapten mengunggah dokumen semua anggota di sini begitu unggahan dibuka.` : <>Dokumen dikumpulkan per tim. {statusTim} dulu.</>}</p>
    <p className="field-hint">Daftar dan pembayaran tidak menunggu dokumen: gelombang dan harga timmu terkunci saat kapten menekan Daftar.{book && <> Ketentuan lengkapnya ada di {book}.</>}</p>
  </Section>;
}

/**
 * Karya (#180, PRD 8.6): when handing in opens and closes (`techLeague.submission`, or as staging's
 * `LEAGUE_SUBMISSIONS_OPEN` and `LEAGUE_SUBMISSIONS_CLOSES_AT` move it), what the team's category hands in, and, once the team is registered and the window is
 * open, the captain's form. Once a version is handed in and the draft has not moved since, what was handed in leads and
 * the form waits behind "Ubah dan kumpulkan ulang"; a draft that moved on says its changes are not handed in yet. Every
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
  // The draft moved on after the last "Kumpulkan": those changes are not handed in until the captain presses it again.
  const unsent = Boolean(final && submission?.draft && submission.draft.revision !== final.draftRevision);
  const [editing, setEditing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (editing) heading.current?.focus(); }, [editing]);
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
    {team && registered && state === "open" && submission && (!team.captain ? <>
      <h3>Draf tim</h3>
      <p>Kapten timmu yang menyimpan dan mengumpulkan karya.{unsent ? " Ada perubahan yang belum dikumpulkan; ini draf terakhirnya." : final ? " Draf tim sama dengan versi yang terkumpul." : submission.draft ? ` Draf terakhir disimpan ${wibLabel(submission.draft.updatedAt)}.` : " Belum ada yang disimpan."}</p>
      {submission.draft && (unsent || !final) && <WorksSummary track={team.track} works={submission.draft} />}
    </> : final && !unsent && !editing ? <div className="league-actions league-works-again">
      <button type="button" className="button button-quiet" onClick={() => setEditing(true)}>Ubah dan kumpulkan ulang</button>
    </div> : <>
      {final && <>
        <h3 ref={heading} tabIndex={-1}>Ubah dan kumpulkan ulang</h3>
        <p>Versi terakhir yang dikumpulkan yang dinilai; versi {final.version} tetap tersimpan.</p>
      </>}
      <WorksForm track={team.track} submission={submission} onSubmitted={() => setEditing(false)} onCancel={final && !unsent ? () => setEditing(false) : undefined} />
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
