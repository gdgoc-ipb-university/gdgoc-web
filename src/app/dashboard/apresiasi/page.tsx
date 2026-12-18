import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { DashboardAppreciation } from "@/components/dashboard/appreciation";

export const metadata: Metadata = privateMetadata("dashboard", "Apresiasi", "Ceritakan prestasimu, tambahkan dokumentasi, lalu kirim untuk ditinjau sebelum tampil di Instagram GDGoC IPB.");

export default function Page() { return <DashboardAppreciation />; }
