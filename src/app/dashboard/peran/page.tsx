import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { RolesPage } from "@/components/dashboard/roles";

export const metadata: Metadata = privateMetadata("dashboard", "Peran", "Lihat daftar peran dan kelola hak akses anggota di dashboard.");

export default function Page() { return <RolesPage />; }
