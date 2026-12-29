"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useBackendAuth, useQuery } from "@/lib/backend/hooks";
import { api, type Answer } from "@/lib/backend/api";
import { useNow } from "@/components/dashboard/shared";
import { leagueHref } from "gdgoc-api/packages/shared/src/lib/league";
import { pesertaSectionAt, pesertaSections } from "@/lib/league-peserta";
import { invitePath } from "gdgoc-api/packages/shared/src/lib/league-team";
import { teamRegistrationState } from "gdgoc-api/packages/shared/src/lib/tech-league";
import { LeagueTeamHome } from "./home";
import { LeagueMaintenanceNotice } from "./maintenance";
import { PesertaSkyline, PesertaWaiting } from "./peserta-art";
import { PesertaDiscord } from "./peserta-discord";
import { PesertaFrame } from "./peserta-frame";
import { PesertaRailTeam, PesertaRailTeamWaiting } from "./peserta-rail";

type Mine = Extract<Answer<typeof api.league.mine>, { eligible: true }>;
type Peserta = { mine: Mine; forming: ReturnType<typeof teamRegistrationState> };

const PesertaContext = createContext<Peserta | null>(null);

/** The participant and whether teams can form now, for a section inside `PesertaShell`. */
export function usePeserta() {
  const peserta = useContext(PesertaContext);
  if (!peserta) throw new Error("usePeserta is for Dashboard Peserta's sections");
  return peserta;
}

/**
 * Dashboard Peserta (#512): the participant's pages on the league host, in the frame of `PesertaFrame`, as Program &
 * Development's guidebooks name them. It reads `league.mine` once for every section and follows this browser's clock
 * each minute, as Daftar did. The frame shows at once, with a quiet place holder for the section while the account is
 * read. Signing in and the participant profile stay on Daftar, so anyone without both continues there. `footer` is
 * the league's footer, at the foot of the content column.
 */
export function PesertaShell({ footer, children }: { footer?: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const at = pesertaSectionAt(usePathname());
  const current = pesertaSections.find((section) => section.key === at);
  const { isLoading, isAuthenticated } = useBackendAuth();
  const mine = useQuery(api.league.mine, isAuthenticated ? {} : "skip");
  const forming = teamRegistrationState(useNow(), mine?.eligible === true && mine.openEarly);
  const waiting = isLoading || (isAuthenticated && mine === undefined);
  const participant = !waiting && mine?.eligible ? mine : null;
  useEffect(() => { if (!waiting && !participant) router.replace(leagueHref("/daftar")); }, [waiting, participant, router]);

  const account = participant ? { name: participant.profile.fullName, role: participant.team ? participant.team.captain ? "Kapten" as const : "Anggota" as const : null, member: participant.member } : null;
  // One tree for every state, so the frame stays mounted from loading to the section (the pass swings in only once).
  return <PesertaContext.Provider value={participant && { mine: participant, forming }}>
    <PesertaFrame current={at} sections={waiting || Boolean(participant)} account={waiting ? "loading" : account}
      team={waiting ? <PesertaRailTeamWaiting /> : participant && <PesertaRailTeam mine={participant} forming={forming} />} footer={footer}>
      {waiting ? <>
        <div className="peserta-greeting peserta-greeting-waiting" aria-hidden="true"><span className="peserta-skeleton" /><span className="peserta-skeleton peserta-skeleton-short" /></div>
        <PesertaWaiting label="Menghubungkan akunmu…" />
      </> : participant ? <>
        <header className="peserta-greeting">
          <div><h1>Halo, {participant.profile.fullName.split(/\s+/)[0]}.</h1>{current && <p className="league-lead">{current.lead}</p>}</div>
          <PesertaSkyline />
        </header>
        <LeagueMaintenanceNotice />
        {children}
      </> : <p className="app-panel" role="status">Dashboard Peserta terbuka setelah kamu masuk dan melengkapi profil peserta. <a href={leagueHref("/daftar")}>Buka Daftar</a></p>}
    </PesertaFrame>
  </PesertaContext.Provider>;
}

/**
 * Status Tim: the next step, the profile and the team, then Discord (#630). A code typed here opens its invite on Daftar,
 * where invites live. A withdrawn team has no category channels.
 */
export function PesertaStatus() {
  const { mine, forming } = usePeserta();
  const router = useRouter();
  return <>
    <LeagueTeamHome mine={mine} forming={forming} section="status" onInvite={(code) => { if (code) router.push(leagueHref(invitePath(encodeURIComponent(code)))); }} />
    <PesertaDiscord trackName={mine.team && !mine.team.withdrawnAt ? mine.team.trackName : null} />
  </>;
}

/** Pendaftaran: "Daftar", the pay step, then "Terdaftar" with the receipt. */
export function PesertaRegistration() {
  const { mine, forming } = usePeserta();
  return <LeagueTeamHome mine={mine} forming={forming} section="pendaftaran" onInvite={() => {}} />;
}
