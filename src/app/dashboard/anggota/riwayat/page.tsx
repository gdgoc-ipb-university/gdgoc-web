import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { AccessLogPage } from "@/components/dashboard/access-log";

export const metadata: Metadata = { title: "Riwayat akses" };

// Riwayat akses reads its area tab from the URL (#685), so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat riwayat akses…" />}><AccessLogPage /></Suspense>; }
