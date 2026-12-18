import { headers } from "next/headers";
import { leagueUrl } from "./league";
import { chapterOrigin, leagueOrigin } from "./metadata";
import { siteUrl } from "./site";

/** Only advertise the matching production host. Never build crawler URLs from arbitrary Host headers. */
export async function searchHost() {
  const host = (await headers()).get("host")?.split(":")[0].toLowerCase();
  if (siteUrl === chapterOrigin && host === new URL(chapterOrigin).hostname) return chapterOrigin;
  if (leagueUrl === leagueOrigin && host === new URL(leagueOrigin).hostname) return leagueOrigin;
  return null;
}
