import type { MetadataRoute } from "next";
import { leagueUrl } from "@/lib/league";
import { leagueIndexablePaths } from "@/lib/league-pages";
import { leagueOrigin } from "@/lib/metadata";
import { searchHost } from "@/lib/search-host";
import { indexablePaths } from "@/lib/site";
import { techLeague } from "@/lib/tech-league";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = await searchHost();
  if (!origin) return [];
  const paths = origin === leagueOrigin ? ["/", ...leagueIndexablePaths]
    : indexablePaths.filter(path => !leagueUrl || path !== techLeague.path);
  return paths.map(path => ({ url: `${origin}${path}` }));
}
