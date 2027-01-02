import { describe, expect, it } from "vitest";
import { amountDue, chargeFor, chargeOf, claimTimeoutMs, isLive, isVaBank, netOf, newPaymentReference, paymentReferenceFrom, paymentReferencePattern, testAmount } from "gdgoc-api/packages/shared/src/lib/league-payment";
import { techLeagueFees } from "gdgoc-api/packages/shared/src/lib/tech-league";

describe("league payments", () => {
  it("charges the locked price, else the wave's price once set, else nothing", () => {
    expect(amountDue({ wave: "early", price: 120000 })).toBe(120000);
    // A team that pressed Daftar while the prices were null pays its wave's price as the guidebooks set it.
    expect(amountDue({ wave: "early", price: null })).toBe(69000);
    expect(amountDue({ wave: "regular", price: null })).toBe(79000);
    const wave = techLeagueFees.waves[0];
    const was = wave.price;
    try {
      wave.price = null;
      expect(amountDue({ wave: "early", price: null })).toBeNull();
      // A locked price stays, whatever the wave's price is now.
      expect(amountDue({ wave: "early", price: 90000 })).toBe(90000);
    } finally { wave.price = was; }
  });

  it("charges staging's test amount under the switch, whatever the price, and only there", () => {
    for (const lock of [{ wave: "early" as const, price: null }, { wave: "early" as const, price: 69000 }, { wave: "regular" as const, price: null }, { wave: "regular" as const, price: 79000 }]) {
      expect([amountDue(lock, true), amountDue(lock, false)]).toEqual([testAmount, lock.price ?? techLeagueFees.waves.find((wave) => wave.key === lock.wave)!.price]);
    }
    const wave = techLeagueFees.waves[0];
    const was = wave.price;
    try {
      wave.price = null;
      expect([amountDue({ wave: "early", price: null }, true), amountDue({ wave: "early", price: null })]).toEqual([testAmount, null]);
    } finally { wave.price = was; }
  });

  it("asks for the total that nets each wave's price after Ngonlenin's fees, for QRIS and a virtual account", () => {
    // At the working rates: 2.5% platform fee, QRIS 0.7%, a virtual account Rp3.500.
    expect(techLeagueFees.waves.map((wave) => [wave.price, chargeFor(wave.price!, "qris").total, chargeFor(wave.price!, "va").total])).toEqual([
      [69000, 71281, 74359],
      [79000, 81611, 84615],
    ]);
    for (const wave of techLeagueFees.waves) {
      for (const method of ["qris", "va"] as const) {
        const charge = chargeFor(wave.price!, method);
        expect(charge.price + charge.fee).toBe(charge.total);
        // Ngonlenin's own rounding leaves exactly the price, and a rupiah less would leave less.
        expect(netOf(charge.total, method)).toBe(wave.price);
        expect(netOf(charge.total - 1, method)).toBeLessThan(wave.price!);
      }
    }
    // Ngonlenin's fees on Rp81.611 by QRIS: Rp2.040 platform fee and Rp571 gateway fee.
    expect(netOf(81611, "qris")).toBe(81611 - 2040 - 571);
    // The closed formula's ceiling, Rp81.612 and Rp84.616, would leave Rp79.001.
    expect([netOf(81612, "qris"), netOf(84616, "va")]).toEqual([79001, 79001]);
  });

  it("nets exactly the price for any price, whatever the rounding", () => {
    for (let price = 1; price <= 150000; price += 7) {
      for (const method of ["qris", "va"] as const) {
        const { total } = chargeFor(price, method);
        expect(netOf(total, method)).toBe(price);
        expect(netOf(total - 1, method)).toBeLessThan(price);
      }
    }
  });

  it("puts the service fee on top of staging's test amount too", () => {
    expect([chargeFor(testAmount, "qris"), chargeFor(testAmount, "va")]).toEqual([
      { price: 1000, fee: 33, total: 1033 },
      { price: 1000, fee: 3615, total: 4615 },
    ]);
  });

  it("reads a stored attempt's amounts, with no fee on a transfer or an attempt from before the fee", () => {
    expect(chargeOf({ amount: 71281, price: 69000, fee: 2281 })).toEqual({ price: 69000, fee: 2281, total: 71281 });
    expect(chargeOf({ amount: 69000 })).toEqual({ price: 69000, fee: 0, total: 69000 });
  });

  it("holds a claim until it times out and a payment until it expires", () => {
    const at = Date.parse("2026-12-10T10:00:00+07:00");
    expect(isLive({ status: "claimed", createdAt: at }, at + claimTimeoutMs - 1)).toBe(true);
    expect(isLive({ status: "claimed", createdAt: at }, at + claimTimeoutMs)).toBe(false);
    expect(isLive({ status: "pending", createdAt: at, expiresAt: at + 3600000 }, at + 3599999)).toBe(true);
    expect(isLive({ status: "pending", createdAt: at, expiresAt: at + 3600000 }, at + 3600000)).toBe(false);
    for (const status of ["paid", "expired", "failed"] as const) expect(isLive({ status, createdAt: at, expiresAt: at + 3600000 }, at)).toBe(false);
  });

  it("makes references of 20 letters and digits, which fit the gateway's 30-character RefNo", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const reference = newPaymentReference();
      expect(reference).toMatch(paymentReferencePattern);
      expect(reference.length).toBeLessThanOrEqual(30);
      seen.add(reference);
    }
    expect(seen.size).toBe(200);
    // Bytes that rejection sampling throws away leave too few characters.
    expect(paymentReferenceFrom(new Uint8Array(36).fill(255))).toBeNull();
  });

  it("offers only the banks the gateway has a virtual account for", () => {
    expect(isVaBank("bca")).toBe(true);
    expect(isVaBank("bjb")).toBe(false);
    expect(isVaBank("bsi")).toBe(false);
  });
});
