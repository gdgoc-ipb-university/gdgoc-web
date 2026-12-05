import { teamCodeFrom } from "./league-team";
import { waveOf, type LeagueWave } from "./tech-league";

// Registration payment for Tech League teams (#461, PRD 8.4): one row per attempt in `leaguePayments`, and the team's
// paid state read from those rows. Ngonlenin's API is `ngonlenin.ts`; the claim and the calls are `convex/leaguePayments.ts`.

export type PaymentMethod = "qris" | "va";
/** Every attempt's method: QRIS or a virtual account through Ngonlenin, or a backup bank transfer staff mark paid. */
export type AttemptMethod = PaymentMethod | "transfer";
export type PaymentStatus = "claimed" | "pending" | "paid" | "expired" | "failed";
export type PaymentVia = "webhook" | "poll" | "staff";

/**
 * The virtual account banks offered. Ngonlenin lists bjb and BSI as well, but its gateway, AsteriPay, has no virtual
 * account channel for either, so a payment with them would fail.
 */
export const vaBanks = [
  { code: "bca", label: "BCA" },
  { code: "bni", label: "BNI" },
  { code: "bri", label: "BRI" },
  { code: "mandiri", label: "Mandiri" },
  { code: "permata", label: "Permata" },
  { code: "cimb", label: "CIMB Niaga" },
] as const;
export type VaBank = (typeof vaBanks)[number]["code"];

export const isVaBank = (code: string): code is VaBank => vaBanks.some((bank) => bank.code === code);
export const bankLabel = (code: string | null | undefined) => vaBanks.find((bank) => bank.code === code)?.label ?? code?.toUpperCase() ?? "";

export const methodLabels: Record<AttemptMethod, string> = { qris: "QRIS", va: "Virtual account", transfer: "Transfer bank (manual)" };
export const statusLabels: Record<PaymentStatus, string> = { claimed: "Dibuat", pending: "Menunggu dibayar", paid: "Lunas", expired: "Kedaluwarsa", failed: "Gagal" };
export const viaLabels: Record<PaymentVia, string> = { webhook: "Webhook", poll: "Cek berkala", staff: "Panitia" };

/**
 * How long a claim may wait for Ngonlenin's answer. The call itself gives up after 30 seconds; a claim still waiting
 * after this means the action died, so its outcome is unknown. It blocks a new attempt only this long.
 */
export const claimTimeoutMs = 2 * 60_000;
/** Ngonlenin's default expiry, for an answer that leaves `expiresAt` out. */
export const defaultExpiryMs = 60 * 60_000;
/**
 * After a payment expires, it is read once more this much later, so a payment the gateway confirms a little after the
 * QR or VA expired still counts.
 */
export const finalCheckAfterMs = 2 * 60_000;

/**
 * What a team pays on staging while its wave has no price yet, with `LEAGUE_PAYMENT_TEST` set on the development
 * deployment, so payments can be tried before Program & Development sets the prices. Ngonlenin has no sandbox: staging
 * has its own live merchant, so these are real payments, kept to the minimum.
 */
export const testAmount = 1_000;

/**
 * What the team pays (D22): the price "Daftar" locked, or, when it locked a null price, that wave's price once set.
 * Under `test` (`LEAGUE_PAYMENT_TEST`), a team with neither pays `testAmount`; a real price always wins.
 */
export function amountDue(lock: { wave: LeagueWave; price: number | null }, test = false) {
  return lock.price ?? waveOf(lock.wave).price ?? (test ? testAmount : null);
}

/** Whether `amountDue` is the test amount, which pages mark as such. */
export const testPriced = (lock: { wave: LeagueWave; price: number | null }, test: boolean) => test && amountDue(lock) === null;

/**
 * Whether an attempt still holds the team's one active payment at `now`: a claim waiting for Ngonlenin, until it times
 * out, or a payment to pay until it expires.
 */
export function isLive(attempt: { status: PaymentStatus; createdAt: number; expiresAt?: number | null }, now: number) {
  if (attempt.status === "claimed") return now < attempt.createdAt + claimTimeoutMs;
  return attempt.status === "pending" && attempt.expiresAt != null && now < attempt.expiresAt;
}

/** Our reference for an attempt: "TL" and 18 letters and digits without look-alikes, about 89 bits, from `bytes`. */
export function paymentReferenceFrom(bytes: Uint8Array) {
  const code = teamCodeFrom(bytes, 18);
  return code && `TL${code}`;
}

/**
 * A new reference. It goes to Ngonlenin as `externalId`, which becomes the gateway's `RefNo` (at most 30 characters,
 * dashes removed) and is how Ngonlenin matches the gateway's callback, so it must never repeat or be guessable, and it
 * is never the team code (#192).
 */
export function newPaymentReference() {
  for (;;) {
    const reference = paymentReferenceFrom(crypto.getRandomValues(new Uint8Array(36)));
    if (reference) return reference;
  }
}

export const paymentReferencePattern = /^TL[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{18}$/;
