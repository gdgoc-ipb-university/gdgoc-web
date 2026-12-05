import axe from "axe-core";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { techLeagueFees, type LeagueWaveFee } from "@/lib/tech-league";
import { LeagueSchedule } from "./content";
import { LeaguePrices } from "./prices";

vi.mock("@/components/header", () => ({ useNavViewer: () => null }));
afterEach(() => { cleanup(); vi.useRealTimers(); });

// Made-up amounts for the tests only: the real ones are Program & Development's.
const priced: LeagueWaveFee[] = techLeagueFees.waves.map((wave, index) => ({ ...wave, price: [100000, 125000][index] }));
const at = (wib: string) => Date.parse(`${wib}+07:00`);
const clock = (time: number) => vi.useFakeTimers({ now: time, toFake: ["Date", "setInterval", "clearInterval"] });

describe("the price block (#463)", () => {
  it("is on the Jadwal page with the guidebooks' prices per team, and leaves with its divider once registration closes", () => {
    clock(at("2026-12-08T10:00:00"));
    const { container } = render(<LeagueSchedule />);
    const block = screen.getByRole("heading", { level: 2, name: "Biaya pendaftaran" }).closest("section")!;
    expect(Array.from(block.querySelectorAll("li"), (item) => item.textContent)).toEqual([
      "Gelombang awalBerlaku sekarangRp69.0007–9 Desember 2026",
      "Gelombang regulerRp79.00010 Desember 2026 – 4 Januari 2027",
    ]);
    // The old landing's `#biaya` links land here.
    expect(block.id).toBe("biaya");
    expect(container.querySelectorAll(".league-divider")).toHaveLength(1);
    cleanup();
    clock(at("2027-01-05T00:00:00"));
    const after = render(<LeagueSchedule />).container;
    expect(screen.queryByRole("heading", { name: "Biaya pendaftaran" })).toBeNull();
    expect(after.querySelectorAll(".league-divider")).toHaveLength(0);
  });

  it("lists each wave's price per team, marking the one that applies now in words", async () => {
    clock(at("2026-12-08T10:00:00"));
    const { container } = render(<LeaguePrices renderedAt={Date.now()} waves={priced} before={<hr />} />);
    expect(container.firstElementChild?.tagName).toBe("HR");
    expect(screen.getByRole("heading", { level: 2, name: "Biaya pendaftaran" })).toBeTruthy();
    expect(container.querySelector(".league-fees-now")?.textContent).toBe("Harga gelombang awal berlaku sampai Rabu, 9 Desember.");
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Gelombang awalBerlaku sekarangRp100.0007–9 Desember 2026",
      "Gelombang regulerRp125.00010 Desember 2026 – 4 Januari 2027",
    ]);
    expect(container.textContent).toContain("Biaya per tim");
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations).toEqual([]);
  });

  it("says a wave's price is not set yet, and hides while the current one is not", () => {
    clock(at("2026-12-08T10:00:00"));
    const earlyOnly = priced.map((wave) => (wave.key === "early" ? wave : { ...wave, price: null }));
    render(<LeaguePrices renderedAt={Date.now()} waves={earlyOnly} />);
    expect(screen.getAllByRole("listitem").map((item) => item.querySelector("strong")?.textContent)).toEqual(["Rp100.000", "Segera diumumkan"]);
    cleanup();
    const { container } = render(<LeaguePrices renderedAt={Date.now()} waves={priced.map((wave) => ({ ...wave, price: null }))} before={<hr />} />);
    expect(container.innerHTML).toBe("");
  });

  it("renders the server's wave, then re-reads the clock in the browser past a boundary", () => {
    // Rendered at 23.00 WIB on the early wave's last day; read at 01.00 WIB the next day.
    const rendered = at("2026-12-09T23:00:00");
    clock(at("2026-12-10T01:00:00"));
    expect(renderToString(<LeaguePrices renderedAt={rendered} waves={priced} />)).toContain("Harga gelombang awal berlaku sampai Rabu, 9 Desember.");
    const { container } = render(<LeaguePrices renderedAt={rendered} waves={priced} />);
    expect(container.querySelector(".league-fees-now")?.textContent).toBe("Harga gelombang reguler berlaku sampai Senin, 4 Januari.");
    expect(container.querySelector('[data-state="past"]')?.textContent).toContain("Berakhir");
  });
});
