import { describe, expect, it } from "vitest";
import { leagueIndexablePaths, leaguePageMetadata, leaguePages, leaguePageUrl, movedAnchors, nextLeaguePage } from "./league-pages";

describe("the league's pages (#512)", () => {
  it("leads from the home through Jadwal and the questions to Daftar, where the chain ends", () => {
    expect(leaguePages.map((page) => page.path)).toEqual(["/", "/jadwal", "/faq", "/daftar"]);
    expect(nextLeaguePage("/")).toEqual({ href: "/league/jadwal", heading: "Catat tanggalnya.", to: "jadwal" });
    expect(nextLeaguePage("/jadwal")).toEqual({ href: "/league/faq", heading: "Masih ada pertanyaan?", to: "tanya jawab" });
    expect(nextLeaguePage("/faq")).toEqual({ href: "/league/daftar", heading: "Siap bertanding?", to: "daftar" });
    expect(nextLeaguePage("/daftar")).toBeNull();
  });

  it("sends each of the old landing's anchors to a page that exists", () => {
    expect(movedAnchors).toEqual({ "#jadwal": "/jadwal", "#biaya": "/jadwal#biaya", "#faq": "/faq" });
    const paths: string[] = leaguePages.map((page) => page.path);
    for (const to of Object.values(movedAnchors)) expect(paths).toContain(to.split("#")[0]);
  });

  it("lists the content pages for search engines, and never Daftar", () => {
    expect(leagueIndexablePaths).toEqual(["/jadwal", "/faq"]);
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
