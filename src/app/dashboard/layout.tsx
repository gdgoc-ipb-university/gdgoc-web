import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { MemberProvider } from "@/components/member-provider";
import { RouteProgress } from "@/components/route-progress";
import { DashboardShell } from "@/components/dashboard/shell";
import "./apresiasi.css";
import "./dashboard.css";

export const metadata: Metadata = privateMetadata("dashboard", "Beranda", "Lihat tugas, ajukan apresiasi prestasi, dan buka kartu anggota GDGoC IPB.");

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <MemberProvider><RouteProgress /><DashboardShell>{children}</DashboardShell></MemberProvider>;
}
