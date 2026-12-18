import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { AssignmentsPage } from "@/components/dashboard/assignments";

export const metadata: Metadata = privateMetadata("dashboard", "Tugas", "Lihat daftar tugas GDGoC IPB dan buka petunjuk pengerjaan tiap tugas.");

// Kelola tugas reads its search, tab and page from the URL (#685), so the page renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat tugas…" />}><AssignmentsPage /></Suspense>; }
