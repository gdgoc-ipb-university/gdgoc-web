import type { Metadata, Viewport } from "next";
import { privateMetadata } from "@/lib/metadata";
import { MemberProvider } from "@/components/member-provider";
import { RouteProgress } from "@/components/route-progress";
import "./onboarding.css";

export const metadata: Metadata = privateMetadata("chapter", "Perkenalan", "Kenali GDGoC IPB dan lengkapi profilmu untuk mulai mengikuti kegiatan komunitas.");
export const viewport: Viewport = { width: "device-width", initialScale: 1, interactiveWidget: "resizes-content" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <MemberProvider><RouteProgress />{children}</MemberProvider>;
}
