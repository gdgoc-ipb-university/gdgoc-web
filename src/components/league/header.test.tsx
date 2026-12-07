import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetNavViewer } from "@/lib/nav-viewer";
import { headerAction, LeagueHeader } from "./header";

const route = vi.hoisted(() => ({ pathname: "/league" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));

let session: unknown = null;
const menu = () => document.querySelector<HTMLDetailsElement>("details.league-menu")!;

beforeEach(() => {
  route.pathname = "/league"; session = null; forgetNavViewer();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(session), { status: 200 })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("the league's header (#512)", () => {
  it("links the logos to the league's home", async () => {
    const { container } = render(<LeagueHeader />);
    const home = screen.getByRole("link", { name: "Tech League GDGoC IPB, beranda" });
    expect(home.getAttribute("href")).toBe("/league");
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });

  it("has one primary button outside the menu: Daftar for a guest, Dashboard Peserta once signed in", async () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-07T14:00:00+07:00"), toFake: ["Date"] });
    render(<LeagueHeader />);
    const header = screen.getByRole("banner");
    const buttons = within(header).getAllByRole("link").filter((link) => !menu().contains(link) && link.classList.contains("button"));
    expect(buttons.map((link) => [link.textContent?.trim(), link.getAttribute("href")])).toEqual([["Daftar", "/league/daftar"]]);
    cleanup(); forgetNavViewer();
    session = { session: { id: "s" }, user: { name: "Aldio Lisafron" } };
    render(<LeagueHeader />);
    const dashboard = await waitFor(() => screen.getByRole("link", { name: "Buka Dashboard Peserta, masuk sebagai Aldio" }));
    expect([dashboard.textContent?.trim(), dashboard.getAttribute("href"), dashboard.getAttribute("aria-current")]).toEqual(["Dashboard Peserta", "/league/peserta", null]);
    // The button marks the dashboard's own pages.
    cleanup();
    route.pathname = "/league/peserta/dokumen";
    render(<LeagueHeader />);
    expect((await waitFor(() => screen.getByRole("link", { name: "Buka Dashboard Peserta, masuk sebagai Aldio" }))).getAttribute("aria-current")).toBe("page");
  });

  it("gives a guest no button until registration opens at 14.00 WIB, and none before the page knows the time", () => {
    expect(headerAction(false, null)).toBeNull();
    expect(headerAction(false, "upcoming")).toBeNull();
    expect(headerAction(true, "upcoming")).toEqual({ label: "Dashboard Peserta", href: "/league/peserta" });
    const buttons = () => within(screen.getByRole("banner")).queryAllByRole("link").filter((link) => !menu().contains(link) && link.classList.contains("button"));
    vi.useFakeTimers({ now: Date.parse("2026-12-07T13:59:59+07:00"), toFake: ["Date"] });
    render(<LeagueHeader />);
    expect(buttons()).toEqual([]);
    expect(screen.getByRole("link", { name: "Tech League GDGoC IPB, beranda" })).toBeTruthy();
    cleanup();
    vi.setSystemTime(Date.parse("2026-12-07T14:00:00+07:00"));
    render(<LeagueHeader />);
    expect(buttons().map((link) => link.textContent?.trim())).toEqual(["Daftar"]);
  });

  it("says Masuk to a guest once team registration has closed", () => {
    expect(headerAction(false, "open")?.label).toBe("Daftar");
    expect(headerAction(false, "closed")).toEqual({ label: "Masuk", href: "/league/daftar" });
    expect(headerAction(true, "closed")).toEqual({ label: "Dashboard Peserta", href: "/league/peserta" });
    vi.useFakeTimers({ now: Date.parse("2027-01-05T00:00:00+07:00"), toFake: ["Date"] });
    render(<LeagueHeader />);
    expect(screen.getByRole("link", { name: "Masuk" }).getAttribute("href")).toBe("/league/daftar");
  });

  it("marks the page in view in the menu", () => {
    route.pathname = "/league/jadwal";
    render(<LeagueHeader />);
    const nav = within(menu()).getByRole("navigation", { name: "Navigasi Tech League", hidden: true });
    expect(within(nav).getByRole("link", { name: "Jadwal", hidden: true }).getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("link", { name: "Tanya jawab", hidden: true }).getAttribute("aria-current")).toBeNull();
  });

  it("closes the menu on Escape with focus back on it, on a click outside, and after a link", () => {
    render(<><LeagueHeader /><main>Isi</main></>);
    const summary = menu().querySelector("summary")!;
    menu().open = true;
    fireEvent.keyDown(window, { key: "Escape" });
    expect([menu().open, document.activeElement]).toEqual([false, summary]);
    menu().open = true;
    fireEvent.pointerDown(within(menu()).getByRole("switch", { name: "Animasi" }));
    expect(menu().open).toBe(true);
    fireEvent.pointerDown(screen.getByText("Isi"));
    expect(menu().open).toBe(false);
    menu().open = true;
    const stay = (event: Event) => event.preventDefault(); // jsdom cannot navigate; the link's own click handler still runs
    document.addEventListener("click", stay, { capture: true });
    fireEvent.click(within(menu()).getByRole("link", { name: "Tanya jawab" }));
    document.removeEventListener("click", stay, { capture: true });
    expect(menu().open).toBe(false);
  });
});
