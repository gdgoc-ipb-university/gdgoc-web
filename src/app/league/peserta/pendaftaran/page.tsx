import type { Metadata } from "next";
import { PesertaRegistration } from "@/components/league/peserta";

export const metadata: Metadata = { title: "Pendaftaran · Dashboard Peserta Tech League" };

export default function PesertaRegistrationPage() {
  return <PesertaRegistration />;
}
