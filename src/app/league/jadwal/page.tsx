import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { LeagueSchedule } from "@/components/league/content";
import { LeagueFooter } from "@/components/league/footer";
import { LeagueHeader } from "@/components/league/header";
import { LeagueOpening } from "@/components/league/opening";
import { LeaguePageFrame } from "@/components/league/page-frame";
import { breadcrumbJsonLd } from "@/lib/breadcrumb";
import { leagueArt } from "@/lib/league-art";
import { leaguePageMetadata, leaguePageUrl } from "@/lib/league-pages";
import { techLeague } from "gdgoc-api/packages/shared/src/lib/tech-league";

/** The league's full timeline by phase and its price per wave (#512), which the landing carried until the redesign. */
export const metadata: Metadata = leaguePageMetadata("/jadwal", "Jadwal", "Lihat tahapan Tech League dari pendaftaran hingga pengumuman pemenang, tenggat pengumpulan karya, dan biaya tiap gelombang.", "jadwal");

// The current wave depends on the date, so the page is rebuilt at most hourly.
export const revalidate = 3600;

export default function LeagueSchedulePage() {
  return <>
    <JsonLd data={breadcrumbJsonLd([{ name: "Tech League", path: techLeague.url }, { name: "Jadwal dan biaya", path: leaguePageUrl("/jadwal") }])} />
    <a className="skip-link" href="#main">Lewati ke konten</a>
    <LeaguePageFrame>
      <LeagueHeader />
      <main id="main" className="league-detail section-width">
        <LeagueOpening title="Jadwal dan biaya" line="Semua tanggal dari registrasi sampai awarding, dan biaya pendaftaran per tim." art={leagueArt.sceneCalendar} />
        <LeagueSchedule />
      </main>
    </LeaguePageFrame>
    <LeagueFooter />
  </>;
}
