import { Faq } from "@/components/faq";
import { Arrow } from "@/components/icons";
import { PixelIcon } from "@/components/pixel-icons";
import { communityLinks } from "@/lib/community";
import type { FaqItem, FaqPart } from "@/lib/faq";
import { currentGuestAction, type LeagueLinkUrls } from "@/lib/league-status";
import { currentFeeStage } from "@/lib/league-prices";
import { leagueTeamSize } from "@/lib/league-team";
import { windowLabels } from "@/lib/league-time";
import { dayLabel, rangeLabel } from "@/lib/schedule";
import { currentRegistrationState, techLeague, techLeagueFees } from "@/lib/tech-league";
import { LeagueLinks } from "./links";
import { LeagueActions } from "./main-action";
import { LeaguePrices } from "./prices";
import { ThemeDivider, ThemeHero } from "./theme";
import { trackLooks } from "./tracks";

/**
 * The FAQ the page renders and serialises as `FAQPage` JSON-LD. Anyone can enter (PRD D4); the guidebook, rubric and
 * helpdesk join it once each is set, and the helpdesk then takes questions in place of Instagram (PRD 8.11).
 */
export function leagueFaq(urls: LeagueLinkUrls): FaqItem[] {
  const { opens } = windowLabels(techLeague.registration);
  const rules: FaqPart[] = urls.guidebookUrl ? ["Di ", { text: "guidebook Tech League", href: urls.guidebookUrl }, "."] : ["Di guidebook Tech League, yang ditautkan di halaman ini setelah terbit."];
  const rubric: FaqPart[] = urls.rubricUrl ? [" Karya dinilai dengan ", { text: "rubrik penilaian", href: urls.rubricUrl }, "."] : [];
  return [
    { question: "Siapa yang bisa ikut?", answer: ["Siapa saja, member GDGoC IPB atau bukan. Setiap anggota tim masuk dengan akun Google-nya sendiri dan melengkapi profil peserta. Ikut Tech League tidak menjadikanmu member GDGoC IPB."] },
    { question: "Bagaimana cara mendaftar?", answer: [`Pilih Daftar, masuk dengan akun Google, lalu lengkapi profil peserta. Mulai ${opens}, bentuk tim atau bergabung dengan kode atau tautan undangan dari kaptenmu. Setelah tim berisi ${leagueTeamSize.min} sampai ${leagueTeamSize.max} orang dan profil semua anggota lengkap, kapten mendaftarkan tim, lalu membayar biaya pendaftaran di halaman tim.`] },
    { question: "Bagaimana cara bergabung ke tim teman?", answer: ["Minta kode undangan ke kapten timmu, lalu masukkan di kotak “Diajak teman?” di halaman Daftar, atau buka tautan undangannya. Sebelum bergabung, kamu melihat nama tim, kategori, dan kaptennya."] },
    { question: "Di mana aturan lengkapnya?", answer: [...rules, ...rubric] },
    { question: "Saya punya pertanyaan lain.", answer: urls.helpdeskUrl ? ["Tanyakan lewat ", { text: "helpdesk Tech League", href: urls.helpdeskUrl }, "."] : ["Kirim pesan ke ", { text: "Instagram @gdgoc.ipb", href: communityLinks.instagram }, "."] },
  ];
}

export const techLeagueFaq = leagueFaq(techLeague);

const phases = [...new Set(techLeague.timeline.map((step) => step.phase))];

function RegistrationStatus() {
  const state = currentRegistrationState();
  const { opens, closes } = windowLabels(techLeague.registration);
  const message = {
    upcoming: `Pendaftaran tim dibuka ${opens} dan ditutup ${closes}.`,
    open: `Pendaftaran tim dibuka sampai ${closes}.`,
    closed: `Pendaftaran tim sudah ditutup ${closes}.`,
  }[state];
  const steps = state === "upcoming"
    ? `Masuk dan lengkapi profil peserta dari sekarang, lalu bentuk timmu di sini mulai ${dayLabel(techLeague.registration.opensAt)}.`
    : "Masuk, lengkapi profil peserta, lalu bentuk dan daftarkan timmu di sini.";
  return <div className="league-status" role="status">
    <p>{message}</p>
    {state !== "closed" && <p className="league-status-note">Terbuka untuk siapa saja, member GDGoC IPB atau bukan. {steps} Pengumpulan karya segera dibuka.</p>}
    <LeagueActions guest={currentGuestAction()}>
      <LeagueLinks />
      <a className="text-button" href={communityLinks.instagram} target="_blank" rel="noreferrer">Pantau info di Instagram <Arrow external /></a>
    </LeagueActions>
  </div>;
}

/**
 * The league's home: the season theme's hero with the brief, the registration state, then the categories. The
 * schedule, the prices and the questions are on pages of their own (#512).
 */
export function TechLeagueContent() {
  return <>
    <ThemeHero heading={<>
      <p className="eyebrow">GDGOC IPB · KOMPETISI NASIONAL · 2026/27</p>
      <h1>Tech League.</h1>
    </>}>
      <p className="league-lead">Kompetisi nasional untuk mengadu karya di tiga kategori: Software Development, UI/UX Design, dan Business Plan. Siapkan karya terbaik bersama timmu.</p>
    </ThemeHero>
    <RegistrationStatus />

    <ThemeDivider />
    <section aria-labelledby="league-categories">
      <h2 id="league-categories">Kategori</h2>
      <ul className="league-categories">{techLeague.categories.map((category) => <li key={category}><PixelIcon name={trackLooks[category].icon} size={32} /><span>{category}</span></li>)}</ul>
    </section>
  </>;
}

/** The full timeline by phase, then the price per wave once set: the Jadwal page (#512). */
export function LeagueSchedule() {
  return <>
    <section id="jadwal" aria-labelledby="league-timeline">
      <h2 id="league-timeline">Jadwal</h2>
      {phases.map((phase) => <div key={phase} className="league-phase">
        <h3>{phase}</h3>
        <ol className="league-timeline">{techLeague.timeline.filter((step) => step.phase === phase).map((step) => <li key={step.label}>
          <time dateTime={step.start}>{rangeLabel(step.start, "end" in step ? step.end : undefined)}</time>
          <span>{step.label}{"note" in step && <small>{step.note}</small>}</span>
        </li>)}</ol>
      </div>)}
      <p className="league-note">Jadwal dapat berubah. Perubahan diumumkan di Instagram GDGoC IPB dan di halaman ini.</p>
    </section>
    {techLeagueFees.waves.some((wave) => wave.price !== null) && <LeaguePrices renderedAt={currentFeeStage()} waves={techLeagueFees.waves} before={<ThemeDivider />} />}
  </>;
}

/** The questions, then the guidebook, rubric and helpdesk once each is set: the FAQ page (#512). */
export function LeagueQuestions() {
  return <>
    <Faq items={techLeagueFaq} className="league-faq" />
    <div className="league-actions">
      <LeagueLinks />
      <a className="text-button" href={communityLinks.instagram} target="_blank" rel="noreferrer">Pantau info di Instagram <Arrow external /></a>
    </div>
  </>;
}
