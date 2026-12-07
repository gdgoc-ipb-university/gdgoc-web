import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { DashboardShell, manageItems } from "./shell";
import { permissions } from "@/lib/permissions";
import type { DashboardViewer } from "./viewer";
import { keysFor } from "./viewer.testing";

// An owner with every Kelola permission, the longest sidebar there is.
const viewer: DashboardViewer = { id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: "owner", active: true, onboarded: true, permissions: keysFor("owner"), roles: [], memberType: "core", division: "Technical", tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: true, photo: null, photoUploaded: false };

vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isLoading: false, isAuthenticated: true }),
  useQuery: () => current,
  useMutation: () => vi.fn(async () => null),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/profil", useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));
vi.mock("../brand-logo", () => ({ BrandLogo: () => <span>GDGoC IPB</span> }));

let current = viewer;
afterEach(() => { cleanup(); current = viewer; });

describe("dashboard sidebar", () => {
  it("lets the nav scroll past Lenis and keeps the account block outside it", () => {
    render(<DashboardShell><h1>Profil</h1></DashboardShell>);
    const sidebar = screen.getByRole("complementary", { name: "Dashboard" });
    const nav = within(sidebar).getByRole("navigation", { name: "Navigasi dashboard" });
    // Lenis leaves wheel events to the browser inside an element marked data-lenis-prevent.
    expect(nav.closest("[data-lenis-prevent]")).toBe(sidebar);
    const signOut = within(sidebar).getByRole("button", { name: "Keluar" });
    expect(nav.contains(signOut)).toBe(false);
    expect(nav.contains(within(sidebar).getByRole("link", { name: "Ke beranda situs" }))).toBe(false);
    expect(nav.contains(within(sidebar).getByText("me@example.com"))).toBe(false);
  });

  it("shows a Moderator Discord who isn't staff only Gogo under Kelola (#673)", () => {
    current = { ...viewer, role: "member", doorHelper: false, permissions: ["gogo.manage", "gogo.teachers.manage"], roles: ["Moderator Discord"] };
    render(<DashboardShell><h1>Profil</h1></DashboardShell>);
    const nav = screen.getByRole("navigation", { name: "Navigasi dashboard" });
    expect(within(within(nav).getByRole("list", { name: "Kelola" })).getAllByRole("link").map((link) => link.textContent)).toEqual(["Gogo"]);
  });

  it("shows the member's photo in the account block, and the initial without one", () => {
    current = { ...viewer, photo: "https://example.convex.cloud/api/storage/photo", photoUploaded: true };
    const { container, unmount } = render(<DashboardShell><h1>Profil</h1></DashboardShell>);
    expect(container.querySelector(".dash-account-identity img.account-avatar")?.getAttribute("src")).toBe("https://example.convex.cloud/api/storage/photo");
    unmount();
    current = viewer;
    const again = render(<DashboardShell><h1>Profil</h1></DashboardShell>);
    expect(again.container.querySelector(".dash-account-identity .account-avatar")?.textContent).toBe("S");
  });

  // Each key alone (#700): its Kelola item and nothing else, and no Kelola group for a key without a page of its own.
  const kelola = () => {
    const list = within(screen.getByRole("navigation", { name: "Navigasi dashboard" })).queryByRole("list", { name: "Kelola" });
    return list ? within(list).getAllByRole("link").map((link) => link.textContent) : [];
  };
  it.each(permissions)("shows a role holding only %s just its own Kelola item", (permission) => {
    current = { ...viewer, role: "member", doorHelper: false, permissions: [permission], roles: ["Peran Khusus"] };
    render(<DashboardShell><h1>Profil</h1></DashboardShell>);
    expect(kelola()).toEqual(manageItems.filter((item) => item.permission === permission).map((item) => item.label));
  });

  it("keeps Kehadiran for a door helper without a key, and shows a plain member no Kelola", () => {
    current = { ...viewer, role: "member", doorHelper: true, permissions: [], roles: [] };
    const { unmount } = render(<DashboardShell><h1>Profil</h1></DashboardShell>);
    expect(kelola()).toEqual(["Kehadiran"]);
    unmount();
    current = { ...viewer, role: "member", doorHelper: false, permissions: [], roles: [] };
    render(<DashboardShell><h1>Profil</h1></DashboardShell>);
    expect(kelola()).toEqual([]);
  });

  it("names the account's roles in its badge, Pemilik for owners and Member without a role", () => {
    const badge = () => document.querySelector(".dash-account-badges .dash-role")?.textContent;
    const { unmount } = render(<DashboardShell><h1>Profil</h1></DashboardShell>);
    expect(badge()).toBe("Pemilik");
    unmount();
    current = { ...viewer, role: "member", permissions: ["gogo.manage"], roles: ["Humas", "Moderator Discord", "Peninjau Apresiasi"] };
    const again = render(<DashboardShell><h1>Profil</h1></DashboardShell>);
    expect(badge()).toBe("Humas, Moderator Discord +1");
    again.unmount();
    current = { ...viewer, role: "member", permissions: [], roles: [] };
    render(<DashboardShell><h1>Profil</h1></DashboardShell>);
    expect(badge()).toBe("Member");
  });

  it("keeps the focus in the phone menu while it is open, and gives it back to Menu (#686)", () => {
    const { container } = render(<DashboardShell><h1>Profil</h1></DashboardShell>);
    const body = container.querySelector(".dash-body")!;
    const menu = screen.getByRole("button", { name: "Menu" });
    expect(body.hasAttribute("inert")).toBe(false);

    act(() => menu.click());
    expect(menu.getAttribute("aria-expanded")).toBe("true");
    expect(body.hasAttribute("inert")).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Ringkasan" }));
    act(() => { fireEvent.keyDown(window, { key: "Escape" }); });
    expect(body.hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(menu);

    act(() => menu.click());
    act(() => { fireEvent.click(container.querySelector(".dash-backdrop")!); });
    expect(body.hasAttribute("inert")).toBe(false);
    expect(container.querySelector(".dash-backdrop")).toBeNull();
    expect(document.activeElement).toBe(menu);
  });

  it("closes the phone menu when the window grows past it, as the sidebar then always shows", () => {
    const listeners: (() => void)[] = [];
    const wide = { matches: false, addEventListener: (_: string, listener: () => void) => listeners.push(listener), removeEventListener: vi.fn() };
    vi.stubGlobal("matchMedia", vi.fn(() => wide));
    try {
      const { container } = render(<DashboardShell><h1>Profil</h1></DashboardShell>);
      act(() => screen.getByRole("button", { name: "Menu" }).click());
      expect(container.querySelector(".dash-body")!.hasAttribute("inert")).toBe(true);
      wide.matches = true;
      act(() => listeners.forEach((listener) => listener()));
      expect(container.querySelector(".dash-body")!.hasAttribute("inert")).toBe(false);
      expect(screen.getByRole("button", { name: "Menu" }).getAttribute("aria-expanded")).toBe("false");
    } finally { vi.unstubAllGlobals(); }
  });
});
