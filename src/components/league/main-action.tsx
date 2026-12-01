"use client";

import { lazy, Suspense, type ReactNode } from "react";
import Link from "next/link";
import { useNavViewer } from "@/components/header";
import { Arrow } from "@/components/icons";
import type { LeagueAction } from "@/lib/league-status";

// The Convex and auth clients and `league.mine`, fetched only once the session check finds someone signed in.
const SignedInActions = lazy(() => import("./main-action-live"));

type Props = { guest: LeagueAction | null; children?: ReactNode };

/**
 * The landing's actions, led by the main button (#460). The page renders a guest's button, so it stays static and
 * cached; when the header's session check finds someone signed in, the button follows their state from `league.mine`.
 * `children` are the links that follow it.
 */
export function LeagueActions({ guest, children }: Props) {
  const viewer = useNavViewer();
  const view = <LeagueActionsView action={guest}>{children}</LeagueActionsView>;
  if (!viewer) return view;
  return <Suspense fallback={view}><SignedInActions guest={guest}>{children}</SignedInActions></Suspense>;
}

export function LeagueActionsView({ action, children }: { action: LeagueAction | null; children?: ReactNode }) {
  return <>
    {action?.note && <p className="league-status-note">{action.note}</p>}
    <div className="league-actions">
      {action && <Link className="button button-blue" href={action.href}>{action.label} <Arrow /></Link>}
      {children}
    </div>
  </>;
}
