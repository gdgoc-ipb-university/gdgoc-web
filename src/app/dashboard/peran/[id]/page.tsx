import type { Metadata } from "next";
import { RolePage } from "@/components/dashboard/roles";

export const metadata: Metadata = { title: "Peran" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RolePage key={id} id={id} />;
}
