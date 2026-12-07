import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LeagueFooter } from "@/components/league/footer";
import { LeagueMaintenance } from "@/components/league/maintenance";
import { PesertaShell } from "@/components/league/peserta";
import { MemberProvider } from "@/components/member-provider";
import "../../dashboard/apresiasi.css";
import "./peserta.css";

/**
 * Dashboard Peserta (#512): signed-in pages, so none is indexed. Each section is a page under this folder. The pages
 * leave the league's public header off, as the member dashboard leaves the site's: the frame has its own.
 */
export const metadata: Metadata = { title: "Dashboard Peserta Tech League", robots: { index: false, follow: true } };

export default function PesertaLayout({ children }: { children: ReactNode }) {
  return <MemberProvider><PesertaShell footer={<LeagueFooter />}>{children}</PesertaShell><LeagueMaintenance /></MemberProvider>;
}
