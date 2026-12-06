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

/** The partnership team's contact, as both proposals close. */
export const partnerContact = {
  team: "Partnership Team — Tech League 2027",
  person: "Annas",
  whatsapp: { label: "+62 821-1082-6459", href: "https://wa.me/6282110826459" },
} as const;
