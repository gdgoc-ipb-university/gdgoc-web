/**
 * The partner and sponsor page's content (#550), from Partnership's two proposals of 5 December 2026: "Tech League 2027
 * - Sponsorship Proposal" and "Tech League 2027 - Media Partner Proposal", both in `public/league/proposal/`. The page
 * and its tests read this file alone, so a new edition of the proposals is a change here and a new PDF.
 *
 * Where the two proposals disagree, the page takes one value: Instagram followers are 10.600+ (the Sponsorship
 * proposal; the Media Partner proposal says 7.613), and the community is 4.000+ members (both proposals, though one page
 * of the Sponsorship proposal says 5.000+).
 */

/** The PDFs, with their images recompressed (Sponsorship 7,5 MB to 2,5 MB, Media Partner 8,7 MB to 3,1 MB). */
export const partnerProposals = {
  sponsorship: { href: "/league/proposal/tech-league-2027-sponsorship.pdf", label: "Proposal sponsorship", size: "PDF, 2,5 MB" },
  mediaPartner: { href: "/league/proposal/tech-league-2027-media-partner.pdf", label: "Proposal media partner", size: "PDF, 3,1 MB" },
} as const;

/** The competition in four figures, each a block in one of the four colours, as the proposals open. */
export const partnerFigures = [
  { value: "150", unit: "Tim", label: "Target pendaftar", color: "blue" },
  { value: "3", unit: "Kategori", label: "Perlombaan", color: "red" },
  { value: "4.000+", unit: "Anggota", label: "Komunitas GDGoC IPB", color: "green" },
  { value: "Nasional", unit: "", label: "Cakupan kompetisi", color: "ink" },
] as const;

export const partnerAudience = {
  targets: [
    { value: "150", unit: "Tim", label: "Target pendaftar nasional" },
    { value: "15", unit: "Tim", label: "Target finalis dari tiga kategori" },
  ],
  profile: ["Mahasiswa aktif perguruan tinggi", "Pelajar SMA/SMK sederajat", "Tertarik pada teknologi, AI, desain, atau bisnis", "Aktif membangun proyek, portofolio, dan ikut kompetisi"],
  reach: ["Media sosial GDGoC IPB", "Komunitas dan organisasi mahasiswa", "Perguruan tinggi dan sekolah", "Media partner", "Student ambassador", "Iklan digital"],
} as const;

/** The chapter's Instagram over the 90 days the proposals report, and its community. */
export const partnerInsights = {
  views: { value: "714.023", label: "Total views Instagram" },
  stats: [
    { value: "119.327", label: "Viewers", note: "Naik 1.078,4%", color: "red" },
    { value: "10.600+", label: "Pengikut Instagram", note: "Naik 216%", color: "green" },
    { value: "4.000+", label: "Anggota komunitas", note: null, color: "ink" },
  ],
  youngShare: { value: "86,8%", label: "pengikut Instagram berusia 18–34 tahun" },
  /** Shares of followers by age, in percent. */
  ages: [
    { label: "13–17 tahun", share: 4.1 },
    { label: "18–24 tahun", share: 58.3 },
    { label: "25–34 tahun", share: 28.5 },
    { label: "35 tahun ke atas", share: 9.1 },
  ],
  genders: [
    { label: "Laki-laki", share: 60.9 },
    { label: "Perempuan", share: 39.1 },
  ],
  growth: { value: "+5.036", label: "pengikut bersih dalam 90 hari" },
  /** Views by kind of post. */
  views90: [
    { label: "Instagram Feed", views: 505_000 },
    { label: "Instagram Stories", views: 127_000 },
    { label: "Instagram Reels", views: 39_000 },
  ],
} as const;

export const sponsorReasons = [
  { title: "Brand awareness", text: "Dikenal mahasiswa dan pelajar di berbagai daerah Indonesia." },
  { title: "Product promotion", text: "Promosi produk lewat media sosial dan rangkaian acara." },
  { title: "Employer branding", text: "Perkenalkan perusahaan dan peluang karier." },
  { title: "Talent recruitment", text: "Kenali calon talenta lewat karya peserta." },
] as const;

