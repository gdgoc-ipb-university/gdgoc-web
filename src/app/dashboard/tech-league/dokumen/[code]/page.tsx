import type { Metadata } from "next";
import { LeagueReviewTeam } from "@/components/dashboard/league-review/team";

export const metadata: Metadata = { title: "Dokumen tim" };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <LeagueReviewTeam key={code} code={decodeURIComponent(code)} />;
}
