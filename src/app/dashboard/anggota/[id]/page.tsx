import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { MemberDetail } from "@/components/dashboard/member-detail";

export const metadata: Metadata = privateMetadata("dashboard", "Detail anggota", "Tinjau profil dan informasi keanggotaan seorang anggota GDGoC IPB.");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MemberDetail key={id} ownerId={decodeURIComponent(id)} />;
}
