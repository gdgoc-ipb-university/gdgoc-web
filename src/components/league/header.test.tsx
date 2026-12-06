import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leagueLogo } from "@/lib/league-logo";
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
  it("leads with the chapter's logo beside the Tech League wordmark, to the league's home (#541)", async () => {
    const { container } = render(<LeagueHeader />);
    const home = screen.getByRole("link", { name: "Tech League GDGoC IPB, beranda" });
    expect(home.getAttribute("href")).toBe("/league");
    const logos = [...home.querySelectorAll("img")].map((logo) => logo.getAttribute("src"));
    expect(logos).toEqual([expect.stringContaining("gdgoc-ipb.svg"), leagueLogo.mark.src, "/brand/tech-league-wordmark.svg"]);
    expect(home.querySelector(".league-header-chapter img")?.getAttribute("src")).toContain("gdgoc-ipb.svg");
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });

  it("has one primary button outside the menu: Daftar for a guest, Dashboard Peserta once signed in", async () => {
    render(<LeagueHeader />);
    const header = screen.getByRole("banner");
    const outside = () => within(header).getAllByRole("link").filter((link) => !menu().contains(link)).map((link) => [link.textContent?.trim(), link.getAttribute("href")]);
    // The partner and sponsor page has a link of its own beside the button (#550), shown from 960 px (`globals.css`).
    expect(outside()).toEqual([["", "/league"], ["Partner & Sponsor", "/league/partner"], ["Daftar", "/league/daftar"]]);
    cleanup(); forgetNavViewer();
    session = { session: { id: "s" }, user: { name: "Aldio Lisafron" } };
    render(<LeagueHeader />);
    const dashboard = await waitFor(() => screen.getByRole("link", { name: "Buka Dashboard Peserta, masuk sebagai Aldio" }));
    expect([dashboard.textContent?.trim(), dashboard.getAttribute("href"), dashboard.getAttribute("aria-current")]).toEqual(["Dashboard Peserta", "/league/peserta", null]);
    // A narrow phone shows the first word only (`globals.css`), and the button marks the dashboard's own pages.
    expect(dashboard.querySelector(".league-header-wide")?.textContent).toBe(" Peserta");
    cleanup();
    route.pathname = "/league/peserta/dokumen";
    render(<LeagueHeader />);
    expect((await waitFor(() => screen.getByRole("link", { name: "Buka Dashboard Peserta, masuk sebagai Aldio" }))).getAttribute("aria-current")).toBe("page");
  });

  it("says Masuk to a guest once team registration has closed", () => {
    expect(headerAction(false, false).label).toBe("Daftar");
    expect(headerAction(false, true)).toEqual({ label: "Masuk", href: "/league/daftar" });
    expect(headerAction(true, true)).toEqual({ label: "Dashboard Peserta", href: "/league/peserta" });
    vi.useFakeTimers({ now: Date.parse("2027-01-05T00:00:00+07:00"), toFake: ["Date"] });
    render(<LeagueHeader />);
    expect(screen.getByRole("link", { name: "Masuk" }).getAttribute("href")).toBe("/league/daftar");
  });

  it("keeps the other links and the motion switch in a menu that needs no script to open", () => {
    route.pathname = "/league/jadwal";
    render(<LeagueHeader />);
    expect(menu().tagName).toBe("DETAILS");
    expect(menu().querySelector("summary")?.getAttribute("aria-label")).toBe("Menu");
    const nav = within(menu()).getByRole("navigation", { name: "Navigasi Tech League", hidden: true });
    expect(within(nav).getAllByRole("link", { hidden: true }).map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("aria-current")])).toEqual([
      ["Jadwal", "/league/jadwal", "page"], ["Tanya jawab", "/league/faq", null], ["Partner & Sponsor", "/league/partner", null], ["Situs GDGoC IPB", "/", null],
    ]);
    // The menu's partner link is for narrower screens, where the header's own is hidden.
    expect(within(nav).getByRole("link", { name: "Partner & Sponsor", hidden: true }).classList.contains("league-menu-narrow")).toBe(true);
    expect(within(nav).getByRole("switch", { name: "Animasi", hidden: true })).toBeTruthy();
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
