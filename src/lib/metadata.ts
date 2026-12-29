import type { Metadata } from "next";
import { leagueUrl } from "gdgoc-api/packages/shared/src/lib/league";
import alt from "./share-alt.json";
import { type indexablePaths, siteName, siteUrl } from "gdgoc-api/packages/shared/src/lib/site";

// Keep search policy here, not in the backend's shared site.ts. Staging must never advertise itself.
export const chapterOrigin = "https://www.gdgocipb.com";
export const leagueOrigin = "https://league.gdgocipb.com";
export const leagueName = `Tech League ${siteName}`;
export type Card = keyof typeof alt;

export function shareImage(card: Card, origin: string) {
  return `${origin}/brand/share/${card}.jpg`;
}

// Next replaces nested objects instead of merging them. Supply the complete card and final title together.
function page(title: string, description: string, card: Card, league: boolean, url?: string): Metadata {
  const origin = league && leagueUrl ? leagueOrigin : chapterOrigin;
  const images = [{ url: shareImage(card, origin), alt: alt[card], type: "image/jpeg", width: 1200, height: 630 }];
  const index = !!url && (league ? leagueUrl : siteUrl) === origin;
  return {
    title, description,
    alternates: url ? { canonical: url } : null,
    openGraph: { type: "website", locale: "id_ID", siteName: league ? leagueName : siteName, title, description, url, images },
    twitter: { card: "summary_large_image", title, description, images },
    robots: index ? { index, follow: true, "max-image-preview": "large" } : { index: false, follow: false },
  };
}

export function chapterMetadata(path: (typeof indexablePaths)[number], label: string, description: string, card: Card) {
  const title = path === "/" ? `${siteName} — ${label}` : `${label} — ${siteName}`;
  return page(title, description, card, false, `${chapterOrigin}${path}`);
}

export function leagueMetadata(url: string, label: string, description: string, card: Card) {
  return page(`${label} — ${leagueName}`, description, card, true, url);
}

export const leagueDescription = "Pilih kategori Software Development, UI/UX Design, atau Business Plan. Cek syarat peserta, jadwal, dan biaya pendaftaran Tech League untuk pelajar dan mahasiswa.";

export function leagueHomeMetadata(fallback = false) {
  const url = leagueUrl ? `${leagueOrigin}/` : `${chapterOrigin}/program/tech-league`;
  return page(`${leagueName} — Kompetisi Teknologi Pelajar dan Mahasiswa`, leagueDescription, "league", !fallback, url);
}

const sections = {
  chapter: siteName,
  dashboard: `Dashboard ${siteName}`,
  league: leagueName,
  peserta: `Dashboard Peserta ${leagueName}`,
};

/** Never derive a private preview or URL from the request, a session or route parameters. */
export function privateMetadata(area: keyof typeof sections, label: string, description: string) {
  const league = area === "league" || area === "peserta";
  const card = area === "league" ? "daftar" : area === "chapter" ? "home" : area;
  return page(`${label} — ${sections[area]}`, description, card, league);
}
