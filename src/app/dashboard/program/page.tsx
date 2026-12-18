import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { ProgramsPage } from "@/components/dashboard/program";

export const metadata: Metadata = privateMetadata("dashboard", "Program", "Pilih program GDGoC IPB untuk melihat daftar pesertanya.");

export default function Page() { return <ProgramsPage />; }
