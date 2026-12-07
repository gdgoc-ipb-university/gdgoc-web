/**
 * Ngonlenin's merchant API (ngonlenin.id, merchant `gdgocipb` in production and `gdgocipbstaging` on staging), through
 * which Tech League teams pay (#461, PRD 8.4, D20, ADR 0020). The shapes come from Ngonlenin's own code as read on
 * 4 December 2026: `src/api/v1/payments.ts`, `src/zod-schemas/payment.ts`, `src/client/payment/create.ts`,
 * `Transaction.getByIdForApiKey` and `WEBHOOK.md`.
 *
 * - Create: `POST {base}/payments` with `Authorization: Bearer <key>`. There is no idempotency key, so callers claim an
 *   attempt first (`convex/leaguePayments.ts`). `externalId` becomes AsteriPay's `RefNo`, by which Ngonlenin matches the
 *   gateway's callback, so ours is random and has no dashes (`newPaymentReference`).
 * - Read: `GET {base}/payments/:id` answers `id` (not `paymentTransactionId`), `status`, `amountCents` (rupiah, despite
 *   the name), `providerPaymentTime` and `providerExpiresAt`, dates as ISO strings.
 * - Statuses are `pending`, `paid`, `failed` and `cancelled`; Ngonlenin has no `expired`. A payment still pending after
 *   its `expiresAt` is one we call expired.
 * - Errors come back as `{ code, message }` with an HTTP status.
 *
 * Nothing here throws: each call returns `ok` with the data, or the HTTP status (0 for a network failure or a timeout)
 * and a message.
 */

export const ngonleninDefaultUrl = "https://v0.ngonlenin.id/api/v1";

/** How long a call may take. Ngonlenin gives the gateway 10 seconds, so this leaves room for its own work. */
export const ngonleninTimeoutMs = 30_000;

export type NgonleninConfig = { apiKey: string; apiUrl: string };
export type NgonleninStatus = "pending" | "paid" | "failed" | "cancelled";
export type NgonleninResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

/**
 * The deployment's settings from Convex env, or null without an API key: payment is then not open. `NGONLENIN_API_URL`
 * points staging at a sandbox or a test server; it defaults to production.
 */
export function ngonleninConfig(env: { NGONLENIN_API_KEY?: string; NGONLENIN_API_URL?: string }): NgonleninConfig | null {
  const apiKey = env.NGONLENIN_API_KEY?.trim();
  if (!apiKey) return null;
  return { apiKey, apiUrl: (env.NGONLENIN_API_URL?.trim() || ngonleninDefaultUrl).replace(/\/+$/, "") };
}

/**
 * What the league sends, and nothing more (PRD 8.4): the amount, the method and bank, the captain's name and email, our
 * reference and the team home to come back to. No phone, metadata or teammates. The amount is the total, registration
 * fee and payment service fee together (`chargeFor`, #611), since Ngonlenin takes its fees out of it.
 */
export type CreateRequest = {
  amount: number; method: "qris" | "va"; bank?: string; customerName: string; customerEmail: string; externalId: string; returnUrl?: string;
};

export type CreatedPayment = {
  paymentTransactionId: string; status: string; amount: number;
  qrCode: string | null; vaNumber: string | null; vaBank: string | null; paymentUrl: string | null; expiresAt: number | null;
};

export type PaymentRead = { id: string; status: string; amount: number; paidAt: number | null; expiresAt: number | null };

const text = (value: unknown) => typeof value === "string" && value ? value : null;
const time = (value: unknown) => {
  const parsed = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
};

