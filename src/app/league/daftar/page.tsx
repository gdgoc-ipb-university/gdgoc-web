import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { LeagueRegistration } from "@/components/league/daftar";
import { LeagueFooter } from "@/components/league/footer";
import { LeagueHeader } from "@/components/league/header";
import { LeagueMaintenance, LeagueMaintenanceNotice } from "@/components/league/maintenance";
import { MemberProvider } from "@/components/member-provider";
import "../../dashboard/apresiasi.css";

export const metadata: Metadata = privateMetadata("league", "Daftar", "Mulai pendaftaran Tech League dengan membuat tim atau bergabung dengan tim yang sudah ada.");

export default function LeagueRegistrationPage() {
  return <>
    <LeagueHeader />
    <main id="main" className="appreciation-page league-daftar section-width">
      <MemberProvider><LeagueMaintenanceNotice /><LeagueRegistration /><LeagueMaintenance /></MemberProvider>
    </main>
    <LeagueFooter />
  </>;
}
