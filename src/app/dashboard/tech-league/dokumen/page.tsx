import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { LeagueReviewList } from "@/components/dashboard/league-review/list";

export const metadata: Metadata = privateMetadata("dashboard", "Dokumen Tech League", "Saring daftar tim berdasarkan cabang lomba untuk meninjau dokumen pendaftaran.");

// The list reads its tab, track, search and page from the URL, so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat tim…" />}><LeagueReviewList /></Suspense>; }
