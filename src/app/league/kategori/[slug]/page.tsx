import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { LeagueCategoryPage } from "@/components/league/category";
import { LeagueFooter } from "@/components/league/footer";
import { LeagueHeader } from "@/components/league/header";
import { LeaguePageFrame } from "@/components/league/page-frame";
import { breadcrumbJsonLd } from "@/lib/breadcrumb";
import { leagueCategories } from "gdgoc-api/packages/shared/src/lib/league-categories";
import { leaguePageMetadata, leaguePageUrl } from "@/lib/league-pages";
import { shareImage } from "@/lib/metadata";
import { techLeague, techLeagueJsonLd } from "gdgoc-api/packages/shared/src/lib/tech-league";

type Props = { params: Promise<{ slug: string }> };

/** The three categories' pages (#549), built ahead for their slugs alone; any other slug is a 404. */
export const dynamicParams = false;
export const generateStaticParams = () => leagueCategories.map((category) => ({ slug: category.slug }));

// The main button and the fee depend on the date, so each page is rebuilt at most hourly.
export const revalidate = 3600;

const categoryOf = (slug: string) => leagueCategories.find((category) => category.slug === slug);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const category = categoryOf((await params).slug);
  if (!category) notFound();
  return leaguePageMetadata(`/kategori/${category.slug}`, category.name, `${category.summary} Pelajari tema, ketentuan karya, dan kriteria penilaian kategori ${category.name} di Tech League.`, category.slug);
}

export default async function LeagueCategory({ params }: Props) {
  const category = categoryOf((await params).slug);
  if (!category) notFound();
  const url = leaguePageUrl(`/kategori/${category.slug}`);
  // The category as an Event inside the season's, which the home describes.
  const event = {
    ...techLeagueJsonLd(), "@id": `${url}#event`, name: `${category.name} — Tech League GDGoC IPB`,
    description: category.summary, url, image: shareImage(category.slug, new URL(url).origin),
    superEvent: { "@id": `${techLeague.url}#event` },
  };
  return <>
    <JsonLd data={event} />
    <JsonLd data={breadcrumbJsonLd([{ name: "Tech League", path: techLeague.url }, { name: category.name, path: url }])} />
    <a className="skip-link" href="#main">Lewati ke konten</a>
    <LeaguePageFrame>
      <LeagueHeader />
      <main id="main"><LeagueCategoryPage category={category} /></main>
    </LeaguePageFrame>
    <LeagueFooter />
  </>;
}
