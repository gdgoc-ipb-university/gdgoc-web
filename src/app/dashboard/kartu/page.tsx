import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { MemberCardPage } from "@/components/dashboard/member-card";

export const metadata: Metadata = privateMetadata("dashboard", "Kartu anggota", "Buka kartu anggota digital untuk menunjukkan keanggotaanmu di GDGoC IPB.");

export default function Page() { return <MemberCardPage />; }
