import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { LeagueReviewTeam } from "@/components/dashboard/league-review/team";

export const metadata: Metadata = privateMetadata("dashboard", "Dokumen tim Tech League", "Periksa kelengkapan dokumen yang diajukan tim untuk mengikuti Tech League.");

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <LeagueReviewTeam key={code} code={decodeURIComponent(code)} />;
}
