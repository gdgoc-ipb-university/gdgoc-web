import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { GogoMemory } from "@/components/dashboard/gogo/memory";

export const metadata: Metadata = { title: "Ingatan Gogo" };

// Ingatan reads its search, tab and page from the URL (#685), so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat ingatan Gogo…" />}><GogoMemory /></Suspense>; }
