import type { Metadata } from "next";
import { leagueHref, leagueUrl } from "./league";
import { openGraph, siteUrl } from "./site";

/**
 * The league's pages in reading order (#512). Each ends in a portal that leads to the next: `portal` is what the
 * portal says on the way to that page, a heading and the word after "Terus gulir untuk". Daftar is last and has none
 * of its own. A new page is one entry here.
 */
export const leaguePages = [
  { path: "/", name: "Beranda" },
  { path: "/jadwal", name: "Jadwal", portal: { heading: "Catat tanggalnya.", to: "jadwal" } },
  { path: "/faq", name: "Tanya jawab", portal: { heading: "Masih ada pertanyaan?", to: "tanya jawab" } },
  { path: "/daftar", name: "Daftar", portal: { heading: "Siap bertanding?", to: "daftar" } },
] as const;

export type LeaguePath = (typeof leaguePages)[number]["path"];

/** The page after `path` with what its portal says, or null on the last page. */
export function nextLeaguePage(path: LeaguePath) {
  const next = leaguePages[leaguePages.findIndex((page) => page.path === path) + 1];
  return next && "portal" in next ? { href: leagueHref(next.path), ...next.portal } : null;
}

/** Where the landing's old section anchors went when its detail moved to pages of its own. */
export const movedAnchors: Record<string, string> = { "#jadwal": "/jadwal", "#biaya": "/jadwal#biaya", "#faq": "/faq" };

/** A league page's canonical, absolute URL: on the league host, or under /league on the main host where there is none. */
export const leaguePageUrl = (path: LeaguePath) => (leagueUrl ? `${leagueUrl}${path}` : `${siteUrl}/league${path}`);

/** The league's pages search engines may index beside its home; the sitemap lists exactly these. Daftar is not one. */
export const leagueIndexablePaths = ["/jadwal", "/faq"] as const satisfies readonly LeaguePath[];

/** A league page's title, description and canonical; kept out of search where the league has no host, like its home. */
export function leaguePageMetadata(path: LeaguePath, title: string, description: string): Metadata {
  const url = leaguePageUrl(path);
  return { title, description, alternates: { canonical: url }, openGraph: { ...openGraph, url }, ...(leagueUrl ? {} : { robots: { index: false, follow: true } }) };
}
