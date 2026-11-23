import type { Metadata } from "next";
import { GogoActivity } from "@/components/dashboard/gogo/activity";

export const metadata: Metadata = { title: "Aktivitas Gogo" };

export default function Page() { return <GogoActivity />; }
