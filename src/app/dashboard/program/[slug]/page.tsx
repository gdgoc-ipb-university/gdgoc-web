import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { ProgramRoster } from "@/components/dashboard/program";

export const metadata: Metadata = { title: "Peserta program" };

// The participants table reads its search, filters and page from the URL, so it renders below a Suspense boundary.
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <Suspense fallback={<LoadingPanel label="Memuat peserta…" />}><ProgramRoster key={slug} slug={decodeURIComponent(slug)} /></Suspense>;
}
