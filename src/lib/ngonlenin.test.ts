import { afterEach, describe, expect, it, vi } from "vitest";
import { checkSignature, createPayment, ngonleninConfig, ngonleninDefaultUrl, readPayment, signWebhook } from "./ngonlenin";

const config = { apiKey: "ngk_test", apiUrl: "https://mock.test/api/v1" };
const request = { amount: 150000, method: "qris" as const, customerName: "Rania Putri", customerEmail: "rania@example.com", externalId: "TL23456789ABCDEFGHJK", returnUrl: "https://league.example.com/daftar" };

/** Answers every call with `reply` and records it. */
function server(reply: (url: URL, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: URL; init: RequestInit; body: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init, body: init.body ? JSON.parse(String(init.body)) : undefined });
    return reply(url, init);
  }));
  return calls;
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("Ngonlenin settings", () => {
  it("needs a key, and defaults to production without a trailing slash", () => {
    expect(ngonleninConfig({})).toBeNull();
    expect(ngonleninConfig({ NGONLENIN_API_KEY: "  " })).toBeNull();
    expect(ngonleninConfig({ NGONLENIN_API_KEY: " k " })).toEqual({ apiKey: "k", apiUrl: ngonleninDefaultUrl });
    expect(ngonleninConfig({ NGONLENIN_API_KEY: "k", NGONLENIN_API_URL: "http://127.0.0.1:4010/api/v1/" })).toEqual({ apiKey: "k", apiUrl: "http://127.0.0.1:4010/api/v1" });
  });
});

describe("creating a payment", () => {
  it("sends the amount, method, captain, reference and return URL with the Bearer key, and nothing else", async () => {
    const calls = server(() => Response.json({
      paymentTransactionId: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b", status: "pending", provider: "asteripay", amount: 150000, method: "qris",
      qrCode: "00020101021226...6304ABCD", expiresAt: "2026-12-10T04:00:00.000Z",
    }));
    const result = await createPayment(config, request);
    expect(result).toEqual({
      ok: true,
      data: { paymentTransactionId: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b", status: "pending", amount: 150000, qrCode: "00020101021226...6304ABCD", vaNumber: null, vaBank: null, paymentUrl: null, expiresAt: Date.parse("2026-12-10T04:00:00.000Z") },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url.href).toBe("https://mock.test/api/v1/payments");
    expect(calls[0].init.method).toBe("POST");
    expect(new Headers(calls[0].init.headers).get("authorization")).toBe("Bearer ngk_test");
    expect(calls[0].body).toEqual({ ...request, gatewayFeePaidByMerchant: true });
  });

  it("reads a virtual account, and an answer without an expiry", async () => {
    server(() => Response.json({ paymentTransactionId: "tx-va", status: "pending", amount: 150000, method: "va", vaNumber: "8808123456789", vaBank: "bca" }));
    expect(await createPayment(config, { ...request, method: "va", bank: "bca" })).toMatchObject({ ok: true, data: { vaNumber: "8808123456789", vaBank: "bca", qrCode: null, expiresAt: null } });
  });

  it("returns Ngonlenin's message on an error, and says so on a network failure or an unreadable answer", async () => {
    server(() => Response.json({ code: "VALIDATION", message: "Nominal wajib lebih dari 0" }, { status: 400 }));
    expect(await createPayment(config, request)).toEqual({ ok: false, status: 400, message: "Nominal wajib lebih dari 0" });
    server(() => new Response("<html>Bad gateway</html>", { status: 502 }));
    expect(await createPayment(config, request)).toEqual({ ok: false, status: 502, message: "Ngonlenin menjawab 502." });
    server(() => { throw new TypeError("fetch failed"); });
    expect(await createPayment(config, request)).toEqual({ ok: false, status: 0, message: "fetch failed" });
    server(() => Response.json({ status: "pending" }));
    expect(await createPayment(config, request)).toMatchObject({ ok: false, message: "Jawaban Ngonlenin tidak memuat paymentTransactionId." });
  });

  it("gives up after 30 seconds", async () => {
    vi.useFakeTimers();
    server((_, init) => new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))));
    const pending = createPayment(config, request);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await pending).toEqual({ ok: false, status: 0, message: "Ngonlenin tidak menjawab tepat waktu." });
  });
});

