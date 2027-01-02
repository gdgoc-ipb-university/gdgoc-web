import { describe, expect, it } from "vitest";
import { bearerKey, botRateLimit, eventContent, keyMatches, parseSince, programEvents, programViews, requestsAvailable, siteLinks } from "gdgoc-api/packages/shared/src/lib/bot-api";
import { catalyst } from "gdgoc-api/packages/shared/src/lib/catalyst";
import { programs } from "gdgoc-api/packages/shared/src/lib/programs";
import { techLeague } from "gdgoc-api/packages/shared/src/lib/tech-league";

describe("the key", () => {
  it.each([
    ["Bearer abc123", "abc123"],
    ["bearer abc123 ", "abc123"],
    [null, ""],
    ["Basic abc123", ""],
    ["Bearer ", ""],
    ["Bearer abc 123", ""],
  ])("reads only a bearer token, so %j gives %j", (header, key) => {
    expect(bearerKey(header)).toBe(key);
  });

  it.each([
    ["k-0123456789", true],
    ["k-012345678", false],
    ["k-01234567890", false],
    ["K-0123456789", false],
    ["", false],
  ])("matches only the exact key, whatever the lengths: %j is %s", async (given, matches) => {
    expect(await keyMatches(given, "k-0123456789")).toBe(matches);
  });
});

describe("the rate limit", () => {
  const now = 1_800_000_000_000;

  it("starts full and refills one request a second, up to the burst", () => {
    expect(requestsAvailable(null, now)).toBe(botRateLimit.requests);
    expect(requestsAvailable({ tokens: 0, tokensAt: now - 2_500 }, now)).toBe(2.5);
    expect(requestsAvailable({ tokens: 59, tokensAt: now - 10_000 }, now)).toBe(botRateLimit.requests);
    expect(requestsAvailable({ tokens: 3, tokensAt: now + 1_000 }, now)).toBe(3);
  });
});

describe("links", () => {
  it("follow SITE_URL and LEAGUE_URL, falling back to production", () => {
    const staging = siteLinks({ SITE_URL: "https://staging.example/", LEAGUE_URL: "https://league.staging.example" });
    expect(staging.page("/dashboard/tugas/a")).toBe("https://staging.example/dashboard/tugas/a");
    expect(staging.program("catalyst")).toBe(`https://staging.example${catalyst.path}`);
    expect(staging.program("tech-league")).toBe("https://league.staging.example/");
    expect(staging.program("study-jam")).toBeNull();
    expect(siteLinks({ SITE_URL: "https://staging.example" }).program("tech-league")).toBe(`https://staging.example${techLeague.path}`);
    expect(siteLinks({ SITE_URL: "not a url" }).page("/program")).toBe("https://www.gdgocipb.com/program");
  });

  it("give each program's full schedule: the league's /jadwal, or the program's page", () => {
    const staging = siteLinks({ SITE_URL: "https://staging.example", LEAGUE_URL: "https://league.staging.example/" });
    expect(staging.schedule("tech-league")).toBe("https://league.staging.example/jadwal");
    expect(siteLinks({ SITE_URL: "https://staging.example" }).schedule("tech-league")).toBe("https://staging.example/league/jadwal");
    expect(staging.schedule("catalyst")).toBe(`https://staging.example${catalyst.path}`);
    expect(staging.schedule("study-jam")).toBeNull();
  });
});

describe("programs", () => {
  it("give each program's name, audience, schedule and links", () => {
    const views = programViews(siteLinks({ SITE_URL: "https://staging.example" }));
    expect(views[0]).toEqual({
      id: "catalyst", name: "GDGoC Catalyst", description: programs[0].audience, schedule: programs[0].schedule,
      url: "https://staging.example/program/catalyst", scheduleUrl: "https://staging.example/program/catalyst",
    });
  });
});

describe("events", () => {
  it("are Tech League's full timeline while Catalyst's schedule is on hold", () => {
    const events = programEvents(true);
    expect(events).toHaveLength(techLeague.timeline.length);
    expect(events.every((event) => event.program === "tech-league")).toBe(true);
    expect(events[0]).toMatchObject({
      id: "tech-league/registrasi-gelombang-awal", startsAt: Date.parse("2026-12-07T14:00:00+07:00"), endsAt: Date.parse("2026-12-10T00:00:00+07:00"), note: "Dibuka pukul 14.00 WIB.",
    });
  });

  it("add Catalyst's timeline once its schedule is set, each id unique", () => {
    const events = programEvents(false);
    expect(events.filter((event) => event.program === "catalyst")).toHaveLength(catalyst.timeline.length);
    expect(new Set(events.map((event) => event.id)).size).toBe(events.length);
  });
});

describe("changes", () => {
  it("read since as whole epoch milliseconds", () => {
    expect(parseSince("1794474000000")).toBe(1_794_474_000_000);
    expect(parseSince("0")).toBe(0);
    for (const value of [null, "", "-1", "1.5", "1e12", " 1", "99999999999999999"]) expect(parseSince(value)).toBeNull();
  });

  it("count an event as changed when its dates or text change, not its id alone", () => {
    const [event] = programEvents(true);
    expect(eventContent({ ...event, end: "2026-12-10" })).not.toBe(eventContent(event));
    expect(eventContent({ ...event, note: "Diperpanjang." })).not.toBe(eventContent(event));
    expect(eventContent({ ...event, id: "tech-league/lain" })).toBe(eventContent(event));
  });
});
