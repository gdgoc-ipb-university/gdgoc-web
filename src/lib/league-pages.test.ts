import { describe, expect, it } from "vitest";
import { leagueIndexablePaths, leaguePageMetadata, leaguePages, leaguePageUrl, leaguePortal, movedAnchors } from "./league-pages";

const categories = ["/kategori/software-development", "/kategori/ui-ux-design", "/kategori/business-plan"];

describe("the league's pages (#512)", () => {
  it("has one portal, from the end of the home to Daftar (#548)", () => {
    expect(leaguePages.map((page) => page.path)).toEqual(["/", "/jadwal", "/faq", ...categories, "/partner", "/daftar"]);
    expect(leaguePortal).toEqual({ href: "/league/daftar", heading: "Siap bertanding?", to: "daftar" });
  });

  it("sends each of the old landing's anchors to a page that exists, and leaves #faq on the home, which has the questions again", () => {
    expect(movedAnchors).toEqual({ "#jadwal": "/jadwal", "#biaya": "/jadwal#biaya" });
    const paths: string[] = leaguePages.map((page) => page.path);
    for (const to of Object.values(movedAnchors)) expect(paths).toContain(to.split("#")[0]);
  });

  it("lists the content pages for search engines, and never Daftar", () => {
    expect(leagueIndexablePaths).toEqual(["/jadwal", "/faq", ...categories, "/partner"]);
    expect(leaguePageUrl("/jadwal")).toMatch(/\/jadwal$/);
  });

  it("gives a page its own canonical URL, title and description", () => {
    const metadata = leaguePageMetadata("/faq", "Tanya jawab Tech League", "Jawaban singkat.");
    expect(metadata.title).toBe("Tanya jawab Tech League");
    expect(metadata.description).toBe("Jawaban singkat.");
    expect(metadata.alternates?.canonical).toBe(leaguePageUrl("/faq"));
    expect(metadata.openGraph).toMatchObject({ url: leaguePageUrl("/faq") });
  });
});
