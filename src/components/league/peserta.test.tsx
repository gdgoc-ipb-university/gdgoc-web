import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { pesertaHref, pesertaSectionAt, pesertaSections } from "@/lib/league-peserta";
import { PesertaRegistration, PesertaShell, PesertaStatus } from "./peserta";

// Dashboard Peserta's shell (#512) against a fake Convex and router, on 7 December 2026.
let signedIn = true;
let pathname = "/league/peserta";
const router = { replace: vi.fn(), push: vi.fn() };
const queries: Record<string, unknown> = {};
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => router }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isLoading: false, isAuthenticated: signedIn }),
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : queries[getFunctionName(ref)],
  useMutation: () => vi.fn(async () => null),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));

const profile = { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" } as const;
const member = (id: string, name: string, extra: object = {}) => ({ _id: id, name, captain: false, you: false, joinedAt: 1, profile: true, ...extra });
const team = {
  _id: "t1", name: "Tim Hujan", track: "software", trackName: "Software Development", captain: true, inviteCode: "ABCD2345", trackLocked: false,
  standing: "complete", size: { min: 2, max: 4 }, lock: null, registration: null, paid: null,
  members: [member("m1", "Rania Putri", { captain: true, you: true }), member("m2", "Bima Sakti")],
};
const mine = (extra: object = {}) => ({ eligible: true as const, openEarly: false, paymentConfigured: true, paymentTest: false, member: false, profile, team, ...extra });
const menu = () => screen.getByRole("navigation", { name: "Menu Dashboard Peserta" });
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(Date.parse("2026-12-07T09:30:00+07:00")); });
afterEach(() => { cleanup(); vi.useRealTimers(); signedIn = true; pathname = "/league/peserta"; router.replace.mockClear(); router.push.mockClear(); for (const key of Object.keys(queries)) delete queries[key]; });

describe("Dashboard Peserta's sections", () => {
  it("finds the section of a path on the league host and under the preview prefix", () => {
    expect(pesertaSections.map((section) => section.label)).toEqual(["Status Tim", "Pendaftaran", "Dokumen", "Karya", "Bantuan"]);
    expect([pesertaSectionAt("/peserta"), pesertaSectionAt("/league/peserta/"), pesertaSectionAt("/league/peserta/pendaftaran"), pesertaSectionAt("/league/daftar")]).toEqual(["status", "status", "pendaftaran", null]);
    expect(pesertaHref("pendaftaran")).toBe("/league/peserta/pendaftaran");
  });
});

describe("Dashboard Peserta", () => {
  it("names itself, greets the participant, and marks the section in view in its menu", async () => {
    queries["league:mine"] = mine();
    const { container } = render(<PesertaShell><PesertaStatus /></PesertaShell>);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Dashboard Peserta");
    expect(container.textContent).toContain("Halo, Rania. Langkah berikutnya, tenggatnya, dan keadaan timmu selalu ada di sini.");
    const links = within(menu()).getAllByRole("link");
    expect(links.slice(0, 2).map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("aria-current")])).toEqual([
      ["Status Tim", "/league/peserta", "page"], ["Pendaftaran", "/league/peserta/pendaftaran", null],
    ]);
    expect(screen.getByRole("region", { name: "Daftarkan timmu" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Tim" })).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
    await accessible(container);
  });

  it("shows the Pendaftaran step on its own page", () => {
    pathname = "/league/peserta/pendaftaran";
    queries["league:mine"] = mine();
    render(<PesertaShell><PesertaRegistration /></PesertaShell>);
    expect(within(menu()).getByRole("link", { name: "Pendaftaran" }).getAttribute("aria-current")).toBe("page");
    expect(document.body.textContent).toContain("Halo, Rania. Daftarkan timmu, bayar biaya pendaftaran, dan simpan buktinya di sini.");
    expect(screen.getByRole("button", { name: "Daftar" })).toBeTruthy();
    expect(screen.queryByText("LANGKAH BERIKUTNYA")).toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: "Tim" })).toBeNull();
  });

  it("links the chapter's member dashboard under its own name, and only for members", () => {
    queries["league:mine"] = mine();
    render(<PesertaShell><PesertaStatus /></PesertaShell>);
    expect(screen.queryByRole("link", { name: /Dashboard member/ })).toBeNull();
    cleanup();
    queries["league:mine"] = mine({ member: true });
    render(<PesertaShell><PesertaStatus /></PesertaShell>);
    expect(screen.getByRole("link", { name: /^Dashboard member GDGoC IPB/ }).getAttribute("href")).toBe("/dashboard");
  });

  it("opens a code typed in Status Tim as an invite on Daftar", async () => {
    queries["league:mine"] = mine({ team: null });
    render(<PesertaShell><PesertaStatus /></PesertaShell>);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^Kode undangan/), "abcd 2345");
    await user.click(screen.getByRole("button", { name: /^Buka undangan/ }));
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push.mock.calls[0][0]).toMatch(/^\/league\/daftar\?undangan=/);
  });

  it("waits with Gogo while the account is read", () => {
    render(<PesertaShell><PesertaStatus /></PesertaShell>);
    const waiting = screen.getByRole("status");
    expect(waiting.textContent).toBe("Menghubungkan akunmu…");
    expect(waiting.querySelector("img")?.getAttribute("src")).toBe("/league/art/gogo-idle.png");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("sends anyone signed out or without a participant profile to Daftar, with a link in case that fails", () => {
    for (const answer of [{ eligible: false, reason: "signedOut" }, { eligible: false, reason: "profile", prefill: { fromMember: false, values: {} }, teamName: null }]) {
      queries["league:mine"] = answer;
      render(<PesertaShell><PesertaStatus /></PesertaShell>);
      expect(router.replace).toHaveBeenLastCalledWith("/league/daftar");
      expect(screen.getByRole("link", { name: "Buka Daftar" }).getAttribute("href")).toBe("/league/daftar");
      expect(screen.queryByRole("navigation")).toBeNull();
      cleanup();
    }
    signedIn = false;
    render(<PesertaShell><PesertaStatus /></PesertaShell>);
    expect(router.replace).toHaveBeenCalledTimes(3);
  });
});
