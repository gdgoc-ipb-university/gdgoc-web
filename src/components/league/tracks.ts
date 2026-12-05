import type { PixelIconName } from "@/components/pixel-icons";
import { leagueArt, type LeagueArt } from "@/lib/league-art";
import type { techLeague } from "@/lib/tech-league";

/**
 * Each track's icon and colour, fixed across seasons (PRD section 9): blue, yellow under dark ink, and green. `scene`
 * is its illustration on the home (#512), with the one line that describes it.
 */
export const trackLooks: Record<(typeof techLeague.categories)[number], { icon: PixelIconName; color: "blue" | "yellow" | "green"; scene: LeagueArt; alt: string }> = {
  "Software Development": { icon: "code", color: "blue", scene: leagueArt.sceneSoftware, alt: "Dua peserta mengapit monitor besar yang menampilkan kode." },
  "UI/UX Design": { icon: "brush", color: "yellow", scene: leagueArt.sceneUiux, alt: "Rancangan layar ponsel di samping jendela desain, pensil, dan palet warna." },
  "Business Plan": { icon: "notebook", color: "green", scene: leagueArt.sceneBusiness, alt: "Seorang peserta mempresentasikan rencana di layar besar kepada penonton." },
};
