import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFunctionName, type FunctionReference } from "convex/server";
import { LeagueMaintenance } from "./maintenance";
import { LeagueWaveBreak, LeagueWaveEnds } from "./wave-break";

// The break between waves (#825) on the browser's clock: the popup from 00.00 to 10.00 WIB on 10 December, and the
// banner on the early wave's last day.
const queries: Record<string, unknown> = {};
vi.mock("convex/react", () => ({ useQuery: (ref: FunctionReference<"query">) => queries[getFunctionName(ref)] }));

const at = (wib: string) => Date.parse(`${wib}+07:00`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute("open"); });
  window.sessionStorage.clear();
  queries["league:maintenance"] = null;
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("the wave break popup (#825)", () => {
  it.each([
    ["2026-12-09T23:59:59", false],
    ["2026-12-10T00:00:00", true],
    ["2026-12-10T09:59:59", true],
    ["2026-12-10T10:00:00", false],
  ])("at %s WIB shows: %s", (time, shown) => {
    vi.setSystemTime(at(time));
    render(<LeagueWaveBreak />);
    expect(screen.queryByRole("dialog", { name: "Gelombang awal ditutup" }) !== null).toBe(shown);
  });

  it("names the opening, counts down, gives the regular price with the fee on top, stays closed once understood, and closes itself at 10.00", async () => {
    vi.setSystemTime(at("2026-12-10T07:15:00"));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { unmount } = render(<LeagueWaveBreak />);
    const dialog = screen.getByRole("dialog", { name: "Gelombang awal ditutup" });
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(dialog.textContent).toContain("Gelombang reguler dibuka");
    expect(dialog.textContent).toContain("Kamis, 10 Desember 2026, 10.00 WIB");
    expect(dialog.textContent).toContain("2 jam 45 menit lagi");
    expect(dialog.textContent).toContain("Rp79.000 per tim untuk gelombang reguler, belum termasuk biaya layanan pembayaran.");
    expect(dialog.textContent).toContain("tetap membayar Rp69.000 sampai batas bayarnya");
    await user.click(screen.getByRole("button", { name: "Mengerti" }));
    expect(dialog.hasAttribute("open")).toBe(false);
    unmount();
    render(<LeagueWaveBreak />);
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledOnce();
    cleanup();
    // Not understood: it goes when regular opens, without a reload.
    window.sessionStorage.clear();
    vi.setSystemTime(at("2026-12-10T09:59:00"));
    render(<LeagueWaveBreak />);
    expect(screen.getByRole("dialog").hasAttribute("open")).toBe(true);
    act(() => { vi.advanceTimersByTime(61000); });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("gives way to the maintenance popup, so the two never stack, and waits until the switch is read", () => {
    vi.setSystemTime(at("2026-12-10T03:00:00"));
    queries["league:maintenance"] = { parts: ["registration"], until: at("2026-12-10T05:00:00") };
    render(<LeagueMaintenance />);
    expect(screen.getAllByRole("dialog").map((dialog) => dialog.querySelector("h2")?.textContent)).toEqual(["Sedang pemeliharaan"]);
    cleanup();
    queries["league:maintenance"] = undefined;
    expect(render(<LeagueMaintenance />).container.innerHTML).toBe("");
    cleanup();
    queries["league:maintenance"] = null;
    render(<LeagueMaintenance />);
    expect(screen.getByRole("dialog", { name: "Gelombang awal ditutup" })).toBeTruthy();
  });
});

describe("the early wave's last-hours banner (#825)", () => {
  it.each([
    ["2026-12-08T23:59:59", null],
    ["2026-12-09T00:00:00", "23 jam 59 menit lagi"],
    ["2026-12-09T23:59:00", "kurang dari 1 menit lagi"],
    ["2026-12-10T00:00:00", null],
  ])("at %s WIB counts: %s", (time, left) => {
    vi.setSystemTime(at(time));
    render(<LeagueWaveEnds renderedAt={null} href="/league/daftar" action="Daftar sekarang" />);
    const banner = screen.queryByRole("complementary", { name: "Batas gelombang awal" });
    expect(banner?.querySelector(".league-wave-ends-time")?.textContent ?? null).toBe(left);
    if (banner) {
      expect(banner.textContent).toContain("Gelombang awal berakhir 23.59 WIB");
      expect(banner.textContent).toContain("Rp69.000 per tim");
      expect(screen.getByRole("link", { name: /^Daftar sekarang/ }).getAttribute("href")).toBe("/league/daftar");
    }
  });
});
