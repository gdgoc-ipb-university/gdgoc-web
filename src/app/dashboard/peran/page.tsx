import type { Metadata } from "next";
import { RolesPage } from "@/components/dashboard/roles";

export const metadata: Metadata = { title: "Peran" };

export default function Page() { return <RolesPage />; }
