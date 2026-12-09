import type { Metadata } from "next";
import { NewRolePage } from "@/components/dashboard/roles";

export const metadata: Metadata = { title: "Buat peran" };

export default function Page() { return <NewRolePage />; }
