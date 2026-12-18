import type { Metadata, Viewport } from "next";
import { privateMetadata } from "@/lib/metadata";
import { RisingStar } from "@/components/rai/rising-star";

// An easter egg: not linked anywhere and kept out of search results.
export const metadata: Metadata = privateMetadata("chapter", "Rising Star", "Temukan kejutan tersembunyi di balik Rising Star di situs GDGoC IPB.");

export const viewport: Viewport = { themeColor: "#0d47a1" };

export default function RaiPage() {
  return <RisingStar />;
}
