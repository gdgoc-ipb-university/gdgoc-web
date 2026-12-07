import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { AssignmentDetail } from "@/components/dashboard/assignment-detail";

export const metadata: Metadata = { title: "Detail tugas" };

// A flag task's solves keep their search and page in the URL (#685), so the page renders below a Suspense boundary.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Suspense fallback={<LoadingPanel label="Memuat tugas…" />}><AssignmentDetail key={id} id={id} /></Suspense>;
}
