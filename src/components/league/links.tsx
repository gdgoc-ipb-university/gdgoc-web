import { Arrow } from "@/components/icons";
import { leagueLinks, type LeagueLinkUrls } from "@/lib/league-status";
import { techLeague } from "@/lib/tech-league";

/** The guidebook, rubric and helpdesk as buttons, each once it is set (PRD 8.1): on the landing, and for the team home. */
export function LeagueLinks({ urls = techLeague }: { urls?: LeagueLinkUrls }) {
  return leagueLinks(urls).map((link) => <a key={link.key} className="button button-quiet" href={link.href} target="_blank" rel="noreferrer">{link.label} <Arrow external /></a>);
}
