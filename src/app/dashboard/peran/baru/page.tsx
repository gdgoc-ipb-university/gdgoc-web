import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { NewRolePage } from "@/components/dashboard/roles";

export const metadata: Metadata = privateMetadata("dashboard", "Buat peran", "Beri nama peran baru dan tentukan hak aksesnya di dashboard.");

export default function Page() { return <NewRolePage />; }
