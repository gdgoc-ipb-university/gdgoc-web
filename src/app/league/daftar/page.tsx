import type { Metadata } from "next";
import { LeagueRegistration } from "@/components/league/daftar";
import { LeagueFooter } from "@/components/league/footer";
import { LeagueHeader } from "@/components/league/header";
import { LeagueMaintenance, LeagueMaintenanceNotice } from "@/components/league/maintenance";
import { MemberProvider } from "@/components/member-provider";
import "../../dashboard/apresiasi.css";

export const metadata: Metadata = { title: "Daftar Tech League", robots: { index: false, follow: true } };

export default function LeagueRegistrationPage() {
  return <>
    <LeagueHeader />
    <main id="main" className="appreciation-page league-daftar section-width">
      <MemberProvider><LeagueMaintenanceNotice /><LeagueRegistration /><LeagueMaintenance /></MemberProvider>
    </main>
    <LeagueFooter />
  </>;
}
