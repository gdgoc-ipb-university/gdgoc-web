import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "../../app/api/auth/[...all]/route";
import { CLIENT_IP_HEADER } from "../client-ip";

// The route selects a backend at import time. Elysia must load without a Convex deployment.
vi.hoisted(() => {
  vi.stubEnv("NEXT_PUBLIC_BACKEND", "elysia");
  vi.stubEnv("NEXT_PUBLIC_CONVEX_SITE_URL", undefined);
});

const site = "https://league.example.test";
const api = "https://api.example.test";
const keyHeader = "x-gdgoc-forward-key";
const spoofed = {
  [keyHeader]: "from-browser", [CLIENT_IP_HEADER]: "192.0.2.5", "x-real-ip": "192.0.2.6", "x-forwarded-for": "192.0.2.7",
  "x-forwarded-host": "elsewhere.test", host: "elsewhere.test",
};

describe("the site's Better Auth route on Elysia", () => {
  const send = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", api);
    vi.stubEnv("AUTH_FORWARD_KEY", "site-to-api");
    vi.stubEnv("INCIDENT_WEBHOOK_URL", "");
    vi.stubGlobal("fetch", send);
  });
  afterEach(() => {
    send.mockReset();
    vi.unstubAllGlobals();
  });
  afterAll(() => { vi.unstubAllEnvs(); });

  it("keeps the POST bytes, cookies and CSRF headers, attesting only the edge IP", async () => {
    const body = '{ "provider":"google", "callbackURL":"/team" }';
    const auth = { origin: site, cookie: "a=1; b=2", "content-type": "application/json", "sec-fetch-site": "same-origin" };
    send.mockResolvedValue(new Response("{}"));
    await POST(new NextRequest(`${site}/api/auth/sign-in/social`, {
      method: "POST", body, headers: { ...auth, ...spoofed, "cf-connecting-ip": "2001:db8::1", connection: "close" },
    }));
    const [url, init] = send.mock.calls[0];
    expect(url).toBe(`${api}/api/auth/sign-in/social`);
    expect(init.method).toBe("POST");
    expect(await new Response(init.body).text()).toBe(body);
    const headers = new Headers(init.headers);
    for (const [name, value] of Object.entries(auth)) expect(headers.get(name)).toBe(value);
    expect(headers.get(CLIENT_IP_HEADER)).toBe("2001:db8::1");
    expect(headers.get(keyHeader)).toBe("site-to-api");
    for (const name of ["host", "x-forwarded-host", "x-real-ip", "x-forwarded-for", "cf-connecting-ip", "connection"]) {
      expect(headers.has(name)).toBe(false);
    }
  });

  it("returns the OAuth redirect and separate cookies, including the host-only expiry", async () => {
    const path = "/api/auth/callback/google?code=a%2Bb&state=1&state=2";
    const location = `${site}/team`;
    const headers = new Headers({ location, [keyHeader]: "site-to-api" });
    const session = "session=1; Domain=example.test; Path=/; Secure";
    const state = "state=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/";
    headers.append("set-cookie", session);
    headers.append("set-cookie", state);
    send.mockResolvedValue(new Response(null, { status: 302, headers }));
    const response = await GET(new NextRequest(`${site}${path}`, { headers: { "cf-connecting-ip": "203.0.113.7" } }));
    expect(send).toHaveBeenCalledExactlyOnceWith(`${api}${path}`, expect.objectContaining({ method: "GET", redirect: "manual", cache: "no-store" }));
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(location);
    expect(response.headers.has(keyHeader)).toBe(false);
    expect(response.headers.getSetCookie()).toEqual([session, state, "session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax; Secure"]);
  });

  it.each([["site-to-api", ""], ["site-to-api", "not-an-ip"], ["", "203.0.113.7"]])(
    "never passes browser credentials for the IP when key=%s and edge IP=%s", async (key, ip) => {
      vi.stubEnv("AUTH_FORWARD_KEY", key);
      send.mockResolvedValue(new Response("null"));
      const response = await GET(new NextRequest(`${site}/api/auth/get-session`, { headers: { ...spoofed, "cf-connecting-ip": ip } }));
      const headers = new Headers(send.mock.calls[0][1].headers);
      expect(headers.has(CLIENT_IP_HEADER)).toBe(false);
      expect(headers.has(keyHeader)).toBe(false);
      expect(await response.text()).toBe("null");
    },
  );

  it.each(["//elsewhere.test/api/auth/ok", "/api/auth/../other", "/api/auth/..%2fother"])("doesn't proxy %s", async (path) => {
    const response = await GET(new Request(`${site}${path}`, { headers: { "cf-connecting-ip": "203.0.113.7" } }));
    expect(response.status).toBe(404);
    expect(send).not.toHaveBeenCalled();
  });
});
