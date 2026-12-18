import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { TechSupportQueue } from "@/components/dashboard/tech-support-queue";

export const metadata: Metadata = privateMetadata("dashboard", "Antrean Tech Support", "Tinjau permintaan bantuan teknis yang masuk dan perbarui status penanganannya.");

// The queue reads its search, tab and page from the URL, so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat antrean…" />}><TechSupportQueue /></Suspense>; }
