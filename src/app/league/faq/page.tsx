import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { LeagueQuestions, techLeagueFaq } from "@/components/league/content";
import { LeagueHeader } from "@/components/league/header";
import { LeagueOpening } from "@/components/league/opening";
import { LeaguePageFrame } from "@/components/league/page-frame";
import { LeaguePortal } from "@/components/league/portal";
import { breadcrumbJsonLd } from "@/lib/breadcrumb";
import { faqJsonLd } from "@/lib/faq";
import { leagueArt } from "@/lib/league-art";
import { leaguePageMetadata, leaguePageUrl } from "@/lib/league-pages";
import { techLeague } from "@/lib/tech-league";

/** The league's questions with their `FAQPage` data (#512), which the landing carried until the redesign. */
export const metadata: Metadata = leaguePageMetadata("/faq", "Tanya jawab Tech League", "Siapa yang bisa ikut Tech League GDGoC IPB, cara mendaftar dan bergabung ke tim, dan di mana aturan lengkapnya.");

export default function LeagueFaqPage() {
  return <>
    <JsonLd data={faqJsonLd(techLeagueFaq)} />
    <JsonLd data={breadcrumbJsonLd([{ name: "Tech League", path: techLeague.url }, { name: "Tanya jawab", path: leaguePageUrl("/faq") }])} />
    <a className="skip-link" href="#main">Lewati ke konten</a>
    <LeaguePageFrame>
      <LeagueHeader />
      <main id="main" className="league-detail">
        <LeagueOpening title="Tanya jawab" line="Yang paling sering ditanyakan sebelum mendaftar." art={leagueArt.gogoDetective} />
        <div className="league-detail-body">
          <LeagueQuestions />
        </div>
      </main>
    </LeaguePageFrame>
    <LeaguePortal from="/faq" />
  </>;
}
