// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, HEAD } from "@/app/api/g.js/route";
import { POST } from "@/app/api/g/route";

const send = vi.fn<typeof fetch>();
const body = JSON.stringify({ type: "event", payload: { website: "www", url: "/" } });
const post = (text = body, headers = {}) => POST(new Request("https://site.test/api/g", {
  method: "POST", headers: { "content-type": "application/json", ...headers }, body: text,
}));

beforeEach(() => {
  vi.stubGlobal("fetch", send.mockReset());
  vi.stubEnv("ANALYTICS_ORIGIN", "https://counter.test");
  vi.stubEnv("NEXT_PUBLIC_ANALYTICS_WWW_ID", "www");
  vi.stubEnv("NEXT_PUBLIC_ANALYTICS_LEAGUE_ID", "league");
  vi.stubEnv("ANALYTICS_ACCESS_CLIENT_ID", undefined);
  vi.stubEnv("ANALYTICS_ACCESS_CLIENT_SECRET", undefined);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

it.each(["ANALYTICS_ORIGIN", "NEXT_PUBLIC_ANALYTICS_WWW_ID", "NEXT_PUBLIC_ANALYTICS_LEAGUE_ID"])("disables both routes without %s", async key => {
  vi.stubEnv(key, "");
  expect([HEAD().status, (await GET()).status, (await post()).status]).toEqual([404, 404, 404]);
  expect(send).not.toHaveBeenCalled();
});

it("shares one script fetch for an hour, not upstream cookies, redirects or error pages", async () => {
  vi.useFakeTimers();
  vi.stubEnv("ANALYTICS_ACCESS_CLIENT_ID", "client");
  vi.stubEnv("ANALYTICS_ACCESS_CLIENT_SECRET", "fixture");
  send.mockResolvedValueOnce(new Response("run()", { headers: { "content-type": "text/javascript", "set-cookie": "private" } }));
  const [a, b] = await Promise.all([GET(), GET()]);
  expect([await a.text(), await b.text()]).toEqual(["run()", "run()"]);
  expect(a.headers.get("cache-control")).toBe("public, max-age=3600");
  expect(a.headers.has("set-cookie")).toBe(false);
  expect(send).toHaveBeenCalledTimes(1);
  expect(String(send.mock.calls[0][0])).toBe("https://counter.test/g.js");
  expect(new Headers(send.mock.calls[0][1]?.headers).get("cf-access-client-secret")).toBe("fixture");
  vi.advanceTimersByTime(3600_000);
  send.mockResolvedValueOnce(new Response("private", { status: 302 })).mockRejectedValueOnce(Error("offline"));
  expect((await GET()).status).toBe(502);
  expect((await GET()).status).toBe(502);
  expect(send).toHaveBeenCalledTimes(3);
});

it.each([[false, false], [true, false], [false, true], [true, true]])("uses only trusted IP and a complete Access pair (%s, %s)", async (id, secret) => {
  if (id) vi.stubEnv("ANALYTICS_ACCESS_CLIENT_ID", "client");
  if (secret) vi.stubEnv("ANALYTICS_ACCESS_CLIENT_SECRET", "fixture");
  send.mockResolvedValue(new Response("private upstream info", { status: 429, headers: { "set-cookie": "private" } }));
  const response = await post(body, { "cf-connecting-ip": "192.0.2.1", "x-gdgoc-client-ip": "spoof", "user-agent": "browser", cookie: "private" });
  expect(response.status).toBe(429);
  expect(await response.text()).toBe("");
  expect([...response.headers]).toEqual([]);
  const [url, init] = send.mock.calls[0];
  expect(String(url)).toBe("https://counter.test/api/g");
  expect(init).toMatchObject({ method: "POST", body, redirect: "manual" });
  expect(Object.fromEntries(new Headers(init?.headers))).toEqual({
    "x-gdgoc-client-ip": "192.0.2.1", "user-agent": "browser", "content-type": "application/json",
    ...(id && secret ? { "cf-access-client-id": "client", "cf-access-client-secret": "fixture" } : {}),
  });
});

it("limits actual bytes, rejects invalid JSON and never trusts an IP override", async () => {
  const full = body.padEnd(16384);
  send.mockResolvedValueOnce(new Response(null, { status: 204 })).mockRejectedValueOnce(Error("timeout"));
  expect((await post(full)).status).toBe(204);
  expect((await post(full.slice(0, -1) + "é")).status).toBe(413);
  expect((await post(body, { "content-length": "20000" })).status).toBe(413);
  expect((await post("{")).status).toBe(400);
  expect((await post(body, { "content-type": "text/plain" })).status).toBe(415);
  expect((await post('{"payload":{"ip":"spoof"}}', { "x-gdgoc-client-ip": "spoof" })).status).toBe(502);
  const init = send.mock.calls[1][1];
  expect(new Headers(init?.headers).has("x-gdgoc-client-ip")).toBe(false);
  expect(init?.body).not.toContain("spoof");
});
