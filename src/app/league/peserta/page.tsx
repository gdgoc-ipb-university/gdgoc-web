import type { Metadata } from "next";
import { PesertaStatus } from "@/components/league/peserta";

export const metadata: Metadata = { title: "Status Tim · Dashboard Peserta Tech League" };

export default function PesertaStatusPage() {
  return <PesertaStatus />;
}
