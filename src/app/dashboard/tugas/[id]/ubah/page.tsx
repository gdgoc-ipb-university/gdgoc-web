import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { EditAssignmentPage } from "@/components/dashboard/assignments";

export const metadata: Metadata = privateMetadata("dashboard", "Ubah tugas", "Perbarui petunjuk dan ketentuan pengumpulan tugas yang sudah dibuat.");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EditAssignmentPage key={id} id={id} />;
}
