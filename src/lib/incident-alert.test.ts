import { describe, expect, it, vi } from "vitest";
import {
  ALERT_WINDOW_MS, alertMessage, callbackError, createThrottle, hostOf, isFailureStatus, pathOf, postAlert, responseError,
  scrub, thrownError, wibTime,
} from "./incident-alert";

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

  it("builds a message with the host, path, status, time, error and held-back count", () => {
    const message = alertMessage({
      source: "Convex", host: "convex-site.example.org", at: Date.UTC(2026, 10, 14, 5, 19, 41), suppressed: 12,
      failure: { method: "GET", path: "/api/auth/convex/jwks", status: 429, error: "Too many requests from 198.51.100.7" },
    });
    expect(message).toBe([
      "**Sign-in alert** from Convex · convex-site.example.org",
      "`GET /api/auth/convex/jwks` → 429",
      "Time: 14 Nov 2026, 12:19:41 WIB",
      "Error: Too many requests from 198.51.x.x",
      "Also 12 more of these since the last alert.",
    ].join("\n"));
    expect(alertMessage({ source: "the site", host: "h", at: 0, suppressed: 0, failure: { method: "GET", path: "/", status: 500, error: "" } }))
      .not.toContain("Also");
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
    expect(throttle.take("a", 0)).toEqual({ post: true, suppressed: 0 });
    expect(throttle.take("a", 1000)).toEqual({ post: false, suppressed: 0 });
    expect(throttle.take("a", 2000)).toEqual({ post: false, suppressed: 0 });
    expect(throttle.take("b", 2000)).toEqual({ post: true, suppressed: 0 });
    expect(throttle.take("a", ALERT_WINDOW_MS)).toEqual({ post: true, suppressed: 2 });
  });

  it("posts the message without mentions, and never throws", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    expect(await postAlert("https://discord.example/api/webhooks/1/x", "hello", fetcher)).toBe(204);
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({ content: "hello", allowed_mentions: { parse: [] } });
    expect(await postAlert("https://discord.example", "hello", (async () => { throw new Error("down"); }) as typeof fetch)).toBe(0);
  });
});
