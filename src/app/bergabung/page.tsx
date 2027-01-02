import type { Metadata } from "next";
import Link from "next/link";
import { Faq } from "@/components/faq";
import { Header } from "@/components/header";
import { Arrow } from "@/components/icons";
import { JoinFooter } from "@/components/join-footer";
import { JsonLd } from "@/components/json-ld";
import { OprecClosedNotice } from "@/components/oprec-closed-notice";
import { PixelIcon } from "@/components/pixel-icons";
import { breadcrumbJsonLd } from "@/lib/breadcrumb";
import { catalyst, currentOprecState } from "gdgoc-api/packages/shared/src/lib/catalyst";
import { communityLinks, whatsappGroupOpen } from "gdgoc-api/packages/shared/src/lib/community";
import { faqJsonLd, type FaqItem } from "gdgoc-api/packages/shared/src/lib/faq";
import { memberOprecStatus } from "@/lib/member-oprec-status";
import { dayLabel, rangeLabel } from "gdgoc-api/packages/shared/src/lib/schedule";
import { chapterMetadata } from "@/lib/metadata";
import { currentRegistrationState, techLeague } from "gdgoc-api/packages/shared/src/lib/tech-league";

const path = "/bergabung";

export const metadata: Metadata = chapterMetadata(path, "Cara Bergabung", "Cari tahu siapa yang bisa menjadi anggota GDGoC IPB, cara masuk ke Discord, dan pilihan program untuk belajar atau ikut kompetisi.", "bergabung");

// The Catalyst and Tech League lines depend on the date, so the page is rebuilt at most hourly instead of once at deploy.
// The member oprec's fetch (memberOprecStatus) asks for a minute, which then sets the page's pace.
export const revalidate = 3600;

/** While the member oprec is closed (#464), a missed Catalyst points to the community and the next batch instead. */
const faq = (oprecOpen: boolean): FaqItem[] => [
  { question: "Apakah harus mahasiswa IPB?", answer: ["Tidak. Member GDGoC IPB terbuka untuk umum: mahasiswa dari kampus mana pun dan siswa SMA/SMK, dari jurusan apa pun."] },
  { question: "Apakah ada biaya untuk bergabung?", answer: [`Tidak. Daftar jadi member serta bergabung di ${whatsappGroupOpen ? "grup WhatsApp dan " : ""}server Discord tidak dipungut biaya. GDGoC Catalyst juga gratis.`] },
  { question: "Apa bedanya member dan peserta Catalyst?", answer: ["Member mengikuti kabar dan kegiatan komunitas. Peserta Catalyst mendaftar lewat oprec, lalu mengikuti sembilan sesi bootcamp dan mengerjakan capstone dalam tim."] },
  { question: "Bagaimana kalau saya terlewat pendaftaran Catalyst?", answer: [oprecOpen
    ? "Kamu tetap bisa bergabung sebagai member dan ikut Study Jam serta kegiatan komunitas lainnya. Program berikutnya diumumkan di "
    : "Kamu tetap bisa ngobrol dan belajar bareng di server Discord, lalu daftar member di batch berikutnya. Program dan batch berikutnya diumumkan di ", { text: "Instagram @gdgoc.ipb", href: communityLinks.instagram }, "."] },
  { question: "Saya punya pertanyaan lain.", answer: ["Kirim pesan ke ", { text: "Instagram @gdgoc.ipb", href: communityLinks.instagram }, "."] },
];

function catalystLine() {
  if (catalyst.scheduleOnHold) return catalyst.scheduleToFollow;
  const { opensAt, closesAt } = catalyst.oprec;
  return {
    upcoming: `Pendaftaran dibuka ${rangeLabel(opensAt, closesAt)}.`,
    open: `Pendaftaran dibuka sampai ${dayLabel(closesAt)}.`,
    closed: `Pendaftaran sudah ditutup. Peserta diumumkan ${dayLabel(catalyst.announcedAt)}.`,
    announced: "Pendaftaran Catalyst 2026/27 sudah ditutup.",
  }[currentOprecState()];
}

function techLeagueLine() {
  const { opensAt, closesAt } = techLeague.registration;
  return {
    upcoming: `Pendaftaran tim dibuka ${rangeLabel(opensAt, closesAt)}.`,
    open: `Pendaftaran tim dibuka sampai ${dayLabel(closesAt)}.`,
    closed: "Pendaftaran tim 2026/27 sudah ditutup.",
  }[currentRegistrationState()];
}

