import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { PesertaRegistration } from "@/components/league/peserta";

export const metadata: Metadata = privateMetadata("peserta", "Pendaftaran", "Tinjau data pendaftaran dan susunan anggota tim Tech League.");

export default function PesertaRegistrationPage() {
  return <PesertaRegistration />;
}
