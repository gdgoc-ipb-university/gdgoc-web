import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { GogoActivity } from "@/components/dashboard/gogo/activity";

export const metadata: Metadata = privateMetadata("dashboard", "Aktivitas Gogo", "Lihat ringkasan aktivitas Gogo per hari dan per channel selama periode yang kamu pilih.");

export default function Page() { return <GogoActivity />; }
