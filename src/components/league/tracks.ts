import type { PixelIconName } from "@/components/pixel-icons";
import { leagueArt, type LeagueArt } from "@/lib/league-art";
import type { techLeague } from "gdgoc-api/packages/shared/src/lib/tech-league";

/**
 * Each track's icon and colour, fixed across seasons (PRD section 9): blue, yellow under dark ink, and green. `scene`
 * is its illustration on the home (#512), with the one line that describes it.
 */
export const trackLooks: Record<(typeof techLeague.categories)[number], { icon: PixelIconName; color: "blue" | "yellow" | "green"; scene: LeagueArt; alt: string }> = {
  "Software Development": { icon: "code", color: "blue", scene: leagueArt.sceneSoftware, alt: "Dua peserta bekerja sama: satu menulis kode di laptop, satu lagi menunjukkan aplikasinya berhasil berjalan di ponsel." },
  "UI/UX Design": { icon: "brush", color: "yellow", scene: leagueArt.sceneUiux, alt: "Seorang desainer mengubah wireframe menjadi tampilan aplikasi yang jadi di layar besar." },
  "Business Plan": { icon: "notebook", color: "green", scene: leagueArt.sceneBusiness, alt: "Seorang peserta mempresentasikan rencana usaha dengan grafik pertumbuhan kepada pendengar." },
};
