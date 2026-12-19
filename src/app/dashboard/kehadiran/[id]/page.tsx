import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { GatheringDetail } from "@/components/dashboard/gatherings";

export const metadata: Metadata = privateMetadata("dashboard", "Kehadiran kegiatan", "Periksa daftar hadir dan cari peserta yang sudah mencatat kehadiran di kegiatan ini.");

// The page reads the check-ins' search and page from the URL, so it renders below a Suspense boundary.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Suspense fallback={<LoadingPanel label="Memuat kegiatan…" />}><GatheringDetail key={id} id={id} /></Suspense>;
}
