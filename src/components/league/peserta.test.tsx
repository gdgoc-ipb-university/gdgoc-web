import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { pesertaHref, pesertaSectionAt } from "@/lib/league-peserta";
import { techLeague } from "@/lib/tech-league";
import { PesertaRegistration, PesertaShell, PesertaStatus } from "./peserta";

// Dashboard Peserta's shell (#512) against a fake backend and router, on 7 December 2026.
let signedIn = true;
let pathname = "/league/peserta";
const router = { replace: vi.fn(), push: vi.fn() };
const queries: Record<string, unknown> = {};
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => router }));
vi.mock("@/lib/backend/hooks", () => ({
  useBackendAuth: () => ({ isLoading: false, isAuthenticated: signedIn }),
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : queries[getFunctionName(ref)],
  useMutation: () => vi.fn(async () => null),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn(), useSession: () => ({ data: { user: { email: "rania@example.com", image: null } } }) } }));

const profile = { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" } as const;
const member = (id: string, name: string, extra: object = {}) => ({ _id: id, name, captain: false, you: false, joinedAt: 1, profile: true, ...extra });
const team = {
  _id: "t1", name: "Tim Hujan", track: "software", trackName: "Software Development", captain: true, inviteCode: "ABCD2345", trackLocked: false, accepted: false, withdrawnAt: null, works: { submittedAt: null, changed: false }, documents: { needed: 6, accepted: 0, waiting: 6, again: 0, missing: 0, complete: false, submitted: true },
  standing: "complete", size: { min: 2, max: 4 }, lock: null, registration: null, paid: null,
  members: [member("m1", "Rania Putri", { captain: true, you: true }), member("m2", "Bima Sakti")],
};
const mine = (extra: object = {}) => ({ eligible: true as const, openEarly: false, paymentConfigured: true, paymentTest: false, member: false, profile, team, ...extra });
const menu = () => screen.getByRole("navigation", { name: "Menu Dashboard Peserta" });
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(Date.parse("2026-12-07T14:30:00+07:00")); });
afterEach(() => { cleanup(); vi.useRealTimers(); signedIn = true; pathname = "/league/peserta"; router.replace.mockClear(); router.push.mockClear(); for (const key of Object.keys(queries)) delete queries[key]; });

// The tests set the guidebooks they need; each starts from none set, whatever the season's are.
const seasonBooks = { ...techLeague.guidebooks };
beforeEach(() => { Object.assign(techLeague.guidebooks, { general: null, software: null, uiux: null, business: null }); });
afterEach(() => { Object.assign(techLeague.guidebooks, seasonBooks); });

describe("Dashboard Peserta's sections", () => {
  it("finds the section of a path on the league host and under the preview prefix", () => {
    expect([pesertaSectionAt("/peserta"), pesertaSectionAt("/league/peserta/"), pesertaSectionAt("/league/peserta/pendaftaran"), pesertaSectionAt("/league/daftar")]).toEqual(["status", "status", "pendaftaran", null]);
    expect(pesertaHref("pendaftaran")).toBe("/league/peserta/pendaftaran");
  });
});

