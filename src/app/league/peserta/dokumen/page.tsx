import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { PesertaDocuments } from "@/components/league/peserta-sections";

export const metadata: Metadata = privateMetadata("peserta", "Dokumen", "Lengkapi dokumen pendaftaran tim dan cek hasil pemeriksaan panitia.");

export default function PesertaDocumentsPage() {
  return <PesertaDocuments />;
}
