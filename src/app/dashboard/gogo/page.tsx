import type { Metadata } from "next";
import { GogoMemory } from "@/components/dashboard/gogo/memory";

export const metadata: Metadata = { title: "Ingatan Gogo" };

export default function Page() { return <GogoMemory />; }
