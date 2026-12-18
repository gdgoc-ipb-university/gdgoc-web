import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { LeaderboardPage } from "@/components/dashboard/leaderboard";

export const metadata: Metadata = privateMetadata("dashboard", "Papan skor Bogor Run", "Lihat peringkatmu dan 100 skor terbaik Bogor Run minggu ini atau sepanjang masa.");

export default function Page() { return <LeaderboardPage />; }
