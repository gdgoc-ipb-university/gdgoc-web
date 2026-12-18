import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { Suspense } from "react";
import { LoadingPanel } from "@/components/appreciation/shared";
import { MembersPage } from "@/components/dashboard/members";

export const metadata: Metadata = privateMetadata("dashboard", "Anggota", "Cari anggota GDGoC IPB dan saring daftar untuk melihat profil yang kamu butuhkan.");

// The list reads its page, filter, sort, and search from the URL, so it renders below a Suspense boundary.
export default function Page() { return <Suspense fallback={<LoadingPanel label="Memuat anggota…" />}><MembersPage /></Suspense>; }
