import type { Metadata } from "next";
import { PesertaDocuments } from "@/components/league/peserta-sections";

export const metadata: Metadata = { title: "Dokumen · Dashboard Peserta Tech League" };

export default function PesertaDocumentsPage() {
  return <PesertaDocuments />;
}
