import type { Metadata } from "next";
import { PesertaWorks } from "@/components/league/peserta-sections";

export const metadata: Metadata = { title: "Karya · Dashboard Peserta Tech League" };

export default function PesertaWorksPage() {
  return <PesertaWorks />;
}
