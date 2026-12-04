import { describe, expect, it } from "vitest";
import { amountDue, claimTimeoutMs, isLive, isVaBank, newPaymentReference, paymentReferenceFrom, paymentReferencePattern, vaBanks } from "./league-payment";
import { techLeagueFees } from "./tech-league";

describe("league payments", () => {
  it("charges the locked price, else the wave's price once set, else nothing", () => {
    expect(amountDue({ wave: "early", price: 120000 })).toBe(120000);
    expect(amountDue({ wave: "early", price: null })).toBe(techLeagueFees.waves[0].price);
    const wave = techLeagueFees.waves[0];
    const was = wave.price;
    try {
      wave.price = 100000;
      expect(amountDue({ wave: "early", price: null })).toBe(100000);
      // A locked price stays, whatever the wave's price is now.
      expect(amountDue({ wave: "early", price: 90000 })).toBe(90000);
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
