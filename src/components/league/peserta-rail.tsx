"use client";

import Link from "next/link";
import type { Answer, api } from "@/lib/backend/api";
import { useNow } from "@/components/dashboard/shared";
import { pesertaHref } from "@/lib/league-peserta";
import { countdownLabel, wibLabel } from "gdgoc-api/packages/shared/src/lib/league-time";
import { guidebookFor } from "gdgoc-api/packages/shared/src/lib/league-guidebook";
import { formatInviteCode } from "gdgoc-api/packages/shared/src/lib/league-team";
import type { teamRegistrationState } from "gdgoc-api/packages/shared/src/lib/tech-league";
import { PixelIcon } from "@/components/pixel-icons";
import { leagueArt } from "@/lib/league-art";
import { teamHome, type Next } from "./home";
import { GuidebookLinks } from "./links";
import { PassPerforation } from "./peserta-pass-art";
import { PixelArt } from "./pixel-art";

type Mine = Extract<Answer<typeof api.league.mine>, { eligible: true }>;

/** Where the next action is done: its own section, or its step on Status Tim. */
function nextHref(step: Next["step"]) {
  return step === "pendaftaran" || step === "dokumen" || step === "karya" ? pesertaHref(step) : `${pesertaHref("status")}#league-step-${step}`;
}

/**
 * What the pass prints under the lockup (#512): the team as a badge (its name, its category, and the invite code for
 * the captain or the captain's name for a teammate, since only the captain gets the code), then the next action as a
 * ticket stub with a perforated edge, its deadline in WIB and the time left. The next action is Status Tim's "Langkah
 * berikutnya", from the same `teamHome`, and leads to where it is done. It follows this browser's clock each minute.
 */
export function PesertaRailTeam({ mine, forming }: { mine: Mine; forming: ReturnType<typeof teamRegistrationState> }) {
  const now = useNow();
  const { team, next } = teamHome(mine, forming, now);
  const captain = team?.members.find((member) => member.captain);
  const left = next.at ? countdownLabel(next.at, now) : null;
  return <div className="peserta-rail-team">
    <div className="peserta-team">
      <span className="peserta-team-icon" aria-hidden="true"><PixelIcon name="users" size={20} /></span>
      {team ? <div>
        <p className="peserta-team-name">{team.name}</p>
        <p className="peserta-team-track">{team.trackName}</p>
      </div> : <p className="peserta-team-track">Kamu belum punya tim.</p>}
      {team?.inviteCode ? <p className="peserta-team-code">Kode undangan <strong>{formatInviteCode(team.inviteCode)}</strong></p>
        : team && captain && <p className="peserta-team-line">Kapten <strong>{captain.you ? "kamu" : captain.name}</strong></p>}
      {/* The guidebook of the team's category (#512): its links once set, or when it comes. */}
      {team && <p className="peserta-team-line peserta-team-guidebook"><GuidebookLinks url={guidebookFor(team.track)} name={team.trackName} /></p>}
    </div>
    <Link className="peserta-stub" href={nextHref(next.step)}>
      <PassPerforation />
      <span className="peserta-stub-body">
        <PixelArt art={leagueArt.objectHourglass} className="peserta-stub-art" priority />
        <span className="peserta-stub-text">
          <span className="peserta-stub-title">{next.title}</span>
          {left && <span className="peserta-stub-left">{left}</span>}
          {next.at && <span className="peserta-stub-when">{next.opens ? "Dibuka" : "Sebelum"} {wibLabel(next.at)}</span>}
        </span>
      </span>
      <PassPerforation />
    </Link>
  </div>;
}

/** The same place while the account is read: quiet bars, so the rail keeps its shape. */
export function PesertaRailTeamWaiting() {
  return <div className="peserta-rail-team" aria-hidden="true">
    <div className="peserta-team"><span className="peserta-team-icon" /><div><span className="peserta-skeleton" /><span className="peserta-skeleton peserta-skeleton-short" /></div></div>
  </div>;
}
