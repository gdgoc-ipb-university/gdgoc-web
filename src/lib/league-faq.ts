import { communityLinks } from "./community";
import type { FaqItem, FaqPart } from "./faq";
import { categoryHref, leagueCategories, leagueEntrants, leagueThemes, listLabel } from "./league-categories";
import { rupiah } from "./league-prices";
import type { LeagueLinkUrls } from "./league-status";
import { leagueTeamSize } from "./league-team";
import { windowLabels } from "./league-time";
import { dayLabel, rangeLabel } from "./schedule";
import { techLeague, techLeagueFees } from "./tech-league";

/** The topics the Tanya jawab page groups its questions under, in order, each with its anchor. */
export const leagueFaqTopics = [
  { id: "pendaftaran", name: "Pendaftaran" },
  { id: "lomba", name: "Lomba" },
  { id: "lainnya", name: "Lainnya" },
] as const;

export type LeagueFaqItem = FaqItem & { topic: (typeof leagueFaqTopics)[number]["id"]; home?: true };

/** A day of `techLeague.timeline` by its label, so the answers follow the schedule when it moves. */
function step(label: string) {
  const item = techLeague.timeline.find((entry) => entry.label === label);
  if (!item) throw new Error(`No timeline item "${label}"`);
  return { start: item.start, end: "end" in item ? item.end : undefined };
}

const lower = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);

/** Every wave with a price: "Rp69.000 per tim untuk gelombang awal (7–9 Desember 2026)". */
function feeAnswer(): FaqPart[] {
  const waves = techLeagueFees.waves.filter((wave) => wave.price !== null);
  if (!waves.length) return ["Biayanya diumumkan di halaman ini setelah ditetapkan."];
  const prices = waves.map((wave) => `${rupiah(wave.price!)} per tim untuk ${lower(wave.label)} (${rangeLabel(wave.start, wave.end)})`);
  return [`${listLabel(prices)}. Harganya mengikuti gelombang saat kapten mendaftarkan tim, lalu kapten membayarnya di Dashboard Peserta.`];
}

/**
 * The league's questions (#548), on the home (those marked `home`) and on the Tanya jawab page, which also serialises
 * them as `FAQPage` JSON-LD. Who may enter is the guidebooks' rule, as the home states it; the categories, themes and
 * what is online come from the proposals; every date and price comes from `techLeague` and `techLeagueFees`. The
 * guidebook, rubric and helpdesk join once each is set, and the helpdesk then takes questions in place of Instagram
 * (PRD 8.11).
 */
export function leagueFaq(urls: LeagueLinkUrls): LeagueFaqItem[] {
  const { opens } = windowLabels(techLeague.registration);
  const size = `${leagueTeamSize.min} sampai ${leagueTeamSize.max} orang`;
  const rules: FaqPart[] = urls.guidebookUrl ? ["Di ", { text: "guidebook Tech League", href: urls.guidebookUrl }, "."] : ["Di guidebook Tech League, yang ditautkan di halaman ini setelah terbit."];
  const rubric: FaqPart[] = urls.rubricUrl ? [" Karya dinilai dengan ", { text: "rubrik penilaian", href: urls.rubricUrl }, "."] : [];
  const [preliminary, finalists, vote, final, winners, awarding] = ["Seleksi preliminary", "Pengumuman finalis", "Voting juara favorit", "Final daring", "Pengumuman hasil akhir", "Awarding luring"].map(step);
  const deliverables = leagueCategories.map((category) => `${category.name}: ${listLabel(category.deliverables.map(lower))}.`).join(" ");
  return [
    { topic: "pendaftaran", home: true, question: "Siapa yang bisa ikut?", answer: [`${leagueEntrants.charAt(0).toUpperCase()}${leagueEntrants.slice(1)}, dalam tim ${size}. Tidak harus member GDGoC IPB, dan ikut Tech League tidak menjadikanmu member. Setiap anggota tim masuk dengan akun Google-nya sendiri dan melengkapi profil peserta.`] },
    { topic: "pendaftaran", home: true, question: "Bagaimana cara mendaftar?", answer: [`Pilih Daftar, masuk dengan akun Google, lalu lengkapi profil peserta. Mulai ${opens}, bentuk tim atau bergabung dengan kode atau tautan undangan dari kaptenmu. Setelah tim berisi ${size} dan profil semua anggota lengkap, kapten mendaftarkan tim, lalu membayar biaya pendaftaran di Dashboard Peserta.`] },
    { topic: "pendaftaran", question: "Bagaimana cara bergabung ke tim teman?", answer: ["Minta kode undangan ke kapten timmu, lalu masukkan di kotak “Diajak teman?” di halaman Daftar, atau buka tautan undangannya. Sebelum bergabung, kamu melihat nama tim, kategori, dan kaptennya."] },
    { topic: "pendaftaran", home: true, question: "Berapa biaya pendaftarannya?", answer: feeAnswer() },
    { topic: "lomba", question: "Apa saja kategorinya?", answer: ["Ada tiga: ", ...leagueCategories.flatMap((category, index): FaqPart[] => [index ? (index === leagueCategories.length - 1 ? ", dan " : ", ") : "", { text: category.name, href: categoryHref(category) }]), ". Setiap tim terdaftar di satu kategori, dan tiap kategori punya halaman dengan penjelasan lengkapnya."] },
    { topic: "lomba", question: "Masalah apa yang bisa diangkat?", answer: [`Tim memilih sendiri masalah yang ingin diselesaikan, di bidang ${listLabel(leagueThemes.map(lower), "atau")}, lalu melibatkan AI dalam proses pengembangan maupun solusinya.`] },
    { topic: "lomba", home: true, question: "Apa yang dikumpulkan?", answer: [`Tergantung kategorinya. ${deliverables} Karya dan poster diunggah di Dashboard Peserta paling lambat ${dayLabel(techLeague.submission.closesAt)}, pukul 23.59 WIB.`] },
    { topic: "lomba", home: true, question: "Apakah lombanya daring?", answer: [`Ya. Dari pendaftaran sampai final pada ${dayLabel(final.start)}, semuanya daring. Hanya awarding dan talk show pada ${dayLabel(awarding.start)} yang luring; tempatnya diumumkan kemudian.`] },
    { topic: "lomba", question: "Bagaimana finalis dan pemenang dipilih?", answer: [`Juri menilai semua karya pada seleksi preliminary, ${rangeLabel(preliminary.start, preliminary.end)}. Lima finalis tiap kategori diumumkan ${dayLabel(finalists.start)}, lalu mempresentasikan karyanya di hadapan juri pada final ${dayLabel(final.start)}. Pemenang diumumkan ${dayLabel(winners.start)}.`] },
    { topic: "lomba", question: "Ada juara favorit?", answer: [`Ada. Pada ${rangeLabel(vote.start, vote.end)}, poster lima finalis tiap kategori divoting di `, { text: "Instagram @gdgoc.ipb", href: communityLinks.instagram }, "."] },
    { topic: "lainnya", question: "Di mana aturan lengkapnya?", answer: [...rules, ...rubric] },
    { topic: "lainnya", question: "Saya punya pertanyaan lain.", answer: urls.helpdeskUrl ? ["Tanyakan lewat ", { text: "helpdesk Tech League", href: urls.helpdeskUrl }, "."] : ["Kirim pesan ke ", { text: "Instagram @gdgoc.ipb", href: communityLinks.instagram }, "."] },
  ];
}

export const techLeagueFaq = leagueFaq(techLeague);
