import { describe, expect, it, vi } from "vitest";
import {
  addIps, ALERT_WINDOW_MS, alertMessage, callbackError, createThrottle, hostOf, isFailureStatus, limiterIp, MAX_HELD_IPS,
  pathOf, postAlert, responseError, safeIp, scrub, thrownError, visitorIp, wibTime,
} from "gdgoc-api/packages/shared/src/lib/incident-alert";
import { CLIENT_IP_HEADER } from "gdgoc-api/packages/shared/src/lib/client-ip";

describe("incident alert helpers", () => {
  it("counts server errors and rate limits as failures", () => {
    expect([500, 502, 503, 429].map(isFailureStatus)).toEqual([true, true, true, true]);
    expect([200, 302, 401, 403, 404].map(isFailureStatus)).toEqual([false, false, false, false, false]);
  });

  it("drops the query string and keeps the host", () => {
    expect(pathOf("https://www.example.org/api/auth/callback/google?code=abc&state=def")).toBe("/api/auth/callback/google");
    expect(pathOf("/api/auth/get-session?x=1")).toBe("/api/auth/get-session");
    expect(hostOf("https://convex-site.example.org")).toBe("convex-site.example.org");
    expect(hostOf(undefined)).toBe("unknown host");
  });

  it("removes emails, tokens, query strings, ids and most of an IP", () => {
    const text = "teman@example.com failed for eyJhbGciOiJ.eyJzdWIiOiIx.c2lnbmF0dXJl from 203.0.113.45 at https://x.example/cb?code=secret "
      + "session k3j4h5k6j7h8k9j0h1k2j3h4k5j6h7k8j9 via 2001:db8:85a3:0:0:8a2e:370:7334";
    const clean = scrub(text, 400);
    for (const secret of ["teman@", "eyJ", "113.45", "code=secret", "k3j4h5k6", "8a2e"]) expect(clean).not.toContain(secret);
    expect(clean).toContain("203.0.x.x");
    expect(clean).toContain("https://x.example/cb");
    expect(scrub("a".repeat(10) + " " + "b ".repeat(200)).length).toBeLessThanOrEqual(160);
  });

  it("writes the time in WIB", () => {
    expect(wibTime(Date.UTC(2026, 10, 14, 16, 10, 5))).toBe("14 Nov 2026, 23:10:05 WIB");
    expect(wibTime(Date.UTC(2026, 11, 31, 17, 0, 0))).toBe("1 Jan 2027, 00:00:00 WIB");
  });

  it("builds a message with the host, path, status, full IP, time, error, held-back count and IPs (#621)", () => {
    const message = alertMessage({
      source: "Convex", host: "convex-site.example.org", at: Date.UTC(2026, 10, 14, 5, 19, 41), suppressed: 12,
      failure: { method: "GET", path: "/api/auth/convex/jwks", status: 429, error: "Too many requests from 198.51.100.7" },
      ip: "198.51.100.7", heldIps: ["203.0.113.45", "2001:db8::7334"],
    });
    expect(message).toBe([
      "**Sign-in alert** from Convex · convex-site.example.org",
      "`GET /api/auth/convex/jwks` → 429",
      "IP: 198.51.100.7",
      "Time: 14 Nov 2026, 12:19:41 WIB",
      "Error: Too many requests from 198.51.x.x",
      "Also 12 more of these since the last alert.",
      "IPs since the last alert: 2 (203.0.113.45, 2001:db8::7334)",
    ].join("\n"));
    const quiet = alertMessage({ source: "the site", host: "h", at: 0, suppressed: 0, failure: { method: "GET", path: "/", status: 500, error: "" } });
    expect(quiet).toContain("IP: unknown");
    expect(quiet).not.toContain("Also");
    expect(quiet).not.toContain("IPs since");
  });

  it("lists at most ten held-back IPs and says when the kept list is full", () => {
    const many = Array.from({ length: MAX_HELD_IPS }, (_, i) => `10.0.${Math.floor(i / 250)}.${i % 250}`);
    const message = alertMessage({ source: "Convex", host: "h", at: 0, suppressed: 80, failure: { method: "GET", path: "/", status: 429, error: "" }, heldIps: many });
    expect(message).toContain(`IPs since the last alert: ${MAX_HELD_IPS} or more (10.0.0.0, 10.0.0.1,`);
    expect(message).toContain("10.0.0.9, …)");
    expect(message).not.toContain("10.0.0.10,");
  });

  it("shows only values that are an IP, so a header can't add Discord formatting", () => {
    expect(safeIp(" 203.0.113.45 ")).toBe("203.0.113.45");
    expect(safeIp("2001:db8::1")).toBe("2001:db8::1");
    for (const bad of ["**@everyone**", "1.2.3.4 <@1>", "`x`", "abcdef", "", null, undefined]) expect(safeIp(bad)).toBeNull();
    const message = alertMessage({ source: "Convex", host: "h", at: 0, suppressed: 0, failure: { method: "GET", path: "/", status: 429, error: "" }, ip: "[x](https://evil.example)", heldIps: ["@here"] });
    expect(message).toContain("IP: unknown");
    expect(message).not.toContain("evil");
    expect(message).not.toContain("@here");
  });

  it("reads the IP the limiter keys on in Convex, and the visitor's IP on the site", () => {
    expect(limiterIp(new Headers({ [CLIENT_IP_HEADER]: "203.0.113.45", "x-forwarded-for": "198.51.100.1, 172.70.1.1" }))).toBe("203.0.113.45");
    expect(limiterIp(new Headers({ "x-forwarded-for": "198.51.100.1, 172.70.1.1" }))).toBe("198.51.100.1");
    expect(limiterIp(new Headers())).toBeNull();
    expect(visitorIp(new Headers({ "cf-connecting-ip": "2001:db8::9", "x-forwarded-for": "198.51.100.1" }))).toBe("2001:db8::9");
    expect(visitorIp(new Headers({ "cf-connecting-ip": "nope" }))).toBeNull();
  });

  it("keeps each held-back IP once, up to the cap", () => {
    expect(addIps(["1.1.1.1"], ["1.1.1.1", null, "2.2.2.2"])).toEqual(["1.1.1.1", "2.2.2.2"]);
    const full = Array.from({ length: MAX_HELD_IPS }, (_, i) => `10.0.0.${i}`);
    expect(addIps(full, ["9.9.9.9"])).toHaveLength(MAX_HELD_IPS);
  });

  it("reads Better Auth's error code, its message, or the start of the body", async () => {
    expect(await responseError(Response.json({ code: "FAILED_TO_GET_SESSION", message: "x" }, { status: 500 }))).toBe("FAILED_TO_GET_SESSION");
    expect(await responseError(Response.json({ message: "Too many requests. Please try again later." }, { status: 429 })))
      .toBe("Too many requests. Please try again later.");
    expect(await responseError(new Response("error code: 1033", { status: 530 }))).toBe("error code: 1033");
    expect(await responseError(new Response(null, { status: 502, statusText: "Bad Gateway" }))).toBe("Bad Gateway");
    const response = Response.json({ code: "X" }, { status: 500 });
    await responseError(response);
    expect(await response.json()).toEqual({ code: "X" });
  });

  it("finds server-side callback errors and ignores the browser's", () => {
    const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });
    expect(callbackError("/api/auth/callback/google", redirect("https://www.example.org/api/auth/error?error=unable_to_get_user_info"))).toBe("unable_to_get_user_info");
    expect(callbackError("/api/auth/callback/google", redirect("/dashboard?error=invalid_code&error_description=x"))).toBe("invalid_code");
    expect(callbackError("/api/auth/callback/google", redirect("/api/auth/error?error=state_mismatch"))).toBeUndefined();
    expect(callbackError("/api/auth/callback/google", redirect("/api/auth/error?error=access_denied"))).toBeUndefined();
    expect(callbackError("/api/auth/callback/google", redirect("/dashboard"))).toBeUndefined();
    expect(callbackError("/api/auth/sign-in/social", redirect("/x?error=invalid_code"))).toBeUndefined();
  });

  it("names a thrown error with its cause code", () => {
    expect(thrownError(new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } }))).toBe("TypeError: fetch failed (ECONNREFUSED)");
    expect(thrownError("plain")).toBe("plain");
  });

  it("posts once per key in the window and counts the rest", () => {
    const throttle = createThrottle();
    expect(throttle.take("a", 0, "1.1.1.1")).toEqual({ post: true, suppressed: 0, heldIps: [] });
    expect(throttle.take("a", 1000, "2.2.2.2")).toEqual({ post: false, suppressed: 0, heldIps: [] });
    expect(throttle.take("a", 2000, "2.2.2.2")).toEqual({ post: false, suppressed: 0, heldIps: [] });
    expect(throttle.take("b", 2000)).toEqual({ post: true, suppressed: 0, heldIps: [] });
    expect(throttle.take("a", ALERT_WINDOW_MS, "3.3.3.3")).toEqual({ post: true, suppressed: 2, heldIps: ["2.2.2.2"] });
    expect(throttle.take("a", ALERT_WINDOW_MS + 1000)).toEqual({ post: false, suppressed: 0, heldIps: [] });
  });

  it("posts the message without mentions, and never throws", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    expect(await postAlert("https://discord.example/api/webhooks/1/x", "hello", fetcher)).toBe(204);
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({ content: "hello", allowed_mentions: { parse: [] } });
    expect(await postAlert("https://discord.example", "hello", (async () => { throw new Error("down"); }) as typeof fetch)).toBe(0);
  });
});
