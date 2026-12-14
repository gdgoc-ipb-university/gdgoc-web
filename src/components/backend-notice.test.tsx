import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backendNotice } from "@/lib/backend-notice";

const title = "Situs kami pindah ke backend baru";

/** A page load of a build for `backend` (`null`: unset). Imported per load because the flag is read when the module loads. */
async function pageLoad(backend: string | null = "elysia") {
  vi.stubEnv("NEXT_PUBLIC_BACKEND", backend ?? undefined);
  vi.resetModules();
  return (await import("./backend-notice")).BackendNotice;
}
/** Long enough for the notice to decide, if it were going to show. */
const settle = () => act(async () => {
  await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
  await new Promise((resolve) => setTimeout(resolve, 50));
});
const findNotice = () => screen.findByRole("dialog", { name: title });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-20T09:00:00+07:00"));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("backend notice", () => {
  it("is never in the server's HTML, so hydration matches", async () => {
    const BackendNotice = await pageLoad();
    expect(renderToString(<BackendNotice />)).toBe("");
  });

  it("shows once on an Elysia build, without blocking the page, and remembers the dismissal", async () => {
    const user = userEvent.setup();
    const BackendNotice = await pageLoad();
    const { container, unmount } = render(<><main><a href="/league/daftar">Bayar</a></main><BackendNotice /></>);
    const notice = await findNotice();
    expect(notice).toHaveProperty("textContent", expect.stringContaining("Elysia, Bun, dan PostgreSQL"));
    expect(container.inert || container.getAttribute("aria-hidden") === "true").toBe(false);
    expect(within(notice).queryByRole("link", { name: /Challenge/ })).toBeNull();
    const result = await axe.run(document.body, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);

    await user.click(within(notice).getByRole("button", { name: "Mengerti" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(localStorage.getItem(backendNotice.seenKey)).not.toBeNull();
    unmount();

    const NextVisit = await pageLoad();
    render(<NextVisit />);
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("never renders on a Convex build", async () => {
    for (const backend of ["convex", null]) {
      const BackendNotice = await pageLoad(backend);
      const { container } = render(<BackendNotice />);
      await settle();
      expect(container.innerHTML, String(backend)).toBe("");
      cleanup();
    }
    expect(localStorage.getItem(backendNotice.seenKey)).toBeNull();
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

  it("leaves focus where the visitor is, closes with Escape from inside, and gives focus back", async () => {
    const user = userEvent.setup();
    const BackendNotice = await pageLoad();
    render(<><input aria-label="Nama tim" /><BackendNotice /></>);
    const field = screen.getByRole("textbox", { name: "Nama tim" });
    field.focus();
    const notice = await findNotice();
    expect(document.activeElement).toBe(field);

    await user.tab();
    expect(notice.contains(document.activeElement)).toBe(true);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(field);
    expect(localStorage.getItem(backendNotice.seenKey)).not.toBeNull();
  });

  it("takes focus when nothing has it, and Escape closes it", async () => {
    const user = userEvent.setup();
    const BackendNotice = await pageLoad();
    render(<BackendNotice />);
    const notice = await findNotice();
    await waitFor(() => expect(document.activeElement).toBe(notice));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(localStorage.getItem(backendNotice.seenKey)).not.toBeNull();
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
    expect(screen.queryByRole("dialog")).toBeNull();
    unmount();

    const Reloaded = await pageLoad();
    render(<Reloaded />);
    await findNotice();
  });
});