export default async function JoinPage() {
  const oprec = await memberOprecStatus();
  const questions = faq(oprec.open);
  return <>
    <JsonLd data={faqJsonLd(questions)} />
    <JsonLd data={breadcrumbJsonLd([{ name: "Bergabung", path }])} />
    <Header />
    <main id="main" className="league-page join-page section-width">
      <p className="eyebrow">GDGOC IPB · BERGABUNG</p>
      <h1>Gabung GDGoC IPB.</h1>
      <p className="league-lead">Terbuka untuk mahasiswa dari kampus mana pun dan siswa SMA/SMK, dari jurusan apa pun. Pilih cara yang paling cocok untukmu.</p>

      <section aria-labelledby="join-now">
        <h2 id="join-now">Gabung sekarang</h2>
        <ul className="program-grid join-ways join-now">
          <li><div>
            <PixelIcon name="users" size={32} />
            <h3>Member GDGoC IPB</h3>
            {oprec.open ? <>
              <p>Daftar dengan akun Google di website ini untuk mendapat kartu anggota dan dashboard member, lalu pasang <Link href="/twibbon">twibbon member</Link> di Instagram.</p>
              <Link className="button button-blue" href="/dashboard">Gabung member <Arrow /></Link>
            </> : <OprecClosedNotice message={oprec.message} />}
          </div></li>
          <li><div>
            <PixelIcon name="whatsapp" size={32} />
            <h3>Grup WhatsApp komunitas</h3>
            {whatsappGroupOpen ? <>
              <p>Kabar kegiatan dan obrolan komunitas dalam satu tempat.</p>
              <a className="button button-quiet" href={communityLinks.whatsapp} target="_blank" rel="noreferrer">Gabung grup WhatsApp <Arrow external /></a>
            </> : <p><strong>Sudah penuh.</strong> WhatsApp Community hanya bisa menampung 2.000 anggota, jadi grup ini tidak bisa menerima anggota baru. Kabar kegiatan dan obrolan komunitas sekarang ada di <a href={communityLinks.discord} target="_blank" rel="noreferrer">server Discord</a>.</p>}
          </div></li>
          <li><div>
            <PixelIcon name="discord" size={32} />
            <h3>Server Discord</h3>
            <p>Ngobrol, berbagi info lomba, cari tim, dan diskusi teknologi bersama komunitas.</p>
            <a className="button button-quiet" href={communityLinks.discord} target="_blank" rel="noreferrer">Gabung server Discord <Arrow external /></a>
          </div></li>
        </ul>
      </section>

      <section aria-labelledby="join-paths">
        <h2 id="join-paths">Ikut program</h2>
        <ul className="program-grid join-ways">
          <li><Link href={catalyst.path}>
            <h3>Belajar terstruktur: GDGoC Catalyst</h3>
            <p>Bootcamp {catalyst.track} gratis dengan peran Hacker, Hipster, dan Hustler, untuk siswa SMK dan mahasiswa.</p>
            <p className="program-schedule">{catalystLine()}</p>
            <span className="text-link">Lihat Catalyst <Arrow /></span>
          </Link></li>
          <li><Link href={techLeague.href}>
            <h3>Berkompetisi: Tech League</h3>
            <p>Kompetisi nasional untuk tim di kategori Software Development, UI/UX Design, dan Business Plan.</p>
            <p className="program-schedule">{techLeagueLine()}</p>
            <span className="text-link">Lihat Tech League <Arrow /></span>
          </Link></li>
        </ul>
        <p className="program-updates">Program lain seperti Study Jam ada di <Link href="/program">halaman program</Link>.</p>
      </section>

      <section aria-labelledby="join-who">
        <h2 id="join-who">Siapa yang bisa bergabung</h2>
        <p className="join-who">Member terbuka untuk umum: mahasiswa dari kampus mana pun, tidak hanya IPB, dan siswa SMA/SMK. GDGoC Catalyst juga menerima siswa SMK, dan Tech League terbuka untuk tim dari seluruh Indonesia.</p>
      </section>

      <section aria-labelledby="join-faq">
        <h2 id="join-faq">Pertanyaan umum</h2>
        <Faq items={questions} className="league-faq" />
      </section>
    </main>
    <JoinFooter />
  </>;
}
