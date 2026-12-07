import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { TechLeagueTeams } from "@/components/dashboard/tech-league";

export const metadata: Metadata = { title: "Tech League" };

// The page reads its tab, and the teams' search, filters and page, from the URL, so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat Tech League…" />}><TechLeagueTeams /></Suspense>; }
