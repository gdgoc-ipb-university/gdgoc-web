import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memberOprecStatus, oprecRevalidate } from "./member-oprec-status";

const reply = (body: unknown, status = 200) => vi.fn(async () => Response.json(body, { status }));

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test"));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("the member oprec for server-rendered pages (#464)", () => {
  it("reads memberOprec.status from the API, cached by Next", async () => {
    const fetch = reply({ open: true, message: "Batch 2 dibuka.", leagueOpenEarly: false });
    vi.stubGlobal("fetch", fetch);
    expect(await memberOprecStatus()).toEqual({ open: true, message: "Batch 2 dibuka." });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit & { next: { revalidate: number } }];
    expect(url).toBe("https://api.example.test/memberOprec/status");
    expect(init.next.revalidate).toBe(oprecRevalidate);
  });

  it("shows closed when the API can't answer, as in a build with placeholder URLs", async () => {
    const closed = { open: false, message: null };
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    expect(await memberOprecStatus()).toEqual(closed);
    vi.stubGlobal("fetch", reply({ code: "NOT_FOUND", message: "Tidak ditemukan." }, 404));
    expect(await memberOprecStatus()).toEqual(closed);
    vi.stubGlobal("fetch", reply(null));
    expect(await memberOprecStatus()).toEqual(closed);
    vi.stubEnv("NEXT_PUBLIC_API_URL", "");
    expect(await memberOprecStatus()).toEqual(closed);
  });

  it("drops an empty message", async () => {
    vi.stubGlobal("fetch", reply({ open: false, message: "", leagueOpenEarly: false }));
    expect(await memberOprecStatus()).toEqual({ open: false, message: null });
  });
});