describe("reading a payment", () => {
  it("reads the status, the amount in rupiah from amountCents, and the paid and expiry times", async () => {
    const calls = server(() => Response.json({
      id: "tx-1", status: "paid", amountCents: 150000, senderName: "Rania Putri", provider: "asteripay", providerPaymentMethod: "qris",
      providerPaymentTime: "2026-12-10T03:30:00.000Z", providerExpiresAt: "2026-12-10T04:00:00.000Z",
    }));
    expect(await readPayment(config, "tx-1")).toEqual({ ok: true, data: { id: "tx-1", status: "paid", amount: 150000, paidAt: Date.parse("2026-12-10T03:30:00.000Z"), expiresAt: Date.parse("2026-12-10T04:00:00.000Z") } });
    expect(calls[0].url.href).toBe("https://mock.test/api/v1/payments/tx-1");
    expect(calls[0].init.method).toBe("GET");
  });

  it("refuses an answer about another payment, and passes on a 404", async () => {
    server(() => Response.json({ id: "tx-2", status: "paid", amountCents: 150000 }));
    expect(await readPayment(config, "tx-1")).toMatchObject({ ok: false });
    server(() => Response.json({ code: "NOT_FOUND", message: "Transaksi tidak ditemukan" }, { status: 404 }));
    expect(await readPayment(config, "tx-1")).toEqual({ ok: false, status: 404, message: "Transaksi tidak ditemukan" });
  });
});

describe("webhook signatures", () => {
  const secret = "whsec_test";
  const body = JSON.stringify({ event: "payment.paid", paymentTransactionId: "tx-1", status: "paid", amount: 150000, merchantId: "m-1", orderId: null, paidAt: "2026-12-10T03:30:00.000Z" });
  const now = Date.parse("2026-12-10T03:30:05.000Z");
  const stamp = Math.floor(now / 1000);

  it("accepts Ngonlenin's signature over the timestamp and the raw body", async () => {
    const signature = await signWebhook(secret, stamp, body);
    expect(signature).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(await checkSignature(secret, { signature, timestamp: String(stamp) }, body, now)).toBe("ok");
    // The same digest from Node's crypto, as WEBHOOK.md's example computes it.
    const { createHmac } = await import("node:crypto");
    expect(signature).toBe(`sha256=${createHmac("sha256", secret).update(`${stamp}.${body}`).digest("hex")}`);
  });

  it("refuses a wrong secret, a changed body, a changed timestamp and a malformed signature", async () => {
    const signature = await signWebhook(secret, stamp, body);
    expect(await checkSignature("whsec_other", { signature, timestamp: String(stamp) }, body, now)).toBe("invalid");
    expect(await checkSignature(secret, { signature, timestamp: String(stamp) }, body.replace("150000", "1"), now)).toBe("invalid");
    expect(await checkSignature(secret, { signature, timestamp: String(stamp - 1) }, body, now)).toBe("invalid");
    expect(await checkSignature(secret, { signature: signature.slice(0, -2), timestamp: String(stamp) }, body, now)).toBe("invalid");
    expect(await checkSignature(secret, { signature: null, timestamp: String(stamp) }, body, now)).toBe("missing");
    expect(await checkSignature(secret, { signature, timestamp: "soon" }, body, now)).toBe("missing");
  });

  it("refuses a timestamp more than five minutes off, either way", async () => {
    for (const [at, check] of [[stamp - 300, "ok"], [stamp - 301, "stale"], [stamp + 300, "ok"], [stamp + 301, "stale"]] as const) {
      expect(await checkSignature(secret, { signature: await signWebhook(secret, at, body), timestamp: String(at) }, body, now)).toBe(check);
    }
  });
});
