import { describe, expect, it } from "vitest";
import { amountDue, claimTimeoutMs, isLive, isVaBank, newPaymentReference, paymentReferenceFrom, paymentReferencePattern, testAmount, vaBanks } from "./league-payment";
import { techLeagueFees } from "./tech-league";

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
    expect(testAmount).toBe(1000);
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
    expect(vaBanks.map((bank) => bank.code)).toEqual(["bca", "bni", "bri", "mandiri", "permata", "cimb"]);
    expect(isVaBank("bca")).toBe(true);
    expect(isVaBank("bjb")).toBe(false);
    expect(isVaBank("bsi")).toBe(false);
  });
});
