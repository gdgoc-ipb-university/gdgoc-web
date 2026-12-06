import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { LeagueFooter } from "@/components/league/footer";
import { LeagueHeader } from "@/components/league/header";
import { LeaguePageFrame } from "@/components/league/page-frame";
import { LeaguePartnerPage } from "@/components/league/partner";
import { MediaPackages, SponsorPackages } from "@/components/league/partner-packages";
import { breadcrumbJsonLd } from "@/lib/breadcrumb";
import { partnerContact } from "@/lib/league-partner";
import { leaguePageMetadata, leaguePageUrl } from "@/lib/league-pages";
import { organizationId, siteUrl } from "@/lib/site";
import { techLeague } from "@/lib/tech-league";

/** Partner and sponsor (#550): the two proposals as a page search engines read, with both PDFs to download. */
export const metadata: Metadata = leaguePageMetadata("/partner", "Partner & Sponsor Tech League", "Jadi sponsor atau media partner Tech League GDGoC IPB 2027: kompetisi nasional teknologi, desain, dan bisnis. Paket sponsorship dan media partner, audiens, dan proposal PDF.");

export default function LeaguePartner() {
  const url = leaguePageUrl("/partner");
  // The chapter, with the partnership team as a contact point for this page's offers.
  const organization = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": organizationId,
    name: "GDGoC IPB University",
    url: `${siteUrl}/`,
    contactPoint: { "@type": "ContactPoint", contactType: "partnership", name: partnerContact.team, telephone: "+62-821-1082-6459", url, availableLanguage: ["id", "en"] },
  };
  return <>
    <JsonLd data={organization} />
    <JsonLd data={breadcrumbJsonLd([{ name: "Tech League", path: techLeague.url }, { name: "Partner & Sponsor", path: url }])} />
    <a className="skip-link" href="#main">Lewati ke konten</a>
    <LeaguePageFrame>
      <LeagueHeader />
      <main id="main" className="league-partner"><LeaguePartnerPage packages={<><SponsorPackages /><MediaPackages /></>} /></main>
    </LeaguePageFrame>
    <LeagueFooter />
  </>;
}
