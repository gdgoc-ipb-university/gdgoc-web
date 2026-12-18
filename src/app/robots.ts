import type { MetadataRoute } from "next";
import { searchHost } from "@/lib/search-host";

// Private pages must remain crawlable for search engines to read noindex.
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = await searchHost();
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: origin ? `${origin}/sitemap.xml` : undefined,
  };
}
