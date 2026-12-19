import type { Metadata } from "next";
import { privateMetadata } from "@/lib/metadata";
import { RolePage } from "@/components/dashboard/roles";

export const metadata: Metadata = privateMetadata("dashboard", "Detail peran", "Periksa izin yang diberikan kepada anggota dengan peran ini.");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RolePage key={id} id={id} />;
}
