import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { NewAssignmentPage } from "@/components/dashboard/assignments";

export const metadata: Metadata = privateMetadata("dashboard", "Tugas baru", "Buat tugas untuk anggota dan tulis petunjuk pengerjaannya.");

export default function Page() { return <NewAssignmentPage />; }