describe("Dashboard Peserta", () => {
  it("greets the participant by first name, and marks the section in view in its menu", async () => {
    queries["league:mine"] = mine();
    const { container } = render(<PesertaShell><PesertaStatus /></PesertaShell>);
    expect(container.textContent).toContain("Halo, Rania.");
    expect(within(menu()).getByRole("link", { name: "Status Tim" }).getAttribute("aria-current")).toBe("page");
    expect(within(menu()).getByRole("link", { name: "Pendaftaran" }).getAttribute("aria-current")).toBeNull();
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

  it("shows the frame and its sections at once while the account is read, with one quiet status", async () => {
    pathname = "/league/peserta/karya";
    const { container } = render(<PesertaShell><PesertaStatus /></PesertaShell>);
    expect(screen.getByRole("status").textContent).toContain("Menghubungkan akunmu");
    expect(within(menu()).getByRole("link", { name: "Karya" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("complementary", { name: "Dashboard Peserta" })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.queryByRole("button", { name: "Keluar" })).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
    await accessible(container);
  });

  it("keeps the same pass from loading to the section, so it swings in only once", () => {
    const { rerender } = render(<PesertaShell><PesertaStatus /></PesertaShell>);
    const pass = screen.getByRole("complementary", { name: "Dashboard Peserta" });
    queries["league:mine"] = mine();
    rerender(<PesertaShell><PesertaStatus /></PesertaShell>);
    expect(screen.getByRole("heading", { level: 1, name: "Halo, Rania." })).toBeTruthy();
    expect(screen.getByRole("complementary", { name: "Dashboard Peserta" })).toBe(pass);
  });

  it("puts the account at the rail's foot: name, email, Kapten or Anggota, and signing out", () => {
    queries["league:mine"] = mine();
    render(<PesertaShell><PesertaStatus /></PesertaShell>);
    const rail = screen.getByRole("complementary", { name: "Dashboard Peserta" });
    expect(within(rail).getByText("Rania Putri")).toBeTruthy();
    expect(within(rail).getByText("rania@example.com")).toBeTruthy();
    expect(within(rail).getByText("Kapten")).toBeTruthy();
    expect(within(rail).getByRole("button", { name: "Keluar" })).toBeTruthy();
    expect(within(rail).getByRole("switch", { name: "Animasi" })).toBeTruthy();
    expect(within(menu()).getByRole("link", { name: "Jadwal" }).getAttribute("href")).toBe("/league/jadwal");
    expect(within(menu()).getByRole("link", { name: "Tanya jawab" }).getAttribute("href")).toBe("/league/faq");
    cleanup();
    queries["league:mine"] = mine({ team: { ...team, captain: false, inviteCode: null } });
    render(<PesertaShell><PesertaStatus /></PesertaShell>);
    expect(within(screen.getByRole("complementary", { name: "Dashboard Peserta" })).getByText("Anggota")).toBeTruthy();
  });

  it("shows the team card and the next action with its countdown in the rail, the same as Langkah berikutnya", () => {
    queries["league:mine"] = mine();
    render(<PesertaShell><PesertaStatus /></PesertaShell>);
    const rail = screen.getByRole("complementary", { name: "Dashboard Peserta" });
    expect(within(rail).getByText("Tim Hujan")).toBeTruthy();
    expect(within(rail).getByText("Software Development")).toBeTruthy();
    // Printed as everywhere else, in two groups of four; the code itself has no dash.
    expect(within(rail).getByText("ABCD-2345")).toBeTruthy();
    const title = screen.getByRole("heading", { level: 2, name: "Daftarkan timmu" }).textContent!;
    const next = within(rail).getByRole("link", { name: new RegExp(`^${title}`) });
    expect(next.getAttribute("href")).toBe("/league/peserta/pendaftaran");
    expect(next.textContent).toMatch(/Sebelum .*WIB/);
    expect(next.textContent).toContain("lagi");
    cleanup();
    queries["league:mine"] = mine({ team: { ...team, captain: false, inviteCode: null, members: [member("m1", "Rania Putri", { captain: true }), member("m2", "Bima Sakti", { you: true })] } });
    render(<PesertaShell><PesertaStatus /></PesertaShell>);
    const teammate = screen.getByRole("complementary", { name: "Dashboard Peserta" });
    expect(within(teammate).queryByText(/ABCD/)).toBeNull();
    expect(within(teammate).getByText("Kapten").textContent).toBe("Kapten Rania Putri");
  });

  it("prints the team's category's guidebook on the pass, or when it comes (#512)", () => {
    queries["league:mine"] = mine();
    render(<PesertaShell><PesertaStatus /></PesertaShell>);
    expect(within(screen.getByRole("complementary", { name: "Dashboard Peserta" })).getByText("Guidebook dibagikan di sini setelah terbit.")).toBeTruthy();
    cleanup();
    const books = { ...techLeague.guidebooks };
    Object.assign(techLeague.guidebooks, { general: "https://drive.google.com/file/d/1Umum/view" });
    try {
      queries["league:mine"] = mine();
      render(<PesertaShell><PesertaStatus /></PesertaShell>);
      const rail = screen.getByRole("complementary", { name: "Dashboard Peserta" });
      expect(within(rail).getByRole("link", { name: "Lihat guidebook Software Development" }).getAttribute("target")).toBe("_blank");
      expect(within(rail).getByRole("link", { name: "Unduh guidebook Software Development" }).getAttribute("href")).toBe("https://drive.google.com/uc?export=download&id=1Umum");
    } finally {
      Object.assign(techLeague.guidebooks, books);
    }
  });

  it("opens the rail as a drawer from the Menu button, and closes it from Tutup, on Escape, on the page and on a link", async () => {
    queries["league:mine"] = mine();
    const { container } = render(<PesertaShell><PesertaStatus /></PesertaShell>);
    const user = userEvent.setup();
    const button = screen.getByRole("button", { name: "Menu" });
    const rail = screen.getByRole("complementary", { name: "Dashboard Peserta" });
    expect(button.getAttribute("aria-controls")).toBe(rail.id);
    await user.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(rail.getAttribute("data-open")).toBe("true");
    expect(document.activeElement).toBe(within(menu()).getByRole("link", { name: "Status Tim" }));
    // One close control, the top bar's button where Menu was.
    expect(screen.getAllByRole("button", { name: /Tutup/ })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Tutup" }));
    expect(rail.getAttribute("data-open")).toBe("false");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Menu" }));
    await user.click(button);
    await user.keyboard("{Escape}");
    expect(rail.getAttribute("data-open")).toBe("false");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Menu" }));
    await user.click(button);
    await user.click(container.querySelector(".peserta-backdrop")!);
    expect(rail.getAttribute("data-open")).toBe("false");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Menu" }));
    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(within(menu()).getByRole("link", { name: "Dokumen" }));
    expect(rail.getAttribute("data-open")).toBe("false");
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