/** The four sponsorship packages, cheapest first; `highlights` are what each card lists. */
export const sponsorPackages = [
  { name: "Hacker", tier: "Bronze", price: 2_000_000, value: 2_450_000, highlights: ["Logo M", "Video 30 detik", "Penyebutan MC 1x"] },
  { name: "Hipster", tier: "Silver", price: 4_000_000, value: 4_100_000, highlights: ["Logo L", "Video 30 detik", "Penyebutan MC 2x"] },
  { name: "Hustler", tier: "Gold", price: 6_000_000, value: 8_000_000, highlights: ["Logo XL", "Video 60 detik", "Penyebutan MC 3x"] },
  { name: "Pioneer", tier: "Platinum", price: 8_000_000, value: 10_200_000, highlights: ["Logo XXL", "Video 120 detik", "Penyebutan MC 4x"] },
] as const;

/** A cell of a comparison: included, not included, or a value such as "2x". */
export type PartnerCell = true | false | string;
export type PartnerRow = { label: string; cells: readonly PartnerCell[] };
export type PartnerGroup = { name: string; rows: readonly PartnerRow[] };

/** The sponsorship packages compared benefit by benefit, one cell per package in `sponsorPackages`' order. */
export const sponsorComparison: readonly PartnerGroup[] = [
  { name: "Brand placement", rows: [
    { label: "Logo pada feed dan video", cells: [true, true, true, true] },
    { label: "Logo pada materi acara", cells: [true, true, true, true] },
    { label: "Logo pada guidebook", cells: [true, true, true, true] },
    { label: "Ukuran logo", cells: ["M", "L", "XL", "XXL"] },
    { label: "Logo pada e-certificate", cells: [false, false, true, true] },
    { label: "Tag akun sponsor pada caption", cells: [false, false, true, true] },
  ] },
  { name: "Promotional exposure", rows: [
    { label: "Durasi video promosi", cells: ["30 detik", "30 detik", "60 detik", "120 detik"] },
    { label: "Pemutaran video promosi", cells: ["1x", "2x", "2x", "2x"] },
    { label: "Penyebutan sponsor oleh MC", cells: ["1x", "2x", "3x", "4x"] },
    { label: "Durasi promosi oleh MC", cells: ["30 detik", "1 menit", "5 menit", "10 menit"] },
    { label: "Publikasi Instagram Story", cells: ["1x", "2x", "3x", "5x"] },
    { label: "Pembuatan konten promosi", cells: [false, false, true, true] },
  ] },
  { name: "Brand activation", rows: [
    { label: "Akses materi showcase", cells: [false, false, true, true] },
    { label: "Prioritas aktivasi brand", cells: [false, false, true, true] },
  ] },
  { name: "Reporting", rows: [
    { label: "Laporan kerja sama", cells: [true, true, true, true] },
  ] },
  { name: "Early partnership", rows: [
    { label: "Konten carousel kolaboratif", cells: [false, "3 konten", "3 konten", "6 konten"] },
  ] },
];

export const otherPartnerships = [
  { name: "Prize Partner", text: "Hadiah bagi pemenang.", color: "blue" },
  { name: "Technology Partner", text: "Software, API, cloud credits, atau platform.", color: "red" },
  { name: "Knowledge Partner", text: "Juri, mentor, atau pembicara.", color: "green" },
  { name: "Talent Partner", text: "Karier, magang, dan pengembangan talenta.", color: "yellow" },
  { name: "In-Kind Partner", text: "Produk, jasa, merchandise, atau fasilitas.", color: "ink" },
] as const;

