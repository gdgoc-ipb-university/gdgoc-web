import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memberOprecStatus, oprecRevalidate } from "./member-oprec-status";

const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example-123.convex.cloud"));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("the member oprec for server-rendered pages (#464)", () => {
  it("reads memberOprec.status from Convex's HTTP API, cached by Next for a minute", async () => {
    const fetch = reply({ status: "success", value: { open: true, message: "Batch 2 dibuka.", leagueOpenEarly: false } });
    vi.stubGlobal("fetch", fetch);
    expect(await memberOprecStatus()).toEqual({ open: true, message: "Batch 2 dibuka." });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit & { next: { revalidate: number } }];
    expect(url).toBe("https://example-123.convex.cloud/api/query");
    expect(JSON.parse(String(init.body))).toEqual({ path: "memberOprec:status", args: {}, format: "json" });
    expect(init.next.revalidate).toBe(oprecRevalidate);
    expect(oprecRevalidate).toBe(60);
  });

  it("shows closed when Convex can't answer, as in a build with placeholder URLs", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    expect(await memberOprecStatus()).toEqual({ open: false, message: null });
    vi.stubGlobal("fetch", reply({ code: "NotFound" }, 404));
    expect(await memberOprecStatus()).toEqual({ open: false, message: null });
    vi.stubGlobal("fetch", reply({ status: "error", errorMessage: "Could not find function" }));
    expect(await memberOprecStatus()).toEqual({ open: false, message: null });
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "");
    expect(await memberOprecStatus()).toEqual({ open: false, message: null });
  });

  it("drops an empty message", async () => {
    vi.stubGlobal("fetch", reply({ status: "success", value: { open: false, message: null } }));
    expect(await memberOprecStatus()).toEqual({ open: false, message: null });
  });
});
