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
  const claim = vi.fn<(key: string, held: number) => Promise<{ post: boolean; suppressed: number }>>(async () => ({ post: true, suppressed: 0 }));
  const post = vi.fn<(content: string) => Promise<number>>(async () => 204);
  const wrapped = alertingHandler(handler, { webhookUrl: "https://discord.example/x", host: "convex-site.example.org", claim, post, now: () => now }, new Map());
  return { wrapped, claim, post, advance: (ms: number) => { now += ms; } };
}

describe("incident alert throttle table", () => {
  it("posts a key once per window and carries the held-back count to the next post", async () => {
    vi.useFakeTimers({ now: start });
    const t = convexTest(schema, modules);
    const claim = (held: number) => t.mutation(internal.incidents.claim, { key: "/api/auth/convex/jwks 429", held });
    expect(await claim(0)).toEqual({ post: true, suppressed: 0 });
    vi.setSystemTime(start + 60_000);
    expect(await claim(7)).toEqual({ post: false, suppressed: 0 });
    vi.setSystemTime(start + 120_000);
    expect(await claim(2)).toEqual({ post: false, suppressed: 0 });
    vi.setSystemTime(start + ALERT_WINDOW_MS);
    expect(await claim(3)).toEqual({ post: true, suppressed: 7 + 1 + 2 + 1 + 3 });
    expect(await t.mutation(internal.incidents.claim, { key: "/api/auth/get-session 500", held: 0 })).toEqual({ post: true, suppressed: 0 });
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
    expect(claim).toHaveBeenCalledWith("/api/auth/convex/jwks 429", 0);
    expect(post.mock.calls[0][0]).toBe([
      "**Sign-in alert** from Convex · convex-site.example.org",
      "`GET /api/auth/convex/jwks` → 429",
      "Time: 14 Nov 2026, 12:00:00 WIB",
      "Error: Too many requests. Please try again later.",
    ].join("\n"));
  });

  it("asks the table at most once a minute per key and hands over what it held back", async () => {
    const { wrapped, claim, advance } = harness(async () => new Response(null, { status: 500 }));
    for (let i = 0; i < 4; i++) { await wrapped(new Request(`${site}/api/auth/get-session`)); advance(10_000); }
    expect(claim).toHaveBeenCalledTimes(1);
    advance(CLAIM_EVERY_MS);
    await wrapped(new Request(`${site}/api/auth/get-session`));
    expect(claim).toHaveBeenCalledTimes(2);
    expect(claim.mock.calls[1]).toEqual(["/api/auth/get-session 500", 3]);
  });

  it("doesn't post when the table says the key was posted recently", async () => {
    const { wrapped, claim, post } = harness(async () => new Response(null, { status: 503 }));
    claim.mockResolvedValueOnce({ post: false, suppressed: 0 });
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
    expect(server.claim).toHaveBeenCalledWith("/api/auth/callback/google unable_to_get_user_info", 0);
    expect(server.post.mock.calls[0][0]).toContain("Error: callback sent the member to the error page: unable_to_get_user_info");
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
