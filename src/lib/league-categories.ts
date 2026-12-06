import { leagueHref } from "./league";
import type { LeagueTrack } from "./league-team";
import type { techLeague } from "./tech-league";

export type LeagueCategoryName = (typeof techLeague.categories)[number];

/** Who may enter, the guidebooks' rule (Program & Development); chapter membership is not part of it. */
export const leagueEntrants = "siswa aktif SMA/SMK sederajat dan mahasiswa aktif D3, D4, atau S1 di Indonesia";

type Criterion = { aspect: string; weight: number };
/** A stage's judging: its aspects by weight, in parts where the guidebook splits it, and how the parts combine. */
export type LeagueJudging = { parts: readonly { name?: string; items: readonly Criterion[] }[]; note?: string };
type Category = {
  slug: string; number: string; name: LeagueCategoryName; summary: string; description: string;
  track: LeagueTrack; final: string; agentRules: readonly { title: string; text: string }[];
  criteria: { preliminary: LeagueJudging; final: LeagueJudging; note?: string };
  contact: { name: string; phone: string }; templates: readonly { label: string; href: string }[];
};

/** The statement of originality every team fills in, from the guidebooks' "Tautan Penting". */
export const originalityTemplate = { label: "Template Surat Pernyataan Orisinalitas", href: "https://docs.google.com/document/d/1wrdvypnn6C8zI2cb4ZB2JHBn1i9uEtFJ0eYL5rcFimk/edit?usp=sharing" } as const;

/**
 * The three categories (#549, #559). `summary` is the proposals' one line (Partnership, 5 December 2026), which the
 * partner page shows. Everything else is from Program & Development's guidebooks in the chapter's Figma file (Documents
 * page, read on 6 December 2026): `description` from "Deskripsi Kegiatan", `final` from "Mekanisme Kompetisi",
 * `agentRules` from "Tentang Tema", `criteria` from "Kriteria Penilaian", and `contact` and `templates` from
 * "Narahubung" and "Tautan Penting". What a team hands in is `leagueWorks[track]` (`src/lib/league-submission.ts`), the
 * same list Dashboard Peserta's Karya takes. Each has a page of its own at `/kategori/<slug>`; `number` is its place in
 * the proposals. The order is `techLeague.categories`.
 */
