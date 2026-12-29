import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { Landing } from "@/components/landing";
import { communityLinks } from "gdgoc-api/packages/shared/src/lib/community";
import { chapterMetadata } from "@/lib/metadata";
import { organizationId, siteName, siteUrl, websiteId } from "gdgoc-api/packages/shared/src/lib/site";

// `?motion=` and `?webgl=` are previews of this same page.
export const metadata: Metadata = chapterMetadata("/", "Komunitas Teknologi Mahasiswa Bogor", "Kenali komunitas mahasiswa Bogor di IPB University. Temukan sesi belajar coding dan desain, proyek bersama, serta cara bergabung dengan GDGoC IPB.", "home");

const organization = { "@id": organizationId };
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      ...organization,
      "@type": "Organization",
      name: "GDGoC IPB University",
      // "GDG on Campus IPB University" is the name on the official chapter page, which also records the earlier GDSC IPB.
      alternateName: [siteName, "GDG on Campus IPB University", "Google Developer Group on Campus IPB University", "GDSC IPB"],
      description: metadata.description,
      url: `${siteUrl}/`,
      logo: `${siteUrl}/brand/gdgoc-ipb.svg`,
      sameAs: [communityLinks.instagram],
      address: { "@type": "PostalAddress", addressLocality: "Bogor", addressRegion: "Jawa Barat", addressCountry: "ID" },
    },
    {
      "@id": websiteId,
      "@type": "WebSite",
      name: siteName,
      alternateName: ["GDGoC IPB University", "GDG on Campus IPB University"],
      url: `${siteUrl}/`,
      inLanguage: "id",
      publisher: organization,
    },
  ],
};

export default function Home() {
  return (
    <>
      <JsonLd data={jsonLd} />
      <Landing />
    </>
  );
}
