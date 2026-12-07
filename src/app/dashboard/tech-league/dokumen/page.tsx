import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { LeagueReviewList } from "@/components/dashboard/league-review/list";

export const metadata: Metadata = { title: "Dokumen Tech League" };

// The list reads its tab, track, search and page from the URL, so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat tim…" />}><LeagueReviewList /></Suspense>; }