async function call(config: NgonleninConfig, path: string, init: { method: "GET" | "POST"; body?: unknown }): Promise<NgonleninResult<Record<string, unknown>>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ngonleninTimeoutMs);
  let response: Response;
  let body: string;
  try {
    response = await fetch(`${config.apiUrl}${path}`, {
      method: init.method, signal: controller.signal,
      headers: { authorization: `Bearer ${config.apiKey}`, accept: "application/json", ...(init.body === undefined ? {} : { "content-type": "application/json" }) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    body = await response.text();
  } catch (cause) {
    return { ok: false, status: 0, message: controller.signal.aborted ? "Ngonlenin tidak menjawab tepat waktu." : cause instanceof Error ? cause.message : "Jaringan gagal." };
  } finally {
    clearTimeout(timer);
  }
  let json: unknown = null;
  try { json = body ? JSON.parse(body) : null; } catch { json = null; }
  const data = json && typeof json === "object" && !Array.isArray(json) ? json as Record<string, unknown> : null;
  if (!response.ok) return { ok: false, status: response.status, message: text(data?.message) ?? `Ngonlenin menjawab ${response.status}.` };
  if (!data) return { ok: false, status: response.status, message: "Jawaban Ngonlenin tidak terbaca." };
  return { ok: true, data };
}

/**
 * Creates a payment. `gatewayFeePaidByMerchant` stays at Ngonlenin's default, true: the gateway's fee comes out of the
 * amount, like Ngonlenin's own fee, and `chargeFor` has put both on top of the registration fee (#611). Setting it to
 * false would not charge the payer more.
 */
export async function createPayment(config: NgonleninConfig, request: CreateRequest): Promise<NgonleninResult<CreatedPayment>> {
  const result = await call(config, "/payments", { method: "POST", body: { ...request, gatewayFeePaidByMerchant: true } });
  if (!result.ok) return result;
  const { data } = result;
  const paymentTransactionId = text(data.paymentTransactionId);
  if (!paymentTransactionId) return { ok: false, status: 200, message: "Jawaban Ngonlenin tidak memuat paymentTransactionId." };
  return {
    ok: true,
    data: {
      paymentTransactionId, status: text(data.status) ?? "pending", amount: typeof data.amount === "number" ? data.amount : request.amount,
      qrCode: text(data.qrCode), vaNumber: text(data.vaNumber), vaBank: text(data.vaBank), paymentUrl: text(data.paymentUrl), expiresAt: time(data.expiresAt),
    },
  };
}

/** Reads one payment of the merchant. */
export async function readPayment(config: NgonleninConfig, id: string): Promise<NgonleninResult<PaymentRead>> {
  const result = await call(config, `/payments/${encodeURIComponent(id)}`, { method: "GET" });
  if (!result.ok) return result;
  const { data } = result;
  if (text(data.id) !== id || typeof data.amountCents !== "number") return { ok: false, status: 200, message: "Jawaban Ngonlenin tidak cocok dengan pembayaran yang diminta." };
  return { ok: true, data: { id, status: text(data.status) ?? "unknown", amount: data.amountCents, paidAt: time(data.providerPaymentTime), expiresAt: time(data.providerExpiresAt) } };
}

/** Ngonlenin's webhook headers (`src/constants/webhook.ts`). */
export const webhookHeaders = { signature: "x-ngonlenin-signature", timestamp: "x-ngonlenin-timestamp", event: "x-ngonlenin-event" } as const;

/** How far a webhook's timestamp may be from our clock, either way: WEBHOOK.md's five minutes. */
export const webhookMaxAgeSeconds = 300;

export type SignatureCheck = "ok" | "missing" | "stale" | "invalid";

const hexDigest = /^[0-9a-f]{64}$/;

async function digest(secret: string, timestamp: string, rawBody: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${rawBody}`)));
}

/**
 * Checks a webhook as WEBHOOK.md says: `x-ngonlenin-signature` is `sha256=<hex>` of HMAC-SHA256 with the endpoint's
 * `whsec_` secret over `timestamp + "." + rawBody`, and `x-ngonlenin-timestamp` (Unix seconds) is at most five minutes
 * off. The two digests are compared byte by byte without stopping early, so the time taken says nothing about where
 * they differ.
 */
export async function checkSignature(secret: string, headers: { signature: string | null; timestamp: string | null }, rawBody: string, now: number): Promise<SignatureCheck> {
  const given = headers.signature?.trim().replace(/^sha256=/, "").toLowerCase() ?? "";
  const stamp = headers.timestamp?.trim() ?? "";
  if (!given || !/^\d{1,12}$/.test(stamp)) return "missing";
  if (Math.abs(Math.floor(now / 1000) - Number(stamp)) > webhookMaxAgeSeconds) return "stale";
  const expected = await digest(secret, stamp, rawBody);
  if (!hexDigest.test(given)) return "invalid";
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected[i] ^ parseInt(given.slice(i * 2, i * 2 + 2), 16);
  return difference === 0 ? "ok" : "invalid";
}

/** Signs a body as Ngonlenin does, for tests and a local mock server. */
export async function signWebhook(secret: string, timestamp: number, rawBody: string) {
  return `sha256=${Array.from(await digest(secret, String(timestamp), rawBody), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}
