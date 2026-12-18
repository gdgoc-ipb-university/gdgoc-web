import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { GogoMemory } from "@/components/dashboard/gogo/memory";

export const metadata: Metadata = privateMetadata("dashboard", "Ingatan Gogo", "Cari dan kelola informasi yang tersimpan dalam ingatan Gogo.");

// Ingatan reads its search, tab and page from the URL (#685), so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat ingatan Gogo…" />}><GogoMemory /></Suspense>; }
