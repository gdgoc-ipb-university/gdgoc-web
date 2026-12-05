import type { Metadata } from "next";
import { PesertaHelp } from "@/components/league/peserta-sections";

export const metadata: Metadata = { title: "Bantuan · Dashboard Peserta Tech League" };

export default function PesertaHelpPage() {
  return <PesertaHelp />;
}
