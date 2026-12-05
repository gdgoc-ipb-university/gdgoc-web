"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useNow } from "@/components/dashboard/shared";
import { Arrow } from "@/components/icons";
import { communityLinks } from "@/lib/community";
import { leagueHref } from "@/lib/league";
import { registrationState } from "@/lib/league-team";
import { countdownLabel, deviceLabel, windowLabels } from "@/lib/league-time";
import { dayLabel, startOfDay, windowState } from "@/lib/schedule";
import { leagueArt, type LeagueArt } from "@/lib/league-art";
import { techLeague } from "@/lib/tech-league";
import { LeagueLinks } from "./links";
import { usePeserta } from "./peserta";
import { gogoMoods, PesertaArt } from "./peserta-art";

/**
 * Dashboard Peserta's sections that are not built yet (#512): each says what it will hold and when it opens, from the
 * season's settings and Program & Development's guidebooks, and never offers an action that does nothing. Dokumen is
 * #520, Karya is #180 and Bantuan is #521; each replaces its placeholder here.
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
 * Karya: when uploads open and close (`techLeague.submission`), with a countdown while they are ahead, and what the
 * team still has to finish first. From the opening day until submissions are built (#180) it says so instead.
 */
export function PesertaWorks() {
  const { mine: { team } } = usePeserta();
  const now = useNow();
  const state = windowState(now, techLeague.submission);
  const { opens, closes } = windowLabels(techLeague.submission);
  const opensAt = startOfDay(techLeague.submission.opensAt);
  const [countdown, device] = [countdownLabel(opensAt, now), deviceLabel(opensAt)];
  const registration = team ? registrationState(team, now) : "none";
  const book = guidebook();
  return <Section id="peserta-karya-title" title="Pengumpulan karya" art={state === "open" ? leagueArt.objectHourglass : leagueArt.objectRocket} status={state === "upcoming" ? `Dibuka ${dayLabel(techLeague.submission.opensAt)}` : state === "open" ? "Sedang disiapkan" : "Sudah ditutup"}>
    <p>{state === "upcoming" ? `Timmu mengunggah karya dan posternya di sini. Unggahan ditutup ${closes}.`
      : state === "open" ? `Unggahan karya sedang kami siapkan di halaman ini. Batasnya tetap ${closes}; kabar terbarunya ada di Instagram @gdgoc.ipb.`
        : `Pengumpulan karya dan poster ditutup ${closes}.`}</p>
    {state === "upcoming" && <p className="league-deadline">
      <span>Dibuka <strong>{opens}</strong>{device && <> ({device})</>}</span>
      {countdown && <span className="league-countdown">{countdown}</span>}
    </p>}
    <p>{!team ? <>Karya dikumpulkan per tim. {statusTim} dulu.</>
      : registration === "paid" ? `${team.name} sudah terdaftar. Sambil menunggu, kerjakan karya ${team.trackName} timmu.`
        : <>Selesaikan pendaftaran {team.name} di <Link href={leagueHref("/peserta/pendaftaran")}>menu Pendaftaran</Link> sebelum {windowLabels(techLeague.registration).closes}.</>}</p>
    <p className="field-hint">Yang dikumpulkan tiap kategori dan format berkasnya ada di {book ?? "guidebook, yang ditautkan di sini setelah terbit"}.</p>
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
