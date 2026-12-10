import type { Metadata } from "next";
import { leagueHref, leagueUrl } from "./league";
import { leagueCategories } from "./league-categories";
import { openGraph } from "./metadata";
import { siteUrl } from "./site";

/** The league's pages (#512). A new page is one entry here; `leagueIndexablePaths` says whether search engines see it. */
export const leaguePages = [
  { path: "/", name: "Beranda" },
  { path: "/jadwal", name: "Jadwal" },
  { path: "/faq", name: "Tanya jawab" },
  ...leagueCategories.map((category) => ({ path: `/kategori/${category.slug}` as const, name: category.name })),
  { path: "/partner", name: "Partner & Sponsor" },
  { path: "/twibbon", name: "Twibbon" },
  { path: "/daftar", name: "Daftar" },
] as const;

export type LeaguePath = (typeof leaguePages)[number]["path"];

/**
 * The one portal (#548): the home reads as one continuous page and ends in it, and it leads to Daftar. `heading` is what
 * it says, and `to` the word after "Terus gulir untuk". The other pages end in the plain footer.
 */
export const leaguePortal = { href: leagueHref("/daftar"), heading: "Siap bertanding?", to: "daftar" } as const;

/** Where the landing's old section anchors went when its detail moved to a page of its own. The questions are back on the home, under `#faq`. */
export const movedAnchors: Record<string, string> = { "#jadwal": "/jadwal", "#biaya": "/jadwal#biaya" };

/** A league page's canonical, absolute URL: on the league host, or under /league on the main host where there is none. */
export const leaguePageUrl = (path: LeaguePath) => (leagueUrl ? `${leagueUrl}${path}` : `${siteUrl}/league${path}`);

/** The league's pages search engines may index beside its home; the sitemap lists exactly these. Daftar is not one. */
export const leagueIndexablePaths = ["/jadwal", "/faq", ...leagueCategories.map((category) => `/kategori/${category.slug}` as const), "/partner", "/twibbon"] as const satisfies readonly LeaguePath[];

/** A league page's title, description and canonical; kept out of search where the league has no host, like its home. */
export function leaguePageMetadata(path: LeaguePath, title: string, description: string): Metadata {
  const url = leaguePageUrl(path);
  return { title, description, alternates: { canonical: url }, openGraph: { ...openGraph, url }, ...(leagueUrl ? {} : { robots: { index: false, follow: true } }) };
}
