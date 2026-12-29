"use client";

import type { ReactNode } from "react";
import { useBackendAuth, useQuery } from "@/lib/backend/hooks";
import { api } from "@/lib/backend/api";
import { useNow } from "@/components/dashboard/shared";
import { MemberProvider } from "@/components/member-provider";
import { leagueAction, type LeagueAction } from "gdgoc-api/packages/shared/src/lib/league-status";
import { visitorFromMine } from "@/lib/league-visitor";
import { LeagueActionsView } from "./main-action";

type Props = { guest: LeagueAction | null; children?: ReactNode };

/** The main button for a signed-in visitor (#460), loaded on demand by `LeagueActions`. */
export default function SignedInActions(props: Props) {
  return <MemberProvider><FollowVisitor {...props} /></MemberProvider>;
}

/** The guest's button until `league.mine` answers, then the visitor's next step, kept current to the minute. */
export function FollowVisitor({ guest, children }: Props) {
  const { isAuthenticated } = useBackendAuth();
  const mine = useQuery(api.league.mine, isAuthenticated ? {} : "skip");
  const now = useNow();
  const visitor = mine === undefined ? null : visitorFromMine(mine, now);
  return <LeagueActionsView action={visitor ? leagueAction(visitor, now) : guest}>{children}</LeagueActionsView>;
}
