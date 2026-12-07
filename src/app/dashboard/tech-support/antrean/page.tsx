import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { TechSupportQueue } from "@/components/dashboard/tech-support-queue";

export const metadata: Metadata = { title: "Antrean Tech Support" };

// The queue reads its search, tab and page from the URL, so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat antrean…" />}><TechSupportQueue /></Suspense>; }
