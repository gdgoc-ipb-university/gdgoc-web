import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { GatheringsPage } from "@/components/dashboard/gatherings";

export const metadata: Metadata = { title: "Kehadiran" };

// The list reads its search, status and page from the URL, so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat kegiatan…" />}><GatheringsPage /></Suspense>; }
