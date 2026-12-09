import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { AssignmentsPage } from "@/components/dashboard/assignments";

export const metadata: Metadata = { title: "Tugas" };

// Kelola tugas reads its search, tab and page from the URL (#685), so the page renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat tugas…" />}><AssignmentsPage /></Suspense>; }
