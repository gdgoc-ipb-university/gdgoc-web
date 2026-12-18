import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { GogoTeachers } from "@/components/dashboard/gogo/teachers";

export const metadata: Metadata = privateMetadata("dashboard", "Pengajar Gogo", "Kelola siapa saja yang bisa mengajari Gogo.");

// Pengajar reads its search from the URL (#685), so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat pengajar Gogo…" />}><GogoTeachers /></Suspense>; }
