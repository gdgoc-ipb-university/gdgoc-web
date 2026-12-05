import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LeagueFooter } from "@/components/league/footer";
import { LeagueHeader } from "@/components/league/header";
import { PesertaShell } from "@/components/league/peserta";
import { MemberProvider } from "@/components/member-provider";
import "../../dashboard/apresiasi.css";

/** Dashboard Peserta (#512): signed-in pages, so none is indexed. Each section is a page under this folder. */
export const metadata: Metadata = { title: "Dashboard Peserta Tech League", robots: { index: false, follow: true } };

export default function PesertaLayout({ children }: { children: ReactNode }) {
  return <>
    <a className="skip-link" href="#main">Lewati ke konten</a>
    <LeagueHeader />
    <main id="main" className="appreciation-page league-daftar league-peserta section-width">
      <MemberProvider><PesertaShell>{children}</PesertaShell></MemberProvider>
    </main>
    <LeagueFooter />
  </>;
}
