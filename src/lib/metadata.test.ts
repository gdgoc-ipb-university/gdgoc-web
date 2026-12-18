import { afterEach, describe, expect, it, vi } from "vitest";

const chapter = "https://www.gdgocipb.com";
const league = "https://league.gdgocipb.com";

async function load(site: string, competition: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", site);
  vi.stubEnv("NEXT_PUBLIC_LEAGUE_URL", competition);
  return import("./metadata");
}

afterEach(() => vi.unstubAllEnvs());

describe("page previews", () => {
  it("keeps staging and hostless league previews out of search", async () => {
    const staging = await load("https://www.gdgocipb.space", "https://league.gdgocipb.space");
    const home = staging.chapterMetadata("/", "Komunitas", "Tentang komunitas.", "home");
    expect(home.robots).toMatchObject({ index: false });
    expect(staging.leagueHomeMetadata().robots).toMatchObject({ index: false });
    const local = await load(chapter, "");
    expect(local.leagueHomeMetadata().robots).toMatchObject({ index: false });
    expect(local.leagueHomeMetadata(true).robots).toMatchObject({ index: true });
    expect(local.leagueHomeMetadata().alternates?.canonical).toBe(`${chapter}/program/tech-league`);
  });

  it("gives the two homes distinct public URLs and artwork", async () => {
    const { chapterMetadata, leagueHomeMetadata } = await load(chapter, league);
    for (const [origin, card, meta] of [
      [chapter, "home", chapterMetadata("/", "Komunitas", "Tentang komunitas.", "home")],
      [league, "league", leagueHomeMetadata()],
    ] as const) {
      const url = `${origin}/`;
      const images = [{ url: `${origin}/brand/share/${card}.jpg`, width: 1200, height: 630, alt: expect.any(String) }];
      expect(meta.robots).toMatchObject({ index: true });
      expect(meta.alternates?.canonical).toBe(url);
      expect(meta.openGraph).toMatchObject({ title: meta.title, description: meta.description, url, images });
      expect(meta.twitter).toMatchObject({ title: meta.title, description: meta.description, card: "summary_large_image", images });
    }
  });

  it.each([
    ["dashboard", "Tugas", "Tugas — Dashboard GDGoC IPB", chapter, "dashboard"],
    ["peserta", "Karya", "Karya — Dashboard Peserta Tech League GDGoC IPB", league, "peserta"],
    ["league", "Daftar", "Daftar — Tech League GDGoC IPB", league, "daftar"],
    ["dashboard", "Beranda", "Beranda — Dashboard GDGoC IPB", chapter, "dashboard"],
  ] as const)("does not publish a private %s URL or repeat its title suffix", async (area, label, title, origin, card) => {
    const { privateMetadata } = await load(chapter, league);
    const meta = privateMetadata(area, label, "Masuk dengan akun Google.");
    expect(meta.title).toBe(title);
    expect(meta.robots).toEqual({ index: false, follow: false });
    expect(meta.alternates).toBeNull();
    expect(meta.openGraph?.url).toBeUndefined();
    expect(meta.openGraph).toMatchObject({ title, images: [{ url: `${origin}/brand/share/${card}.jpg` }] });
    expect(meta.twitter?.title).toBe(title);
  });
});