/** The three media partner packages, all barter, with who each is for. */
export const mediaPackages = [
  { name: "Standard", for: "Media kampus, organisasi, akun informasi acara lokal, dan komunitas", color: "blue" },
  { name: "Premium", for: "Portal berita, majalah digital, serta media kreatif dan teknologi", color: "green" },
  { name: "Exclusive", for: "Media nasional, media lokal besar, dan portal teknologi dengan tim liputan", color: "yellow" },
] as const;

/** What each side gives, one cell per package in `mediaPackages`' order. */
export const mediaComparison: readonly PartnerGroup[] = [
  { name: "Kontribusi media partner", rows: [
    { label: "Post feed Instagram/TikTok", cells: ["1x", "2x", "3x"] },
    { label: "Instagram Story", cells: ["2x", "4x", "6x"] },
    { label: "Artikel atau press release", cells: [false, "1x", "2x"] },
    { label: "Broadcast message", cells: ["1x", "1x", false] },
    { label: "Featured event pada Instagram Highlight atau website", cells: [false, false, true] },
    { label: "Liputan langsung saat acara", cells: [false, false, true] },
  ] },
  { name: "Benefit untuk media partner", rows: [
    { label: "Logo pada poster digital", cells: [true, true, true] },
    { label: "Logo pada backdrop atau banner acara", cells: [true, true, true] },
    { label: "Logo pada materi cetak lainnya", cells: [false, true, true] },
    { label: "Tag atau mention pada postingan utama", cells: [true, false, false] },
    { label: "Penyebutan oleh MC", cells: ["1x", "2x", "4x"] },
    { label: "Penayangan video promosi", cells: [false, "2x", "4x"] },
    { label: "Durasi video promosi", cells: [false, "30–60 detik", "Maks. 60 detik"] },
    { label: "Instagram Story khusus ucapan terima kasih", cells: [false, true, false] },
    { label: "Logo ukuran utama pada posisi teratas materi promosi", cells: [false, false, true] },
    { label: "Akses eksklusif wawancara pembicara utama", cells: [false, false, true] },
    { label: "Logo pada ID card panitia dan pengisi acara", cells: [false, false, true] },
  ] },
];

/** How each media partner contribution is carried out, per package. */
export const mediaExecution: readonly PartnerRow[] = [
  { label: "Post feed", cells: ["Poster atau teaser acara", "1 collaborator post atau Reels + 1 carousel informasi acara", "Selama periode kampanye"] },
  { label: "Instagram Story", cells: ["H-7 dan H-1 acara", "Countdown, informasi acara, reminder hari-H", "Selama periode kampanye"] },
  { label: "Artikel / press release", cells: [false, "Website atau portal berita", "Press release sebelum acara + liputan setelah acara"] },
  { label: "Broadcast message", cells: ["Grup atau komunitas internal", "Pembaca atau subscribers", false] },
  { label: "Featured event", cells: [false, false, "Instagram Highlight atau banner website"] },
  { label: "Liputan langsung", cells: [false, false, "Dokumentasi atau wawancara saat acara"] },
  { label: "Video promosi media partner", cells: [false, "2x saat jeda acara", "4x sebelum sesi atau pembicara utama"] },
  { label: "Penyebutan oleh MC", cells: ["1x", "2x", "4x, sesi pembukaan dan penutupan"] },
];

export const mediaTerms = [
  "Skema standar media partner Tech League 2027.",
  "Barter, tanpa pembayaran tunai.",
  "Kontribusi dan benefit dapat disesuaikan sesuai kesepakatan.",
  "Jadwal dan materi publikasi dikoordinasikan sebelum pelaksanaan.",
  "Video LED/videotron, liputan, wawancara, dan logo pada materi fisik menyesuaikan fasilitas acara.",
  "Kerja sama di luar paket dapat didiskusikan melalui contact person.",
] as const;

/** The partnership team's contact, as both proposals close. */
export const partnerContact = {
  team: "Partnership Team — Tech League 2027",
  person: "Annas",
  whatsapp: { label: "+62 821-1082-6459", href: "https://wa.me/6282110826459" },
} as const;
