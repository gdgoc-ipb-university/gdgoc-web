import { describe, expect, it, vi } from "vitest";
import { withAuthAlert } from "./auth-alert";
import { ALERT_WINDOW_MS, ALERTED_HEADER, createThrottle } from "gdgoc-api/packages/shared/src/lib/incident-alert";

const webhookUrl = "https://discord.example/api/webhooks/1/token";
const request = (path = "/api/auth/get-session?disableCookieCache=true", ip = "203.0.113.45") =>
  new Request(`https://www.example.org${path}`, { headers: { "cf-connecting-ip": ip } });

function setup(start = Date.UTC(2026, 10, 14, 5, 0, 0)) {
  let now = start;
  const post = vi.fn<(url: string, content: string) => Promise<number>>(async () => 204);
  const deps = { webhookUrl, post, now: () => now, throttle: createThrottle() };
  return { deps, post, advance: (ms: number) => { now += ms; } };
}

describe("auth route alerts", () => {
  it("does nothing without a webhook URL", async () => {
    const { deps, post } = setup();
    const response = new Response(null, { status: 503 });
    expect(await withAuthAlert(request(), async () => response, { ...deps, webhookUrl: "" })).toBe(response);
    expect(post).not.toHaveBeenCalled();
  });

  it("stays quiet on success, on client errors and on failures the API already posted", async () => {
    const { deps, post } = setup();
    for (const response of [new Response("{}"), new Response(null, { status: 401 }), new Response(null, { status: 429, headers: { [ALERTED_HEADER]: "1" } })]) {
      expect(await withAuthAlert(request(), async () => response, deps)).toBe(response);
    }
    expect(post).not.toHaveBeenCalled();
  });

  it("posts a 5xx the API didn't post, without the query string, and passes the response on", async () => {
    const { deps, post } = setup();
    const response = new Response("error code: 1033", { status: 530 });
    expect(await withAuthAlert(request(), async () => response, deps)).toBe(response);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][0]).toBe(webhookUrl);
    expect(post.mock.calls[0][1]).toBe([
      "**Sign-in alert** from the site · www.example.org",
      "`GET /api/auth/get-session` → 530",
      "IP: 203.0.113.45",
      "Time: 14 Nov 2026, 12:00:00 WIB",
      "Error: error code: 1033",
    ].join("\n"));
  });

  it("posts when the API can't be reached, then rethrows", async () => {
    const { deps, post } = setup();
    const error = new TypeError("fetch failed", { cause: { code: "ENOTFOUND" } });
    await expect(withAuthAlert(request("/api/auth/sign-in/social"), async () => { throw error; }, deps)).rejects.toBe(error);
    expect(post.mock.calls[0][1]).toContain("`GET /api/auth/sign-in/social` → 502");
    expect(post.mock.calls[0][1]).toContain("Error: couldn't reach the API: TypeError: fetch failed (ENOTFOUND)");
  });

  it("posts once per path and status every 10 minutes, with the count held back", async () => {
    const { deps, post, advance } = setup();
    const fail = () => withAuthAlert(request(), async () => new Response(null, { status: 502 }), deps);
    for (let i = 0; i < 5; i++) { await fail(); advance(60_000); }
    expect(post).toHaveBeenCalledTimes(1);
    await withAuthAlert(request(), async () => new Response(null, { status: 503 }), deps);
    expect(post).toHaveBeenCalledTimes(2);
    advance(ALERT_WINDOW_MS);
    await fail();
    expect(post).toHaveBeenCalledTimes(3);
    expect(post.mock.calls[2][1]).toContain("Also 4 more of these since the last alert.");
  });

  it("lists the distinct IPs held back in the window with the next post (#621)", async () => {
    const { deps, post, advance } = setup();
    const fail = (ip: string) => withAuthAlert(request(undefined, ip), async () => new Response(null, { status: 502 }), deps);
    for (const ip of ["203.0.113.1", "203.0.113.2", "203.0.113.2", "2001:db8::3"]) { await fail(ip); advance(60_000); }
    advance(ALERT_WINDOW_MS);
    await fail("198.51.100.9");
    expect(post.mock.calls[1][1]).toContain("IP: 198.51.100.9");
    // The first failure posted with its own IP; the three held back came from two addresses.
    expect(post.mock.calls[0][1]).toContain("IP: 203.0.113.1");
    expect(post.mock.calls[1][1]).toContain("Also 3 more of these since the last alert.");
    expect(post.mock.calls[1][1]).toContain("IPs since the last alert: 2 (203.0.113.2, 2001:db8::3)");
  });
});
