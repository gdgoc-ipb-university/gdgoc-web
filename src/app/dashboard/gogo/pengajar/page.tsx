import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { GogoTeachers } from "@/components/dashboard/gogo/teachers";

export const metadata: Metadata = { title: "Pengajar Gogo" };

// Pengajar reads its search from the URL (#685), so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat pengajar Gogo…" />}><GogoTeachers /></Suspense>; }
