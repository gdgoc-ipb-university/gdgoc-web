import { headers } from "next/headers";
import { leagueUrl } from "gdgoc-api/packages/shared/src/lib/league";
import { chapterOrigin, leagueOrigin } from "./metadata";
import { siteUrl } from "gdgoc-api/packages/shared/src/lib/site";

/** Only advertise the matching production host. Never build crawler URLs from arbitrary Host headers. */
export async function searchHost() {
  const host = (await headers()).get("host")?.split(":")[0].toLowerCase();
  if (siteUrl === chapterOrigin && host === new URL(chapterOrigin).hostname) return chapterOrigin;
  if (leagueUrl === leagueOrigin && host === new URL(leagueOrigin).hostname) return leagueOrigin;
  return null;
}
