"use client";

import { lazy, Suspense } from "react";
import Link from "next/link";
import { useNavViewer } from "@/components/header";
import { TwibbonCaption } from "@/components/twibbon/twibbon-maker";
import { leagueHref } from "gdgoc-api/packages/shared/src/lib/league";
import { leagueTwibbonCaption } from "@/lib/league-twibbon";

// The API and auth clients and `league.mine`, fetched only once the session check finds someone signed in.
const SignedInCaption = lazy(() => import("./twibbon-caption-live"));

/**
 * The caption on Tech League's twibbon page (#654). Everyone gets the league's caption at first, so the page stays
 * static. A visitor who is not signed in keeps it, with a line saying that signing in fills in their own details. When
 * the header's session check finds someone signed in, the caption follows `league.mine`: their campus or school and
 * their team's category, once it answers.
 */
export function LeagueTwibbonCaption() {
  const viewer = useNavViewer();
  const caption = <TwibbonCaption caption={leagueTwibbonCaption()}>
    {viewer === null && <p className="field-hint">
      Sudah daftar Tech League? <Link href={leagueHref("/daftar")}>Masuk</Link> dulu supaya caption ini menyebut sekolah
      atau kampusmu dan kategori timmu.
    </p>}
  </TwibbonCaption>;
  if (!viewer) return caption;
  return <Suspense fallback={caption}><SignedInCaption /></Suspense>;
}
