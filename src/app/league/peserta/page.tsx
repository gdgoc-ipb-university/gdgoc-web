import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { PesertaStatus } from "@/components/league/peserta";

export const metadata: Metadata = privateMetadata("peserta", "Status tim", "Cek status tim dan lihat langkah berikutnya untuk mengikuti Tech League.");

export default function PesertaStatusPage() {
  return <PesertaStatus />;
}
