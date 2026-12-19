import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { GatheringsPage } from "@/components/dashboard/gatherings";

export const metadata: Metadata = privateMetadata("dashboard", "Kehadiran", "Cari kegiatan GDGoC IPB dan buka daftar hadir untuk tiap kegiatan.");

// The list reads its search, status and page from the URL, so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat kegiatan…" />}><GatheringsPage /></Suspense>; }
