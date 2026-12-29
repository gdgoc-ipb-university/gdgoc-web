import { Arrow } from "@/components/icons";
import { PixelIcon } from "@/components/pixel-icons";
import { leagueCategories } from "gdgoc-api/packages/shared/src/lib/league-categories";
import { anyGuidebook, guidebookDownload, guidebookPending, type Guidebooks } from "gdgoc-api/packages/shared/src/lib/league-guidebook";
import { leagueLinks, type LeagueLinkUrls } from "gdgoc-api/packages/shared/src/lib/league-status";
import { techLeague } from "gdgoc-api/packages/shared/src/lib/tech-league";

/** The rubric and helpdesk as buttons, each once it is set (PRD 8.1): on the landing and Dashboard Peserta. */
export function LeagueLinks({ urls = techLeague }: { urls?: LeagueLinkUrls }) {
  return leagueLinks(urls).map((link) => <a key={link.key} className="button button-quiet" href={link.href} target="_blank" rel="noreferrer">{link.label} <Arrow external /></a>);
}

/** The same links in a row of their own, for Status Tim (PRD 8.11); nothing while none is set. */
export function LeagueLinkRow({ urls = techLeague }: { urls?: LeagueLinkUrls }) {
  return leagueLinks(urls).length ? <div className="league-actions"><LeagueLinks urls={urls} /></div> : null;
}

/**
 * One guidebook (#512): "Lihat guidebook" opens it in a new tab, and "Unduh" downloads it where a plain download exists
 * (`guidebookDownload`). While it is unset the line says it comes later and links nothing. `name` is its category,
 * for a screen reader where several show; `buttons` draws the two as the league's quiet buttons, for a row of actions,
 * the download then reading "Unduh PDF" where it is a PDF.
 */
export function GuidebookLinks({ url, name, buttons = false }: { url: string | null; name?: string; buttons?: boolean }) {
  if (!url) return <span className="league-guidebook-pending">{guidebookPending}</span>;
  const download = guidebookDownload(url);
  const look = buttons ? "button button-quiet" : undefined;
  const links = <>
    <a className={look} href={url} target="_blank" rel="noreferrer" aria-label={name ? `Lihat guidebook ${name}` : undefined}>Lihat guidebook{buttons && <> <Arrow external /></>}</a>
    {download && <a className={look} href={download} download aria-label={`Unduh guidebook${name ? ` ${name}` : ""}`}>{buttons ? <><PixelIcon name="download" size={18} /> {/(\.pdf|format=pdf)$/i.test(download) ? "Unduh PDF" : "Unduh"}</> : "Unduh"}</a>}
  </>;
  return buttons ? links : <span className="league-guidebook-links">{links}</span>;
}

/**
 * Every category's guidebook, for the questions page and Bantuan before a team has a category: the general one first
 * where it is set, then each category's own. A category without its own is left out once the general one covers it;
 * while none is set at all, one line says they come later.
 */
export function LeagueGuidebooks({ books = techLeague.guidebooks }: { books?: Guidebooks }) {
  if (!anyGuidebook(books)) return <p className="league-guidebook-pending">{guidebookPending}</p>;
  const rows = [
    ...(books.general ? [{ key: "general", name: "Semua kategori", url: books.general }] : []),
    ...leagueCategories.filter((category) => books[category.track] || !books.general).map((category) => ({ key: category.slug, name: category.name, url: books[category.track] })),
  ];
  return <ul className="league-guidebooks">{rows.map((row) => <li key={row.key}><strong>{row.name}</strong> <GuidebookLinks url={row.url} name={row.name} /></li>)}</ul>;
}
