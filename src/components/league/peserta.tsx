"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useConvexAuth, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { LoadingPanel } from "@/components/appreciation/shared";
import { useNow } from "@/components/dashboard/shared";
import { Arrow } from "@/components/icons";
import { leagueHref, mainHref } from "@/lib/league";
import { pesertaSectionAt, pesertaSections } from "@/lib/league-peserta";
import { invitePath } from "@/lib/league-team";
import { teamRegistrationState } from "@/lib/tech-league";
import { PixelIcon } from "../pixel-icons";
import { LeagueTeamHome } from "./home";
import { SignOut } from "./sign-out";

type Mine = Extract<FunctionReturnType<typeof api.league.mine>, { eligible: true }>;
type Peserta = { mine: Mine; forming: ReturnType<typeof teamRegistrationState> };

const PesertaContext = createContext<Peserta | null>(null);

/** The participant and whether teams can form now, for a section inside `PesertaShell`. */
export function usePeserta() {
  const peserta = useContext(PesertaContext);
  if (!peserta) throw new Error("usePeserta is for Dashboard Peserta's sections");
  return peserta;
}

/**
 * Dashboard Peserta (#512): the participant's pages on the league host, behind a small menu, as Program & Development's
 * guidebooks name them. It reads `league.mine` once for every section and follows this browser's clock each minute,
 * as Daftar did. Signing in and the participant profile stay on Daftar, so anyone without both continues there. The
 * link to the chapter's member dashboard says whose it is, and shows only to members.
 */
export function PesertaShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const at = pesertaSectionAt(usePathname());
  const current = pesertaSections.find((section) => section.key === at);
  const { isLoading, isAuthenticated } = useConvexAuth();
  const mine = useQuery(api.league.mine, isAuthenticated ? {} : "skip");
  const forming = teamRegistrationState(useNow(), mine?.eligible === true && mine.openEarly);
  const waiting = isLoading || (isAuthenticated && mine === undefined);
  const participant = !waiting && mine?.eligible ? mine : null;
  useEffect(() => { if (!waiting && !participant) router.replace(leagueHref("/daftar")); }, [waiting, participant, router]);

  if (waiting) return <LoadingPanel label="Menghubungkan akunmu…" />;
  if (!participant) return <p className="app-panel" role="status">Dashboard Peserta terbuka setelah kamu masuk dan melengkapi profil peserta. <a href={leagueHref("/daftar")}>Buka Daftar</a></p>;
  return <PesertaContext.Provider value={{ mine: participant, forming }}>
    <header className="league-member">
      <h1>Dashboard Peserta</h1>
      <p className="league-lead">Halo, {participant.profile.fullName.split(/\s+/)[0]}.{current && ` ${current.lead}`}</p>
    </header>
    <nav className="league-peserta-menu" aria-label="Menu Dashboard Peserta">
      <ul>{pesertaSections.map((section) => <li key={section.key}>
        <Link href={leagueHref(section.path)} aria-current={section === current ? "page" : undefined}><PixelIcon name={section.icon} size={20} /><span>{section.label}</span></Link>
      </li>)}</ul>
    </nav>
    {children}
    <div className="league-actions">
      <a className="text-button" href={leagueHref("/jadwal")}>Lihat jadwal <Arrow /></a>
      {participant.member && <a className="text-button" href={mainHref("/dashboard")}>Dashboard member GDGoC IPB <Arrow /></a>}
      <SignOut />
    </div>
  </PesertaContext.Provider>;
}

/** Status Tim: the next step, the profile and the team. A code typed here opens its invite on Daftar, where invites live. */
export function PesertaStatus() {
  const { mine, forming } = usePeserta();
  const router = useRouter();
  return <LeagueTeamHome mine={mine} forming={forming} section="status" onInvite={(code) => { if (code) router.push(leagueHref(invitePath(encodeURIComponent(code)))); }} />;
}

/** Pendaftaran: "Daftar", the pay step, then "Terdaftar" with the receipt. */
export function PesertaRegistration() {
  const { mine, forming } = usePeserta();
  return <LeagueTeamHome mine={mine} forming={forming} section="pendaftaran" onInvite={() => {}} />;
}
