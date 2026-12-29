import type { MetadataRoute } from "next";
import { leagueUrl } from "gdgoc-api/packages/shared/src/lib/league";
import { leagueIndexablePaths } from "@/lib/league-pages";
import { leagueOrigin } from "@/lib/metadata";
import { searchHost } from "@/lib/search-host";
import { indexablePaths } from "gdgoc-api/packages/shared/src/lib/site";
import { techLeague } from "gdgoc-api/packages/shared/src/lib/tech-league";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = await searchHost();
  if (!origin) return [];
  const paths = origin === leagueOrigin ? ["/", ...leagueIndexablePaths]
    : indexablePaths.filter(path => !leagueUrl || path !== techLeague.path);
  return paths.map(path => ({ url: `${origin}${path}` }));
}
