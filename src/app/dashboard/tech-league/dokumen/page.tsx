import type { Metadata } from "next";
import { LeagueDocumentsQueue } from "@/components/dashboard/league-documents";

export const metadata: Metadata = { title: "Dokumen Tech League" };

export default function Page() { return <LeagueDocumentsQueue />; }
