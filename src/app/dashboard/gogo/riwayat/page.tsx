import type { Metadata } from "next";
import { GogoAudit } from "@/components/dashboard/gogo/audit";

export const metadata: Metadata = { title: "Riwayat Gogo" };

export default function Page() { return <GogoAudit />; }
