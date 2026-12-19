import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { PesertaHelp } from "@/components/league/peserta-sections";

export const metadata: Metadata = privateMetadata("peserta", "Bantuan", "Temukan jawaban atas pertanyaan umum dan cara menghubungi panitia Tech League.");

export default function PesertaHelpPage() {
  return <PesertaHelp />;
}
