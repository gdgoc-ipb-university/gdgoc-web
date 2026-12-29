import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { GogoDms } from "@/components/dashboard/gogo/dms";
import { privateMetadata } from "@/lib/metadata";

export const metadata: Metadata = privateMetadata("dashboard", "DM Gogo", "Baca dan balas DM orang dengan Gogo.");

// The open conversation is in the URL, so the page renders below a Suspense boundary.
export default function Page() {
  return <Suspense fallback={<LoadingPanel label="Memuat DM Gogo…" />}><GogoDms /></Suspense>;
}