export const leagueCategories = [
  {
    slug: "software-development",
    number: "01",
    name: "Software Development",
    track: "software",
    summary: "Aplikasi atau perangkat lunak untuk menyelesaikan masalah di sekitar.",
    description: "Tim menganalisis masalah, merancang arsitektur sistem dan batas interaksi agen AI dengan manusia (human-in-the-loop), lalu membangun produk perangkat lunak utuh: aplikasi web, ponsel, atau desktop yang mengintegrasikan agen AI.",
    final: "Lima finalis mengunggah pitch deck, lalu presentasi dan live demo 10 menit lewat Zoom, dilanjutkan 10 menit tanya jawab dengan dewan juri. Kode, arsitektur, dan fitur sudah terkunci sejak batas preliminary.",
    agentRules: [
      { title: "Bukan sekadar chatbot", text: "Sistem tidak berhenti di tanya-jawab teks; agen memicu proses atau aksi sistem lanjutan." },
      { title: "Eksekusi aksi", text: "Agen memanggil API, membaca atau menulis basis data dan berkas, atau memicu webhook untuk menyelesaikan tujuan pengguna (tool calling)." },
      { title: "Perencanaan dan otonomi", text: "Agen memecah instruksi tingkat tinggi menjadi tahapan kerja dan mengeksekusinya berurutan atau adaptif." },
      { title: "Kendali manusia", text: "Ada gerbang persetujuan: manusia memvalidasi keputusan kritis sebelum agen mengeksekusinya secara permanen." },
    ],
    criteria: {
      preliminary: { parts: [{ items: [
        { aspect: "Implementasi agen AI dan kolaborasi manusia", weight: 25 },
        { aspect: "Fungsionalitas dan kualitas teknis produk", weight: 20 },
        { aspect: "Identifikasi masalah dan nilai solusi", weight: 20 },
        { aspect: "Arsitektur sistem dan rekayasa teknis", weight: 15 },
        { aspect: "Rancangan UI/UX dan visual poster", weight: 10 },
        { aspect: "Potensi dampak dan keberlanjutan", weight: 10 },
      ] }] },
      final: { parts: [{ items: [
        { aspect: "Demonstrasi live dan eksekusi agen AI", weight: 30 },
        { aspect: "Penguasaan teknis dan tanya jawab", weight: 25 },
        { aspect: "Fungsionalitas dan stabilitas aplikasi", weight: 20 },
        { aspect: "Kualitas presentasi dan pitch deck", weight: 15 },
        { aspect: "UI/UX dan kesiapan pengguna", weight: 10 },
      ] }] },
    },
    contact: { name: "Cetta Ananta Maulana", phone: "+6281221939403" },
    templates: [originalityTemplate],
  },
  {
    slug: "ui-ux-design",
    number: "02",
    name: "UI/UX Design",
    track: "uiux",
    summary: "Antarmuka dan pengalaman pengguna berbasis riset.",
    description: "Tim mengangkat permasalahan nyata dan merancang antarmuka serta pengalaman pengguna sebuah produk digital, dari aplikasi mobile dan web app sampai bentuk antarmuka lain, dengan agen AI sebagai bagian intinya.",
    final: "Lima finalis mempresentasikan dan mendemonstrasikan prototipenya di hadapan dewan juri, lalu menjawab pertanyaan juri.",
    agentRules: [
      { title: "Integrasi agen AI", text: "Agen AI menjadi bagian inti dari fitur dan fungsionalitas produk." },
      { title: "Agentic user experience", text: "Pengalaman pengguna yang memungkinkan agen memahami kebutuhan, memberi rekomendasi, dan menjalankan tugas secara proaktif." },
      { title: "Kolaborasi manusia dan AI", text: "Pendekatan human-in-the-loop: kendali dan keputusan akhir tetap pada manusia." },
    ],
    criteria: {
      preliminary: { parts: [
        { name: "Proposal (50%)", items: [
          { aspect: "Identifikasi dan relevansi masalah", weight: 20 },
          { aspect: "Inovasi dan kebaruan solusi", weight: 25 },
          { aspect: "Kesesuaian solusi dengan tema", weight: 20 },
          { aspect: "Analisis pengguna dan kebutuhan", weight: 15 },
          { aspect: "Kelayakan dan potensi implementasi", weight: 20 },
        ] },
        { name: "Desain UI/UX (50%)", items: [
          { aspect: "User experience dan user flow", weight: 25 },
          { aspect: "User interface dan visual design", weight: 20 },
          { aspect: "Usability dan accessibility", weight: 20 },
          { aspect: "Konsistensi dan design system", weight: 15 },
          { aspect: "Kreativitas dan inovasi desain", weight: 20 },
        ] },
      ], note: "Nilai preliminary adalah rata-rata nilai proposal dan nilai desain." },
      final: { parts: [{ items: [
        { aspect: "Ketepatan dan kualitas argumentasi menjawab pertanyaan", weight: 30 },
        { aspect: "User experience dan kualitas demonstrasi prototipe", weight: 30 },
        { aspect: "Sistematika dan kejelasan penyampaian", weight: 15 },
        { aspect: "Kesesuaian prototipe dengan proposal", weight: 15 },
        { aspect: "Ketepatan waktu presentasi", weight: 10 },
      ] }] },
      note: "Nilai akhir: 60% preliminary dan 40% presentasi final.",
    },
    contact: { name: "Rifqi Adli Hernawan", phone: "+6282226234351" },
    templates: [originalityTemplate],
  },
  {
    slug: "business-plan",
    number: "03",
    name: "Business Plan",
    track: "business",
    summary: "Rencana bisnis berbasis teknologi dan AI untuk kebutuhan pasar.",
    description: "Tim menganalisis peluang atau masalah, memvalidasi kebutuhan pelanggan, dan merancang model bisnis yang memadukan peran manusia dan agen AI, sampai perhitungan kelayakan finansialnya untuk tiga tahun.",
    final: "Lima finalis mempresentasikan pitch deck, paling banyak 15 slide, lalu mempertahankan asumsi bisnisnya dalam tanya jawab dengan dewan juri.",
    agentRules: [
      { title: "Bukan sekadar label AI", text: "Tim menjelaskan pekerjaan yang dikerjakan agen AI dan mengapa itu tidak cukup ditangani aplikasi biasa atau manusia saja." },
      { title: "Peran agen yang jelas", text: "Minimal satu tugas inti dijalankan agen AI, seperti memproses pesanan atau menyusun laporan, dan menambah nilai atau menekan biaya." },
      { title: "Kendali manusia", text: "Manusia menentukan tujuan dan titik persetujuan, ada yang bertanggung jawab atas hasil kerja agen, dan data pelanggan terlindungi." },
    ],
    criteria: {
      preliminary: { parts: [{ items: [
        { aspect: "Peran agen AI dan kolaborasi manusia-AI", weight: 20 },
        { aspect: "Analisis pasar dan kompetitor", weight: 15 },
        { aspect: "Model bisnis dan strategi", weight: 15 },
        { aspect: "Proyeksi keuangan", weight: 15 },
        { aspect: "Inovasi dan orisinalitas", weight: 10 },
        { aspect: "Value proposition", weight: 10 },
        { aspect: "Dampak dan keberlanjutan", weight: 10 },
        { aspect: "Risiko dan mitigasi", weight: 5 },
      ] }] },
      final: { parts: [{ items: [
        { aspect: "Isi dan logika bisnis", weight: 30 },
        { aspect: "Menjawab pertanyaan dan mempertahankan argumen", weight: 30 },
        { aspect: "Presentasi verbal dan nonverbal", weight: 20 },
        { aspect: "Kreativitas, visual, dan relevansi materi", weight: 15 },
        { aspect: "Manajemen waktu", weight: 5 },
      ] }] },
    },
    contact: { name: "Radithya Dhiyaurrahman", phone: "+628211899027" },
    templates: [
      originalityTemplate,
      { label: "Template proposal", href: "https://docs.google.com/document/d/1WVV26UmyQJH8103OvmiIJ3Td7xDTQzWgAyWVKXsDCYo/edit?usp=sharing" },
      { label: "Template Business Model Canvas", href: "https://drive.google.com/file/d/1eJISnSQyNGSHUJvjq23Q48ncvmKJx19d/view?usp=sharing" },
      { label: "Template model keuangan", href: "https://docs.google.com/spreadsheets/d/1-wTmnr2JVD6VHVeY_tL3XBY4aW4O05PDKioxnYxi-oA/edit?usp=sharing" },
    ],
  },
] as const satisfies readonly Category[];

