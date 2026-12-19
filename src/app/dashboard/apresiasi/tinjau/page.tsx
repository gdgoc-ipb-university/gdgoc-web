import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { DashboardAppreciationReview } from "@/components/dashboard/appreciation";

export const metadata: Metadata = privateMetadata("dashboard", "Tinjau apresiasi", "Periksa cerita dan dokumentasi prestasi yang diajukan anggota untuk mendapatkan apresiasi.");

// The queue reads its tab, search and level from the URL (#685), so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat antrean apresiasi…" />}><DashboardAppreciationReview /></Suspense>; }
