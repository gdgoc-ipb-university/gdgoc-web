/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import { alertingHandler, CLAIM_EVERY_MS, withAuthAlerts } from "./incidents";
import schema from "./schema";
import { ALERT_WINDOW_MS, ALERTED_HEADER } from "../src/lib/incident-alert";

const modules = import.meta.glob("./**/*.ts");
const site = "https://convex-site.example.org";
const start = Date.UTC(2026, 10, 14, 5, 0, 0);

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

function harness(handler: (request: Request) => Promise<Response>) {
  let now = start;
  const claim = vi.fn<(key: string, held: number, ips: string[], ip: string | null) => Promise<{ post: boolean; suppressed: number; heldIps: string[] }>>(
    async () => ({ post: true, suppressed: 0, heldIps: [] }));
  const post = vi.fn<(content: string) => Promise<number>>(async () => 204);
  const wrapped = alertingHandler(handler, { webhookUrl: "https://discord.example/x", host: "convex-site.example.org", claim, post, now: () => now }, new Map());
  return { wrapped, claim, post, advance: (ms: number) => { now += ms; } };
}

describe("incident alert throttle table", () => {
  it("posts a key once per window and carries the held-back count to the next post", async () => {
    vi.useFakeTimers({ now: start });
    const t = convexTest(schema, modules);
    const claim = (held: number, ips: string[] = [], ip?: string) =>
      t.mutation(internal.incidents.claim, { key: "/api/auth/convex/jwks 429", held, ips, ...(ip ? { ip } : {}) });
    expect(await claim(0, [], "203.0.113.1")).toEqual({ post: true, suppressed: 0, heldIps: [] });
    vi.setSystemTime(start + 60_000);
    expect(await claim(7, ["203.0.113.2"], "203.0.113.3")).toEqual({ post: false, suppressed: 0, heldIps: [] });
    vi.setSystemTime(start + 120_000);
    expect(await claim(2, ["203.0.113.2"], "2001:db8::4")).toEqual({ post: false, suppressed: 0, heldIps: [] });
    vi.setSystemTime(start + ALERT_WINDOW_MS);
    // The posting failure's own IP goes on its IP line, not in the held-back list.
    expect(await claim(3, ["198.51.100.5"], "198.51.100.6")).toEqual({
      post: true, suppressed: 7 + 1 + 2 + 1 + 3, heldIps: ["203.0.113.2", "203.0.113.3", "2001:db8::4", "198.51.100.5"],
    });
    vi.setSystemTime(start + ALERT_WINDOW_MS + 60_000);
    expect(await claim(0, [], "198.51.100.7")).toEqual({ post: false, suppressed: 0, heldIps: [] });
    vi.setSystemTime(start + 2 * ALERT_WINDOW_MS);
    expect(await claim(0)).toEqual({ post: true, suppressed: 1, heldIps: ["198.51.100.7"] });
    expect(await t.mutation(internal.incidents.claim, { key: "/api/auth/get-session 500", held: 0 })).toEqual({ post: true, suppressed: 0, heldIps: [] });
  });
});

