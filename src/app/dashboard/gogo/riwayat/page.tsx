import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { GogoAudit } from "@/components/dashboard/gogo/audit";

export const metadata: Metadata = { title: "Riwayat Gogo" };

// Riwayat reads its area tab from the URL (#685), so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat riwayat Gogo…" />}><GogoAudit /></Suspense>; }
