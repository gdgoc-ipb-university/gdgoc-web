import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { AccessLogPage } from "@/components/dashboard/access-log";

export const metadata: Metadata = privateMetadata("dashboard", "Riwayat akses", "Telusuri catatan akses berdasarkan bagian dashboard yang ingin kamu periksa.");

// Riwayat akses reads its area tab from the URL (#685), so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat riwayat akses…" />}><AccessLogPage /></Suspense>; }