/** What each place wins in every category, from the guidebooks' "Prize Pool". */
export const leaguePrizes = ["Juara 1", "Juara 2", "Juara 3", "Juara Favorit"].map((place) => ({ place, prize: "Uang pembinaan dan sertifikat" }));

/** The theme every category answers, from the guidebooks. */
export const leagueTheme = "Agentic Era: Human-AI Collaboration in the Digital Economy";

/** What a category hands in, as a phrase mid-sentence: "proposal teknis", keeping "UI/UX" and "Business Model Canvas". */
export function workLabel(label: string) {
  return label === "Business Model Canvas" ? label : label.split(" ").map((word) => /^[A-Z][a-z]/.test(word) ? word.charAt(0).toLowerCase() + word.slice(1) : word).join(" ");
}

/** A phone number as a WhatsApp chat link. */
export const whatsapp = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "")}`;

export type LeagueCategory = (typeof leagueCategories)[number];

/** A category's page on the league host, or under /league on the main host. */
export const categoryHref = (category: Pick<LeagueCategory, "slug">) => leagueHref(`/kategori/${category.slug}`);

/** The category with this name, which `techLeague.categories` and `leagueCategories` share. */
export const categoryNamed = (name: LeagueCategoryName) => leagueCategories.find((category) => category.name === name)!;

/** The fields a team picks its problem from, the same in every category (the proposals' sub-themes). */
export const leagueThemes = ["Pendidikan", "Kesehatan", "Pertanian", "Lingkungan", "Ekonomi"] as const;

/** "a, b, dan c" (or "atau"), the way the answers list things. */
export function listLabel(items: readonly string[], and: "dan" | "atau" = "dan") {
  return items.length < 3 ? items.join(` ${and} `) : `${items.slice(0, -1).join(", ")}, ${and} ${items[items.length - 1]}`;
}
