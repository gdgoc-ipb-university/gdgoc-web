import { describe, expect, it } from "vitest";
import { CLIENT_IP_HEADER, clientIp, withClientIp } from "gdgoc-api/packages/shared/src/lib/client-ip";

const SITE = "https://www.gdgocipb.com";

describe("client IP for the auth route", () => {
  it("prefers cf-connecting-ip, then x-real-ip, then the first x-forwarded-for entry", () => {
    const all = { "cf-connecting-ip": "203.0.113.7", "x-real-ip": "198.51.100.4", "x-forwarded-for": "192.0.2.9, 10.0.0.1" };
    expect(clientIp(new Headers(all))).toBe("203.0.113.7");
    expect(clientIp(new Headers({ ...all, "cf-connecting-ip": "" }))).toBe("198.51.100.4");
    expect(clientIp(new Headers({ "x-forwarded-for": " 192.0.2.9 , 10.0.0.1" }))).toBe("192.0.2.9");
    expect(clientIp(new Headers({ "cf-connecting-ip": "2001:db8::1" }))).toBe("2001:db8::1");
    expect(clientIp(new Headers())).toBeNull();
  });

  it("always replaces a client-sent header, and removes it when no IP is known", async () => {
    const spoofed = await withClientIp(new Request(SITE, { headers: { [CLIENT_IP_HEADER]: "1.1.1.1", "cf-connecting-ip": "203.0.113.7" } }));
    expect(spoofed.headers.get(CLIENT_IP_HEADER)).toBe("203.0.113.7");
    const unknown = await withClientIp(new Request(SITE, { headers: { [CLIENT_IP_HEADER]: "1.1.1.1" } }));
    expect(unknown.headers.has(CLIENT_IP_HEADER)).toBe(false);
  });

  it("leaves cf-connecting-ip out of the forwarded request, which Cloudflare refuses from a non-Cloudflare client", async () => {
    const forwarded = await withClientIp(new Request(SITE, { headers: { "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "203.0.113.7" } }));
    expect(forwarded.headers.has("cf-connecting-ip")).toBe(false);
    expect(forwarded.headers.get(CLIENT_IP_HEADER)).toBe("203.0.113.7");
    expect(forwarded.headers.get("x-forwarded-for")).toBe("203.0.113.7");
  });

  /**
   * A request like the one Next's production server hands the route: it passes `instanceof Request`, but this realm's
   * Request constructor didn't build it, so `new Request(it, …)` throws (#297). Only its public members work.
   */
  function foreignRequest(url: string, init: { method: string; headers: Record<string, string>; body?: string }) {
    const inner = new Request(url, init);
    return Object.create(Request.prototype, {
      url: { value: inner.url }, method: { value: inner.method }, headers: { value: inner.headers },
      arrayBuffer: { value: () => inner.arrayBuffer() },
    }) as Request;
  }

  it("forwards a request that this realm's Request constructor can't copy", async () => {
    const headers = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.7", [CLIENT_IP_HEADER]: "1.1.1.1" };
    const post = foreignRequest(`${SITE}/api/auth/sign-in/social`, { method: "POST", headers, body: '{"provider":"google"}' });
    expect(() => new Request(post, {})).toThrow();
    const forwarded = await withClientIp(post);
    expect(forwarded.method).toBe("POST");
    expect(forwarded.url).toBe(`${SITE}/api/auth/sign-in/social`);
    expect(forwarded.headers.get(CLIENT_IP_HEADER)).toBe("203.0.113.7");
    expect(await forwarded.text()).toBe('{"provider":"google"}');
    const get = await withClientIp(foreignRequest(`${SITE}/api/auth/get-session`, { method: "GET", headers: { "x-real-ip": "198.51.100.4" } }));
    expect(get.method).toBe("GET");
    expect(get.headers.get(CLIENT_IP_HEADER)).toBe("198.51.100.4");
    expect(get.body).toBeNull();
  });

  it("keeps the method, URL, other headers and a streamed body", async () => {
    const body = new ReadableStream({ start(controller) {
      controller.enqueue(new TextEncoder().encode('{"provider":'));
      controller.enqueue(new TextEncoder().encode('"google"}'));
      controller.close();
    } });
    const original = new Request(`${SITE}/api/auth/sign-in/social?x=1`, {
      method: "POST", body, duplex: "half", headers: { "content-type": "application/json", cookie: "a=1", "cf-connecting-ip": "203.0.113.7" },
    } as RequestInit);
    const forwarded = await withClientIp(original);
    expect(forwarded.method).toBe("POST");
    expect(forwarded.url).toBe(`${SITE}/api/auth/sign-in/social?x=1`);
    expect(forwarded.headers.get("cookie")).toBe("a=1");
    expect(forwarded.headers.get("content-type")).toBe("application/json");
    expect(await forwarded.text()).toBe('{"provider":"google"}');
  });
});
