"use client";

import { lazy, Suspense, type ReactNode } from "react";
import Link from "next/link";
import { useNavViewer } from "@/components/header";
import { Arrow } from "@/components/icons";
import { guestAction, type LeagueAction } from "gdgoc-api/packages/shared/src/lib/league-status";
import { useMinute } from "./clock";

// The API and auth clients and `league.mine`, fetched only once the session check finds someone signed in.
const SignedInActions = lazy(() => import("./main-action-live"));

type Props = { at: number; signInLabel?: string; children?: ReactNode };

/**
 * The landing's actions, led by the main button (#460). The page renders a guest's button at `at`, its render time, so
 * it stays static and cached; the browser then follows its own clock to the minute, so the button opens at 14.00 WIB
 * without a reload. When the header's session check finds someone signed in, the button follows their state from
 * `league.mine`. `signInLabel` is the page's word for "Daftar"; `children` are the links that follow it.
 */
export function LeagueActions({ at, signInLabel, children }: Props) {
  const guest = guestAction(useMinute(at), signInLabel);
  const viewer = useNavViewer();
  const view = <LeagueActionsView action={guest}>{children}</LeagueActionsView>;
  if (!viewer) return view;
  return <Suspense fallback={view}><SignedInActions guest={guest}>{children}</SignedInActions></Suspense>;
}

export function LeagueActionsView({ action, children }: { action: LeagueAction | null; children?: ReactNode }) {
  return <>
    {action?.note && <p className="league-status-note">{action.note}</p>}
    <div className="league-actions">
      {action && (action.href === null
        // Before registration opens: text in the button's place, never a control (Aldio, 7 December 2026).
        ? <span className="button league-action-soon">{action.label}</span>
        : <Link className="button button-blue" href={action.href} data-umami-event={action.state === "signIn" ? "register_cta" : undefined}>{action.label} <Arrow /></Link>)}
      {children}
    </div>
  </>;
}
