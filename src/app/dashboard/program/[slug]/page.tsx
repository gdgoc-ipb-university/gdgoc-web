import type { Metadata } from "next";
import { catalystCohort } from "gdgoc-api/packages/shared/src/lib/cohort";
import { privateMetadata } from "@/lib/metadata";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { ProgramRoster } from "@/components/dashboard/program";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const label = slug === catalystCohort.slug ? `Peserta ${catalystCohort.name}` : "Peserta program";
  return privateMetadata("dashboard", label, "Cari peserta dan saring daftar anggota yang mengikuti program ini.");
}

// The participants table reads its search, filters and page from the URL, so it renders below a Suspense boundary.
export default async function Page({ params }: Props) {
  const { slug } = await params;
  return <Suspense fallback={<LoadingPanel label="Memuat peserta…" />}><ProgramRoster key={slug} slug={decodeURIComponent(slug)} /></Suspense>;
}
