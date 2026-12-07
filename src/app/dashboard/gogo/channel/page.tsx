import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { GogoChannels } from "@/components/dashboard/gogo/channels";

export const metadata: Metadata = { title: "Channel Gogo" };

// Channel reads its search and tab from the URL (#685), so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat channel…" />}><GogoChannels /></Suspense>; }
