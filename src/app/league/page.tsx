import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { LeagueHeader } from "@/components/league/header";
import { LeagueLanding } from "@/components/league/landing";
import { MovedAnchors } from "@/components/league/moved-anchors";
import { LeaguePageFrame } from "@/components/league/page-frame";
import { LeaguePortal } from "@/components/league/portal";
import { LeagueWaveBreak, LeagueWaveEnds } from "@/components/league/wave-break";
import { breadcrumbJsonLd } from "@/lib/breadcrumb";
import { leagueHref } from "gdgoc-api/packages/shared/src/lib/league";
import { renderTime } from "gdgoc-api/packages/shared/src/lib/league-time";
import { leagueHomeMetadata } from "@/lib/metadata";
import { leagueEvent } from "@/lib/league-pages";
import { techLeague } from "gdgoc-api/packages/shared/src/lib/tech-league";

/**
 * Tech League's home, served at the league host's root by src/proxy.ts (#179). Where the league has no host yet it is
 * previewed at /league on the main host, and kept out of search there. It reads as one page down to the questions, then
 * the portal leads to Daftar (#548); the full timeline and every question are on /jadwal and /faq.
 */
export const metadata: Metadata = leagueHomeMetadata();

// The registration status depends on the date, so the page is rebuilt at most hourly instead of once at deploy.
export const revalidate = 3600;

export default function LeaguePage() {
  return <>
    <JsonLd data={leagueEvent()} />
    <JsonLd data={breadcrumbJsonLd([{ name: "Program", path: "/program" }, { name: "Tech League", path: techLeague.url }])} />
    <MovedAnchors />
    <a className="skip-link" href="#main">Lewati ke konten</a>
    <LeaguePageFrame>
      <LeagueHeader />
      <main id="main" className="league-home">
        {/* A wave's last day, then the break before the next (#825). */}
        <LeagueWaveEnds renderedAt={renderTime()} href={leagueHref("/daftar")} action="Daftar sekarang" />
        <LeagueLanding />
      </main>
    </LeaguePageFrame>
    <LeaguePortal />
    <LeagueWaveBreak />
  </>;
}
