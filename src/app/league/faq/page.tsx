import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { LeagueQuestions } from "@/components/league/content";
import { LeagueFooter } from "@/components/league/footer";
import { LeagueHeader } from "@/components/league/header";
import { LeaguePageFrame } from "@/components/league/page-frame";
import { breadcrumbJsonLd } from "@/lib/breadcrumb";
import { faqJsonLd } from "gdgoc-api/packages/shared/src/lib/faq";
import { techLeagueFaq } from "gdgoc-api/packages/shared/src/lib/league-faq";
import { leaguePageMetadata, leaguePageUrl } from "@/lib/league-pages";
import { techLeague } from "gdgoc-api/packages/shared/src/lib/tech-league";

/** Every question of the league by topic, with their `FAQPage` data (#512, #548); the home shows the most asked. */
export const metadata: Metadata = leaguePageMetadata("/faq", "Tanya Jawab", "Temukan jawaban tentang syarat peserta, pembentukan tim, biaya, dan pengumpulan karya. Buka panduan untuk tiap kategori Tech League.", "faq");

export default function LeagueFaqPage() {
  return <>
    <JsonLd data={faqJsonLd(techLeagueFaq)} />
    <JsonLd data={breadcrumbJsonLd([{ name: "Tech League", path: techLeague.url }, { name: "Tanya jawab", path: leaguePageUrl("/faq") }])} />
    <a className="skip-link" href="#main">Lewati ke konten</a>
    <LeaguePageFrame>
      <LeagueHeader />
      <main id="main" className="league-ask-page section-width">
        <LeagueQuestions />
      </main>
    </LeaguePageFrame>
    <LeagueFooter />
  </>;
}
