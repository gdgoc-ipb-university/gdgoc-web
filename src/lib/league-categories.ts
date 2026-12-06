import { leagueHref } from "./league";
import type { techLeague } from "./tech-league";

export type LeagueCategoryName = (typeof techLeague.categories)[number];

/** Who may enter, the guidebooks' rule (Program & Development); chapter membership is not part of it. */
export const leagueEntrants = "siswa aktif SMA/SMK sederajat dan mahasiswa aktif D3, D4, atau S1 di Indonesia";

/**
 * What each category of the competition is and what a team hands in, as the Sponsorship and Media Partner proposals of
 * 5 December 2026 state them (Partnership, with Program & Development's categories). Each has a page of its own at
 * `/kategori/<slug>` (#549); `number` is its place in the proposals. The order is `techLeague.categories`.
 */
export const leagueCategories = [
  {
    slug: "software-development",
    number: "01",
    name: "Software Development",
    summary: "Aplikasi atau perangkat lunak untuk menyelesaikan masalah di sekitar.",
    description: "Kompetisi pengembangan aplikasi atau perangkat lunak untuk menyelesaikan permasalahan nyata.",
    deliverables: ["Prototipe fungsional", "Dokumentasi teknis", "Hasil pengujian"],
  },
  {
    slug: "ui-ux-design",
    number: "02",
    name: "UI/UX Design",
    summary: "Antarmuka dan pengalaman pengguna berbasis riset.",
    description: "Kompetisi perancangan antarmuka dan pengalaman pengguna berdasarkan riset serta kebutuhan pengguna.",
    deliverables: ["Riset pengguna", "Desain antarmuka", "Prototipe interaktif", "Hasil pengujian"],
  },
  {
    slug: "business-plan",
    number: "03",
    name: "Business Plan",
    summary: "Rencana bisnis berbasis teknologi dan AI untuk kebutuhan pasar.",
    description: "Kompetisi penyusunan rencana bisnis yang memanfaatkan teknologi dan AI untuk menjawab kebutuhan pasar.",
    deliverables: ["Proposal bisnis", "Analisis pasar", "Model bisnis", "Proyeksi keuangan"],
  },
] as const satisfies readonly { slug: string; number: string; name: LeagueCategoryName; summary: string; description: string; deliverables: readonly string[] }[];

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
