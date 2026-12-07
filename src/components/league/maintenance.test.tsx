import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFunctionName, type FunctionReference } from "convex/server";
import { LeagueMaintenance } from "./maintenance";

const queries: Record<string, unknown> = {};
vi.mock("convex/react", () => ({ useQuery: (ref: FunctionReference<"query">) => queries[getFunctionName(ref)] }));

const until = Date.parse("2026-12-08T03:00:00+07:00");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(Date.parse("2026-12-08T00:30:00+07:00"));
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute("open"); });
  window.sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("the league maintenance popup", () => {
  it("says what is paused and when it comes back, and stays closed once understood", async () => {
    queries["league:maintenance"] = { parts: ["registration", "payment"], until };
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { unmount } = render(<LeagueMaintenance />);
    const dialog = screen.getByRole("dialog", { name: "Sedang pemeliharaan" });
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(dialog.textContent).toContain("Pendaftaran tim dan pembayaran Tech League dijeda sebentar");
    expect(dialog.textContent).toContain("Selasa, 8 Desember 2026, 03.00 WIB");
    expect(dialog.textContent).toContain("2 jam 30 menit lagi");
    await user.click(screen.getByRole("button", { name: "Mengerti" }));
    expect(dialog.hasAttribute("open")).toBe(false);
    unmount();
    render(<LeagueMaintenance />);
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledOnce();
  });

  it("shows nothing without a pause, or once it has ended", () => {
    queries["league:maintenance"] = null;
    const { container, unmount } = render(<LeagueMaintenance />);
    expect(container.innerHTML).toBe("");
    unmount();
    queries["league:maintenance"] = { parts: ["payment"], until: Date.parse("2026-12-08T00:00:00+07:00") };
    expect(render(<LeagueMaintenance />).container.innerHTML).toBe("");
  });
});
