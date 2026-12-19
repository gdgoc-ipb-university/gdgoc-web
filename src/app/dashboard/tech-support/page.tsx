import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { TechSupportPage } from "@/components/dashboard/tech-support";

export const metadata: Metadata = privateMetadata("dashboard", "Tech Support", "Ajukan permintaan bantuan teknis dan pantau perkembangan pengajuanmu.");

export default function Page() { return <TechSupportPage />; }
