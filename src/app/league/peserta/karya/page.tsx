import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { PesertaWorks } from "@/components/league/peserta-sections";

export const metadata: Metadata = privateMetadata("peserta", "Karya", "Periksa batas waktu pengumpulan dan kirim karya tim untuk Tech League.");

export default function PesertaWorksPage() {
  return <PesertaWorks />;
}
