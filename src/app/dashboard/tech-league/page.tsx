import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { TechLeagueTeams } from "@/components/dashboard/tech-league";

export const metadata: Metadata = privateMetadata("dashboard", "Tim Tech League", "Cari tim yang terdaftar di Tech League dan pantau status pendaftarannya.");

// The page reads its tab, and the teams' search, filters and page, from the URL, so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat Tech League…" />}><TechLeagueTeams /></Suspense>; }
