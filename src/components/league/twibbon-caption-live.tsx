"use client";

import { useBackendAuth, useQuery } from "@/lib/backend/hooks";
import { api } from "@/lib/backend/api";
import { MemberProvider } from "@/components/member-provider";
import { TwibbonCaption } from "@/components/twibbon/twibbon-maker";
import { leagueTwibbonCaption, twibbonAboutOf } from "@/lib/league-twibbon";

/** The twibbon caption for a signed-in visitor (#654), loaded on demand by `LeagueTwibbonCaption`. */
export default function SignedInCaption() {
  return <MemberProvider><ParticipantCaption /></MemberProvider>;
}

/** The league's caption until `league.mine` answers, then filled in with what the participant has. */
function ParticipantCaption() {
  const { isAuthenticated } = useBackendAuth();
  const mine = useQuery(api.league.mine, isAuthenticated ? {} : "skip");
  return <TwibbonCaption caption={leagueTwibbonCaption(twibbonAboutOf(mine))} />;
}
