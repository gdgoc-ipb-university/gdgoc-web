import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { beforeSend, pauseVisits, record } from "@/lib/visits";
import { Visits } from "./visits";

vi.mock("gdgoc-api/packages/shared/src/lib/site", () => ({ siteUrl: location.origin }));
vi.mock("gdgoc-api/packages/shared/src/lib/league", () => ({ leagueUrl: "https://league.test" }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); delete window.umami; delete window.cleanVisit; });

it.each([
  ["/k/short?code=x#here", "/k/:token"],
  ["/dashboard/tech-league/dokumen/ABC234", "/dashboard/tech-league/dokumen/:id"],
  ["/tugas/j97dq5xv6v7jx7dsgepw0qtrz970jfgt/ubah", "/tugas/:id/ubah"],
  ["/a/f30a10b5-bcd6-40be-8b89-c24b73422ce4/123/1234", "/a/:id/123/:id"],
  ["/x/1234567890abc%2D_d/1234567890abcde", "/x/:id/1234567890abcde"],
  ["/daftar?invite=private&utm_source=story&utm_medium=a%20b&fbclid=x#code", "/daftar?utm_source=story&utm_medium=a+b"],
])("scrubs navigation and relative referrers: %s", (url, safe) => {
  expect(beforeSend("event", { url, referrer: url, title: "private", id: "private" })).toEqual({ url: safe, referrer: safe });
});

it("scrubs both hosts, drops external paths and malformed URLs, and keeps Web Vitals", () => {
  expect(beforeSend("performance", { url: location.origin + "/?code=x", referrer: "https://league.test/k/qr?utm_source=card", lcp: 125 }))
    .toEqual({ url: location.origin + "/", referrer: "https://league.test/k/:token?utm_source=card", lcp: 125 });
  expect(beforeSend("event", { url: "/", referrer: "https://external.test/x?name=y" })?.referrer).toBe("https://external.test");
  expect(beforeSend("event", { url: "/%zz" })).toBeNull();
  expect(beforeSend("event", { url: "/", name: "upload_finished", data: { name: "private", kind: "poster" } })?.data).toEqual({ kind: "poster" });
});

it("waits for all session layers, installs the scrubber before load and blocks sends during a later view", async () => {
  vi.stubEnv("NEXT_PUBLIC_ANALYTICS_WWW_ID", "main");
  vi.stubEnv("NEXT_PUBLIC_ANALYTICS_LEAGUE_ID", "league");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
  const first = pauseVisits(), second = pauseVisits();
  const tag = () => document.querySelector<HTMLScriptElement>('script[src="/api/g.js"]');
  render(<Visits />);
  first();
  await Promise.resolve();
  expect(tag()).toBeNull();
  second();
  await waitFor(() => expect(tag()?.dataset.websiteId).toBe("main"));
  expect(window.cleanVisit).toBe(beforeSend);
  record("team_created"); // no tracker yet
  window.umami = { track: vi.fn() };
  const end = pauseVisits();
  record("team_created");
  expect(beforeSend("performance", { url: "/" })).toBeNull();
  end();
  record("upload_started", "poster");
  expect(window.umami.track).toHaveBeenCalledExactlyOnceWith("upload_started", { kind: "poster" });
});
