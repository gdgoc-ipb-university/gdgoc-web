import { describe, expect, it } from "vitest";
import { leagueIndexablePaths, leaguePageMetadata, leaguePages, leaguePageUrl, movedAnchors } from "./league-pages";

describe("the league's pages (#512)", () => {
  it("sends each of the old landing's anchors to a page that exists", () => {
    const paths: string[] = leaguePages.map((page) => page.path);
    for (const to of Object.values(movedAnchors)) expect(paths).toContain(to.split("#")[0]);
  });

  it("never lists Daftar for search engines, and lists the twibbon maker", () => {
    expect(leagueIndexablePaths).not.toContain("/daftar");
    expect(leagueIndexablePaths).toContain("/twibbon");
  });

  it("gives a page its own canonical URL, title and description", () => {
    const metadata = leaguePageMetadata("/faq", "Tanya Jawab", "Jawaban singkat.", "faq");
    expect(metadata.title).toBe("Tanya Jawab — Tech League GDGoC IPB");
    expect(metadata.description).toBe("Jawaban singkat.");
    expect(metadata.alternates?.canonical).toBe(leaguePageUrl("/faq"));
    expect(metadata.openGraph).toMatchObject({ url: leaguePageUrl("/faq") });
  });
});
