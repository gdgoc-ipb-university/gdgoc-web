import { describe, expect, it } from "vitest";
import { dayRange, logEventText, logFiltersFrom, noLogFilters, paidBy, type LogEventFacts } from "gdgoc-api/packages/shared/src/lib/league-payment-log";

// The payment log for staff (#838): its filters as the URL gives them, and each event in a line.

const at = (iso: string) => Date.parse(`${iso}+07:00`);
const event = (extra: Partial<LogEventFacts>): LogEventFacts => ({
  kind: "claimed", at: at("2026-12-09T20:00:00"), actor: "captain", source: "captain", amount: 71281, price: 69000, amountRead: null, method: "qris", bank: null, wave: "early",
  vaNumber: null, expiresAt: null, payBy: null, payByBefore: null, webhookOutcome: null, problem: null, ...extra,
});

describe("the payment log's lines", () => {
  it("says what happened in plain Indonesian, with the amount, the method and the times in WIB", () => {
    expect(logEventText(event({ kind: "locked", amount: null, method: null, payBy: at("2026-12-12T23:59:00") }))).toBe("Kapten menekan Daftar · Gelombang awal · Rp69.000 · bayar paling lambat 12 Des 2026 23.59 WIB");
    expect(logEventText(event({}))).toBe("Kapten mulai membayar lewat QRIS · Rp71.281");
    expect(logEventText(event({ kind: "created", actor: "ngonlenin", source: "api", expiresAt: at("2026-12-09T21:05:00") }))).toBe("Ngonlenin membuat kode QRIS · Rp71.281 · kedaluwarsa 21.05 WIB");
    expect(logEventText(event({ kind: "created", actor: "ngonlenin", source: "api", method: "va", bank: "bni", vaNumber: "8808••••••••0631", amount: 74373, expiresAt: at("2026-12-10T00:30:00") })))
      .toBe("Ngonlenin membuat VA BNI 8808••••••••0631 · Rp74.373 · kedaluwarsa 10 Des 2026 00.30 WIB");
    expect(logEventText(event({ kind: "failed", actor: "ngonlenin", source: "api" }))).toBe("Ngonlenin gagal membuat pembayaran");
    expect(logEventText(event({ kind: "failed", actor: "system", source: "api" }))).toBe("Pembayaran tidak dibuat");
    expect(logEventText(event({ kind: "failed", actor: "ngonlenin", source: "poll", problem: "mismatch", amountRead: 69000 }))).toBe("Ngonlenin mencatat jumlah yang berbeda · terbaca Rp69.000 · seharusnya Rp71.281");
    expect(logEventText(event({ kind: "timedOut", actor: "system" }))).toBe("Ngonlenin tidak menjawab; percobaan ditandai gagal");
    expect(logEventText(event({ kind: "webhook", actor: "ngonlenin", source: "webhook", webhookOutcome: "duplicate", amountRead: 71281 }))).toBe("Webhook Ngonlenin: kiriman ulang · terbaca Rp71.281");
    expect(logEventText(event({ kind: "paid", actor: "ngonlenin", source: "poll" }))).toBe("Lunas · Rp71.281 · QRIS · dikonfirmasi cek berkala");
    expect(logEventText(event({ kind: "expired", actor: "ngonlenin", source: "webhook" }))).toBe("Ngonlenin menyatakan kode kedaluwarsa · QRIS");
    expect(logEventText(event({ kind: "expired", actor: "system", source: "poll" }))).toBe("Kode kedaluwarsa tanpa dibayar · QRIS");
    expect(logEventText(event({ kind: "markedPaid", actor: "staff", source: "staff", method: "transfer", amount: 69000 }))).toBe("Panitia menandai lunas · Rp69.000 · transfer bank");
    expect(logEventText(event({ kind: "payByExtended", actor: "staff", source: "staff", payByBefore: at("2026-12-12T23:59:00"), payBy: at("2026-12-14T23:59:00") })))
      .toBe("Batas bayar diperpanjang dari 12 Des 2026 23.59 WIB menjadi 14 Des 2026 23.59 WIB");
    expect(logEventText(event({ kind: "withdrawn", actor: "staff", source: "staff" }))).toBe("Pengunduran diri tim dikonfirmasi panitia");
  });
});

describe("the payment log's filters", () => {
  it("reads anything it doesn't know as no filter, and a search trimmed", () => {
    expect(logFiltersFrom({ ...noLogFilters, search: "  tx-1  ", kind: "dibayar", method: "va:bni", wave: "late", from: "2026-12-08", to: "2030-01-01" }))
      .toEqual({ ...noLogFilters, search: "tx-1", method: "va:bni", from: "2026-12-08" });
  });

  it("takes WIB days as a range, open at either end, swapped when backwards", () => {
    expect(dayRange("2026-12-08", "2026-12-09")).toEqual({ start: at("2026-12-08T00:00:00"), end: at("2026-12-10T00:00:00") });
    expect(dayRange("2026-12-09", "2026-12-08")).toEqual({ start: at("2026-12-08T00:00:00"), end: at("2026-12-10T00:00:00") });
    expect(dayRange("", "2026-12-08")).toEqual({ start: 0, end: at("2026-12-09T00:00:00") });
  });

  it("tells a virtual account at any bank from one at a given bank", () => {
    expect(paidBy({ method: "va", bank: "bni" }, "va")).toBe(true);
    expect(paidBy({ method: "va", bank: "bni" }, "va:bni")).toBe(true);
    expect(paidBy({ method: "va", bank: "bni" }, "va:bri")).toBe(false);
    expect(paidBy({}, "qris")).toBe(false);
    expect(paidBy({}, "all")).toBe(true);
  });
});