describe("auth handler alerts", () => {
  it("runs nothing extra when the request succeeds or fails for the client", async () => {
    for (const status of [200, 302, 401, 404]) {
      const response = new Response(null, { status, headers: status === 302 ? { location: "/dashboard" } : {} });
      const { wrapped, claim, post } = harness(async () => response);
      expect(await wrapped(new Request(`${site}/api/auth/get-session`))).toBe(response);
      expect(claim).not.toHaveBeenCalled();
      expect(post).not.toHaveBeenCalled();
    }
  });

  it("posts a JWKS 429 and marks the response", async () => {
    const { wrapped, claim, post } = harness(async () => Response.json({ message: "Too many requests. Please try again later." }, { status: 429 }));
    const response = await wrapped(new Request(`${site}/api/auth/convex/jwks`));
    expect(response.status).toBe(429);
    expect(response.headers.get(ALERTED_HEADER)).toBe("1");
    expect(await response.json()).toEqual({ message: "Too many requests. Please try again later." });
    expect(claim).toHaveBeenCalledWith("/api/auth/convex/jwks 429", 0, [], null);
    // The message's layout is covered in incident-alert.test.ts.
    expect(post.mock.calls[0][0]).toContain("`GET /api/auth/convex/jwks` → 429");
    expect(post.mock.calls[0][0]).toContain("Too many requests. Please try again later.");
  });

  it("asks the table at most once a minute per key and hands over what it held back", async () => {
    const { wrapped, claim, advance } = harness(async () => new Response(null, { status: 500 }));
    for (let i = 0; i < 4; i++) { await wrapped(new Request(`${site}/api/auth/get-session`)); advance(10_000); }
    expect(claim).toHaveBeenCalledTimes(1);
    advance(CLAIM_EVERY_MS);
    await wrapped(new Request(`${site}/api/auth/get-session`));
    expect(claim).toHaveBeenCalledTimes(2);
    expect(claim.mock.calls[1]).toEqual(["/api/auth/get-session 500", 3, [], null]);
  });

  it("shows the IP the limiter keys on, and hands the table the IPs it held back (#621)", async () => {
    const { wrapped, claim, post, advance } = harness(async () => Response.json({ message: "Too many requests. Please try again later." }, { status: 429 }));
    const from = (ip: string) => new Request(`${site}/api/auth/link-social`, { method: "POST", headers: { "x-gdgoc-client-ip": ip, "x-forwarded-for": `${ip}, 172.70.1.1` } });
    await wrapped(from("203.0.113.45"));
    expect(claim).toHaveBeenLastCalledWith("/api/auth/link-social 429", 0, [], "203.0.113.45");
    expect(post.mock.calls[0][0]).toContain("IP: 203.0.113.45");
    for (const ip of ["203.0.113.46", "203.0.113.46", "2001:db8::7"]) { advance(10_000); await wrapped(from(ip)); }
    advance(CLAIM_EVERY_MS);
    claim.mockResolvedValueOnce({ post: true, suppressed: 3, heldIps: ["203.0.113.46", "2001:db8::7"] });
    await wrapped(from("198.51.100.8"));
    expect(claim).toHaveBeenLastCalledWith("/api/auth/link-social 429", 3, ["203.0.113.46", "2001:db8::7"], "198.51.100.8");
    expect(post.mock.calls[1][0]).toContain("IP: 198.51.100.8");
    expect(post.mock.calls[1][0]).toContain("IPs since the last alert: 2 (203.0.113.46, 2001:db8::7)");
  });

  it("doesn't post when the table says the key was posted recently", async () => {
    const { wrapped, claim, post } = harness(async () => new Response(null, { status: 503 }));
    claim.mockResolvedValueOnce({ post: false, suppressed: 0, heldIps: [] });
    await wrapped(new Request(`${site}/api/auth/get-session`));
    expect(post).not.toHaveBeenCalled();
  });

  it("answers 500 and posts when the handler throws", async () => {
    const { wrapped, post } = harness(async () => { throw new Error("Documents read from or written to the \"rateLimit\" table changed"); });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await wrapped(new Request(`${site}/api/auth/convex/token`));
    expect(response.status).toBe(500);
    expect(response.headers.get(ALERTED_HEADER)).toBe("1");
    expect(post.mock.calls[0][0]).toContain("Error: Error: Documents read from or written to the \"rateLimit\" table changed");
    error.mockRestore();
  });

  it("posts a callback sent to the error page for a server reason, not for a state mismatch", async () => {
    const redirect = (error: string) => async () => new Response(null, { status: 302, headers: { location: `https://www.example.org/api/auth/error?error=${error}` } });
    const server = harness(redirect("unable_to_get_user_info"));
    const response = await server.wrapped(new Request(`${site}/api/auth/callback/google?code=secret-code&state=s`));
    expect(response.status).toBe(302);
    expect(server.claim).toHaveBeenCalledWith("/api/auth/callback/google unable_to_get_user_info", 0, [], null);
    expect(server.post.mock.calls[0][0]).toContain("unable_to_get_user_info");
    expect(server.post.mock.calls[0][0]).not.toContain("secret-code");
    const browser = harness(redirect("state_mismatch"));
    await browser.wrapped(new Request(`${site}/api/auth/callback/google?code=c&state=s`));
    expect(browser.claim).not.toHaveBeenCalled();
  });

  it("keeps a post failure from breaking the response", async () => {
    const { wrapped, claim } = harness(async () => new Response(null, { status: 500 }));
    claim.mockRejectedValueOnce(new Error("occ"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await wrapped(new Request(`${site}/api/auth/get-session`))).status).toBe(500);
    error.mockRestore();
  });

  it("leaves auth unchanged without a webhook URL or outside an HTTP action", () => {
    const handler = async () => new Response(null);
    const auth = { handler, options: {} };
    vi.stubEnv("INCIDENT_WEBHOOK_URL", undefined);
    expect(withAuthAlerts(() => auth)({ runMutation: vi.fn() } as never)).toBe(auth);
    vi.stubEnv("INCIDENT_WEBHOOK_URL", "https://discord.example/x");
    expect(withAuthAlerts(() => auth)({} as never)).toBe(auth);
    const wrapped = withAuthAlerts(() => auth)({ runMutation: vi.fn() } as never);
    expect(wrapped.handler).not.toBe(handler);
    expect(wrapped.options).toBe(auth.options);
  });
});
