import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFunctionName, type FunctionReference } from "convex/server";
import { LeagueMaintenance, LeagueMaintenanceNotice } from "./maintenance";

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
    queries["league:maintenance"] = { parts: ["registration", "payment"], from: null, until, kind: "pemeliharaan" };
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
    queries["league:maintenance"] = { parts: ["payment"], from: null, until: Date.parse("2026-12-08T00:00:00+07:00"), kind: "pemeliharaan" };
    expect(render(<LeagueMaintenance />).container.innerHTML).toBe("");
  });

  it("announces a pause before LEAGUE_MAINTENANCE_FROM, then opens the popup in the chosen wording when it starts (#826)", () => {
    const from = Date.parse("2026-12-08T01:00:00+07:00");
    queries["league:maintenance"] = { parts: ["payment"], from, until, kind: "jeda" };
    const notice = render(<LeagueMaintenanceNotice />);
    const aside = screen.getByRole("complementary", { name: "Jeda terjadwal" });
    expect(aside.textContent).toContain("Pembayaran akan dijeda mulai Selasa, 8 Desember 2026, pukul 01.00 WIB sampai Selasa, 8 Desember 2026, pukul 03.00 WIB.");
    expect(aside.textContent).toContain("30 menit lagi");
    notice.unmount();
    expect(render(<LeagueMaintenance />).container.querySelector("dialog")).toBeNull();
    cleanup();
    vi.setSystemTime(from);
    expect(render(<LeagueMaintenanceNotice />).container.innerHTML).toBe("");
    cleanup();
    render(<LeagueMaintenance />);
    const dialog = screen.getByRole("dialog", { name: "Jeda terjadwal" });
    expect(dialog.textContent).toContain("Pembayaran Tech League dijeda sesuai jadwal panitia.");
    expect(dialog.textContent).toContain("Selasa, 8 Desember 2026, 03.00 WIB");
  });
});
