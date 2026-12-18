import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backendNotice } from "@/lib/backend-notice";

const route = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.path }));

const title = "Backend kami sudah pindah";

/** A page load of a build for `backend` (`null`: unset). Imported per load because the flag is read when the module loads. */
async function pageLoad(backend: string | null = "elysia") {
  vi.stubEnv("NEXT_PUBLIC_BACKEND", backend ?? undefined);
  vi.resetModules();
  return (await import("./backend-notice")).BackendNotice;
}
// Flush the frame's React update before waiting for the lazy dialog it may import.
async function settle() {
  await act(async () => { await new Promise<void>((resolve) => requestAnimationFrame(() => resolve())); });
  await act(async () => { await vi.dynamicImportSettled(); });
}
const findNotice = () => screen.findByRole("dialog", { name: title }, { timeout: 3000 });
const stored = () => localStorage.getItem(backendNotice.seenKey);

beforeEach(() => {
  localStorage.clear();
  route.path = "/";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-20T09:00:00+07:00"));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("backend notice", () => {
  it("is never in the server's HTML, so hydration matches", async () => {
    const BackendNotice = await pageLoad();
    expect(renderToString(<BackendNotice />)).toBe("");
  });

  it("opens on an Elysia build as a modal over an inert page, with focus inside", async () => {
    const BackendNotice = await pageLoad();
    const { container } = render(<><main><a href="/tentang">Tentang kami</a></main><BackendNotice /></>);
    const dialog = await findNotice();
    expect(within(dialog).getByRole("heading", { level: 2 }).textContent).toBe(title);
    expect(dialog.textContent).toContain("Situs GDGoC IPB kini berjalan di Elysia, Bun, dan PostgreSQL, jadi lebih cepat dan efisien.");
    expect(within(dialog).getByRole("link", { name: /Discord/ }).getAttribute("href")).toMatch(/^https:\/\/discord\.gg\//);
    expect(within(dialog).queryByRole("link", { name: /Challenge/ })).toBeNull();
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(container.inert || container.getAttribute("aria-hidden") === "true").toBe(true);
    const result = await axe.run(document.body, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
  });

  it("keeps Tab inside the dialog while it is open", async () => {
    const user = userEvent.setup();
    const BackendNotice = await pageLoad();
    render(<><button type="button">Di halaman</button><BackendNotice /></>);
    const dialog = await findNotice();
    for (let press = 0; press < 6; press++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  for (const [how, close] of [
    ["Mengerti", (dialog: HTMLElement, user: UserEvent) => user.click(within(dialog).getByRole("button", { name: "Mengerti" }))],
    ["Tutup (×)", (dialog: HTMLElement, user: UserEvent) => user.click(within(dialog).getByRole("button", { name: "Tutup" }))],
    ["Escape", (_dialog: HTMLElement, user: UserEvent) => user.keyboard("{Escape}")],
  ] as const) {
    it(`closes with ${how}, gives focus back, and stays closed in this browser`, async () => {
      const user = userEvent.setup();
      const BackendNotice = await pageLoad();
      const { container, unmount } = render(<><button type="button">Sebelumnya</button><BackendNotice /></>);
      const before = screen.getByRole("button", { name: "Sebelumnya" });
      before.focus();
      await close(await findNotice(), user);
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(before));
      expect(container.inert || container.getAttribute("aria-hidden") === "true").toBe(false);
      expect(stored()).not.toBeNull();
      unmount();

      const NextVisit = await pageLoad();
      render(<NextVisit />);
      await settle();
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  }

  it("never renders on a Convex build", async () => {
    for (const backend of ["convex", null]) {
      const BackendNotice = await pageLoad(backend);
      const { container } = render(<BackendNotice />);
      await settle();
      expect(container.innerHTML, String(backend)).toBe("");
      expect(screen.queryByRole("dialog")).toBeNull();
      cleanup();
    }
    expect(stored()).toBeNull();
  });

  it("shows until 31 January 2027 23:59 WIB and never after", async () => {
    for (const [at, shows] of [["2027-01-31T23:59:59+07:00", true], ["2027-02-01T00:00:00+07:00", false], ["2027-06-01T00:00:00+07:00", false]] as const) {
      vi.setSystemTime(new Date(at));
      const BackendNotice = await pageLoad();
      render(<BackendNotice />);
      if (shows) await findNotice();
      else await settle();
      expect(screen.queryByRole("dialog") !== null, at).toBe(shows);
      cleanup();
    }
  });

  it("waits on the payment step and the Dokumen and Karya uploads, then opens on the next other page", async () => {
    for (const path of ["/peserta/pendaftaran", "/peserta/dokumen", "/peserta/karya", "/league/peserta/karya"]) {
      route.path = path;
      const BackendNotice = await pageLoad();
      const { rerender } = render(<BackendNotice />);
      await settle();
      expect(screen.queryByRole("dialog"), path).toBeNull();
      expect(stored(), path).toBeNull();
      route.path = "/peserta/bantuan";
      rerender(<BackendNotice />);
      await findNotice();
      cleanup();
    }
  });

  it("waits while a native modal dialog, such as the loading screen, is open", async () => {
    const BackendNotice = await pageLoad();
    const { container } = render(<><dialog open>Memuat kampus</dialog><BackendNotice /></>);
    await settle();
    expect(screen.queryByRole("dialog", { name: title })).toBeNull();
    act(() => container.querySelector("dialog")!.removeAttribute("open"));
    await findNotice();
  });

  it("links the Challenge only once it is set", async () => {
    const BackendNotice = await pageLoad();
    render(<BackendNotice challengeUrl="https://example.test/challenge" />);
    const link = within(await findNotice()).getByRole("link", { name: /Challenge/ });
    expect(link.getAttribute("href")).toBe("https://example.test/challenge");
  });

  it("shows again on the next page load when storage is blocked", async () => {
    const blocked = () => { throw new DOMException("Storage is blocked", "SecurityError"); };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    const user = userEvent.setup();
    const BackendNotice = await pageLoad();
    const { unmount } = render(<BackendNotice />);
    await user.click(within(await findNotice()).getByRole("button", { name: "Mengerti" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    unmount();

    const Reloaded = await pageLoad();
    render(<Reloaded />);
    await findNotice();
  });
});
