import { describe, expect, it } from "vitest";
import { feeBlock, feeStageAt, rupiah } from "gdgoc-api/packages/shared/src/lib/league-prices";
import { techLeagueFees, waveAt, type LeagueWaveFee } from "gdgoc-api/packages/shared/src/lib/tech-league";

// Made-up amounts for the tests only: the real ones are Program & Development's, set in `techLeagueFees`.
const priced: LeagueWaveFee[] = techLeagueFees.waves.map((wave, index) => ({ ...wave, price: [100000, 1250000][index] }));
const unpriced: LeagueWaveFee[] = techLeagueFees.waves.map((wave) => ({ ...wave, price: null }));
const at = (wib: string) => Date.parse(`${wib}+07:00`);
const lastMs = (day: string) => at(`${day}T23:59:59.999`);

describe("league prices (#463)", () => {
  it("writes amounts in rupiah the Indonesian way", () => {
    expect([rupiah(100000), rupiah(1250000), rupiah(0)]).toEqual(["Rp100.000", "Rp1.250.000", "Rp0"]);
  });

  it("stays hidden while the prices are null", () => {
    for (const time of [at("2026-12-01T10:00:00"), at("2026-12-08T10:00:00"), at("2026-12-20T10:00:00"), at("2027-01-04T10:00:00")]) {
      expect(feeBlock(time, unpriced)).toBeNull();
    }
  });

  it("names the right wave on each side of every WIB boundary", () => {
    const cases: [number, string | null, string[] | null][] = [
      [lastMs("2026-12-06"), "Harga gelombang awal berlaku mulai Senin, 7 Desember pukul 14.00 WIB sampai Rabu, 9 Desember.", ["upcoming", "upcoming"]],
      // The early wave opens with registration, at 14.00 WIB on 7 December.
      [at("2026-12-07T13:59:59.999"), "Harga gelombang awal berlaku mulai Senin, 7 Desember pukul 14.00 WIB sampai Rabu, 9 Desember.", ["upcoming", "upcoming"]],
      [at("2026-12-07T14:00:00"), "Harga gelombang awal berlaku sampai Rabu, 9 Desember.", ["current", "upcoming"]],
      [lastMs("2026-12-09"), "Harga gelombang awal berlaku sampai Rabu, 9 Desember.", ["current", "upcoming"]],
      // The break (#825): early has ended and regular opens at 10.00 WIB on 10 December.
      [at("2026-12-10T00:00:00"), "Harga gelombang reguler berlaku mulai Kamis, 10 Desember pukul 10.00 WIB sampai Senin, 4 Januari.", ["past", "upcoming"]],
      [at("2026-12-10T09:59:59.999"), "Harga gelombang reguler berlaku mulai Kamis, 10 Desember pukul 10.00 WIB sampai Senin, 4 Januari.", ["past", "upcoming"]],
      [at("2026-12-10T10:00:00"), "Harga gelombang reguler berlaku sampai Senin, 4 Januari.", ["past", "current"]],
      [lastMs("2027-01-04"), "Harga gelombang reguler berlaku sampai Senin, 4 Januari.", ["past", "current"]],
      [at("2027-01-05T00:00:00"), null, null],
    ];
    for (const [time, line, states] of cases) {
      const block = feeBlock(time, priced);
      expect([new Date(time).toISOString(), block?.line ?? null, block?.rows.map((row) => row.state) ?? null]).toEqual([new Date(time).toISOString(), line, states]);
      // The current wave is the one Daftar locks at that moment.
      expect(block?.rows.find((row) => row.state === "current")?.key ?? null).toBe(waveAt(time)?.key ?? null);
    }
  });

  it("goes by the WIB day, not the UTC one", () => {
    // 17.00 UTC on 9 December is 00.00 WIB on the 10th, when the early wave has ended; 03.00 UTC is 10.00 WIB, regular.
    expect(feeBlock(Date.parse("2026-12-09T17:00:00Z"), priced)?.rows[0].state).toBe("past");
    expect(feeBlock(Date.parse("2026-12-10T03:00:00Z"), priced)?.rows[1].state).toBe("current");
    expect(feeBlock(Date.parse("2026-12-09T16:59:59Z"), priced)?.rows[0].state).toBe("current");
  });

  it("lists every wave with its dates and amount", () => {
    expect(feeBlock(at("2026-12-08T09:00:00"), priced)?.rows.map(({ dates, amount }) => [dates, amount])).toEqual([
      ["7–9 Desember 2026", "Rp100.000"],
      ["10 Desember 2026 – 4 Januari 2027", "Rp1.250.000"],
    ]);
  });

  it("shows once the wave a team would lock now has a price, and marks the others still unset", () => {
    const earlyOnly = priced.map((wave) => (wave.key === "early" ? wave : { ...wave, price: null }));
    expect(feeBlock(at("2026-12-08T09:00:00"), earlyOnly)?.rows.map((row) => row.amount)).toEqual(["Rp100.000", null]);
    expect(feeBlock(at("2026-12-10T09:00:00"), earlyOnly)).toBeNull();
    const regularOnly = priced.map((wave) => (wave.key === "regular" ? wave : { ...wave, price: null }));
    expect(feeBlock(at("2026-12-08T09:00:00"), regularOnly)).toBeNull();
  });

  it("changes stage only at the boundaries, so the browser can re-read it cheaply", () => {
    const times = [at("2026-12-01T00:00:00"), lastMs("2026-12-06"), at("2026-12-07T00:00:00"), at("2026-12-07T13:59:59.999"), at("2026-12-07T14:00:00"), at("2026-12-08T13:30:00"), lastMs("2026-12-09"), at("2026-12-10T00:00:00"), at("2026-12-10T09:59:59.999"), at("2026-12-10T10:00:00"), at("2026-12-25T08:00:00"), at("2027-01-05T12:00:00"), at("2027-01-07T00:00:00")];
    for (const time of times) expect(feeBlock(feeStageAt(time, priced), priced)).toEqual(feeBlock(time, priced));
    expect(feeStageAt(at("2026-12-07T13:59:59.999"), priced)).toBe(0);
    expect(feeStageAt(at("2026-12-08T13:30:00"), priced)).toBe(at("2026-12-07T14:00:00"));
    expect(feeStageAt(lastMs("2026-12-09"), priced)).toBe(at("2026-12-07T14:00:00"));
    expect(feeStageAt(at("2026-12-01T00:00:00"), priced)).toBe(0);
    for (const time of times) expect(feeStageAt(feeStageAt(time, priced), priced)).toBe(feeStageAt(time, priced));
  });
});
