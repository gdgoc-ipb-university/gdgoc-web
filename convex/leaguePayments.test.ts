/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { chargeFor, claimTimeoutMs, lateReadsMs, maxAttemptsPerHour, merchantApiBanks, paymentReferencePattern, qrisLifetimeMs, testAmount, vaBanks } from "../src/lib/league-payment";
import { leagueSeason } from "../src/lib/league-team";
import { signWebhook } from "../src/lib/ngonlenin";
import { techLeagueFees } from "../src/lib/tech-league";

const modules = import.meta.glob("./**/*.ts");
const minute = 60000;
const apiUrl = "https://ngonlenin.test/api/v1";

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return t; }
type Test = ReturnType<typeof setup>;

/** A participant with a verified email and a session; `captain` makes a team, others join it. */
async function account(t: Test, email: string) {
  const now = Date.now();
  const user = await t.mutation(components.betterAuth.adapter.create, { input: { model: "user", data: { name: email.split("@")[0], email, emailVerified: true, createdAt: now, updatedAt: now } } });
  const session = await t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: now + 7 * 86400000, createdAt: now, updatedAt: now } } });
  await t.run((ctx) => ctx.db.insert("leagueParticipants", {
    ownerId: user._id, season: leagueSeason, fullName: `Nama ${email.split("@")[0]}`, institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer", completedAt: now, updatedAt: now,
  }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}

type FakePayment = { id: string; status: string; amount: number; method: string; expiresAt: number; paidAt?: number; reference?: string; bank?: string };

/**
 * A Ngonlenin that keeps its payments in memory. The old API answers create like `Payment.Create.run` and read like
 * `getByIdForApiKey`; the merchant API (#755) like `initiateExternalPayment` and `findExternalPayment`, idempotent by
 * `orderReference`, with each new payment in `merchantStatus`. `fail` may answer a call instead, or return null to let
 * it through.
 */
function fakeNgonlenin() {
  const payments = new Map<string, FakePayment>();
  const server = { payments, creates: [] as Record<string, unknown>[], reads: [] as string[], fail: null as null | (() => Response | null), merchantStatus: "awaiting_payment" };
  const merchantView = (payment: FakePayment) => ({
    id: payment.id, orderReference: payment.reference, amount: String(payment.amount), currency: "idr", status: payment.status, method: payment.method,
    qrCode: payment.method === "qris" && payment.status !== "processing" ? `00020101021226${payment.id}6304ABCD` : null, paymentUrl: null,
    vaNumber: payment.method === "va" && payment.status !== "processing" ? "8808200000000000" : null, bank: payment.bank ?? null, expiresAt: null,
  });
  const envelope = (data: object, status: number) => Response.json({ message: "ok", data, meta: { requestId: `req-${server.creates.length}` } }, { status });
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    if (new Headers(init.headers).get("authorization") !== "Bearer ngk_test") return Response.json({ code: "UNAUTHORIZED", message: "API key tidak valid" }, { status: 401 });
    const failed = server.fail?.();
    if (failed) return failed;
    const external = /^\/merchants\/([^/]+)\/external\/payments\/?([^/]*)$/.exec(url.pathname);
    if (external && init.method === "POST") {
      const body = JSON.parse(String(init.body));
      server.creates.push(body);
      const first = [...payments.values()].find((payment) => payment.reference === body.orderReference);
      if (first) return first.amount === Number(body.amount) && first.method === body.method ? envelope(merchantView(first), 200) : Response.json({ message: "Order reference already used" }, { status: 409 });
      const id = `0193a1b2-0000-7000-8000-${String(payments.size + 1).padStart(12, "0")}`;
      const payment = { id, reference: body.orderReference, status: server.merchantStatus, amount: Number(body.amount), method: body.method, bank: body.bank, expiresAt: Date.now() + 60 * minute };
      payments.set(id, payment);
      return envelope(merchantView(payment), payment.status === "processing" ? 202 : 201);
    }
    if (external) {
      const reference = decodeURIComponent(external[2]);
      server.reads.push(reference);
      const payment = [...payments.values()].find((item) => item.reference === reference);
      return payment ? envelope(merchantView(payment), 200) : Response.json({ message: "External payment not found", data: {}, meta: { requestId: "req-404" } }, { status: 404 });
    }
    if (init.method === "POST" && url.pathname === "/api/v1/payments") {
      const body = JSON.parse(String(init.body));
      server.creates.push(body);
      const id = `0193a1b2-0000-7000-8000-${String(server.creates.length).padStart(12, "0")}`;
      const expiresAt = Date.now() + 60 * minute;
      payments.set(id, { id, status: "pending", amount: body.amount, method: body.method, expiresAt });
      return Response.json({
        paymentTransactionId: id, status: "pending", provider: "asteripay", amount: body.amount, method: body.method,
        ...(body.method === "qris" ? { qrCode: `00020101021226${id}6304ABCD` } : { vaNumber: `8808${server.creates.length}`.padEnd(16, "0"), vaBank: body.bank }),
        // Like both of Ngonlenin's APIs, no expiry for QRIS: AsteriPay sends none (#675).
        ...(body.method === "qris" ? {} : { expiresAt: new Date(expiresAt).toISOString() }),
      });
    }
    const id = /^\/api\/v1\/payments\/([^/]+)$/.exec(url.pathname)?.[1];
    const payment = id && payments.get(decodeURIComponent(id));
    if (init.method === "GET" && id) server.reads.push(decodeURIComponent(id));
    if (!payment) return Response.json({ code: "NOT_FOUND", message: "Transaksi tidak ditemukan" }, { status: 404 });
    return Response.json({
      id: payment.id, status: payment.status, amountCents: payment.amount, provider: "asteripay", providerPaymentMethod: payment.method,
      providerPaymentTime: payment.paidAt ? new Date(payment.paidAt).toISOString() : null, providerExpiresAt: new Date(payment.expiresAt).toISOString(),
    });
  }));
  return Object.assign(server, {
    /** The payer pays at the gateway: Ngonlenin's row turns paid (its webhook is the test's to send). */
    pay(id: string, amount?: number) { const payment = payments.get(id)!; payment.status = "paid"; payment.paidAt = Date.now(); if (amount) payment.amount = amount; return payment; },
  });
}

/** Runs the scheduled functions that are due now, and the ones they schedule at once. */
async function runDue(t: Test) { for (let round = 0; round < 4; round++) { vi.advanceTimersByTime(0); await t.finishInProgressScheduledFunctions(); } }
const at = (iso: string) => vi.setSystemTime(Date.parse(iso));
const wave = techLeagueFees.waves[1];
/** The regular wave's real price; most tests here use a made-up Rp150.000 instead. */
const regularPrice = wave.price;
/** What a team asks Ngonlenin for at Rp150.000: the price and the payment service fee on top (#611). */
const qris = chargeFor(150000, "qris");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  at("2026-12-10T10:00:00+07:00");
  vi.stubEnv("NGONLENIN_API_KEY", "ngk_test");
  vi.stubEnv("NGONLENIN_API_URL", apiUrl);
  vi.stubEnv("LEAGUE_URL", "https://league.example.com");
  wave.price = 150000;
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); wave.price = regularPrice; });

/** A registered team of two in the regular wave at Rp150.000, and Ngonlenin. */
async function world() {
  const t = setup();
  const ngonlenin = fakeNgonlenin();
  const captain = await account(t, "kapten@example.com");
  const member = await account(t, "anggota@example.com");
  const teamId = await captain.mutation(api.league.create, { name: "Tim Hujan", track: "software" });
  const mine = await captain.query(api.league.mine, {});
  await member.mutation(api.league.join, { code: mine.eligible && mine.team?.inviteCode || "" });
  await captain.mutation(api.league.register, { accepted: true });
  const attempts = () => t.run((ctx) => ctx.db.query("leaguePayments").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect());
  return { t, ngonlenin, captain, member, teamId, attempts };
}
const refused = (code: string) => ({ data: { code } });

describe("paying a team's registration", () => {
  it("claims an attempt, then asks Ngonlenin for a QRIS payment with only what it needs, and shows the captain the QR", async () => {
    const { t, ngonlenin, captain, member, attempts } = await world();
    const id = await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    expect(await attempts()).toMatchObject([{ _id: id, status: "claimed", method: "qris", amount: qris.total, price: 150000, fee: qris.fee, wave: "regular", startedBy: captain.id }]);
    expect(await captain.query(api.leaguePayments.current, {})).toMatchObject({ status: "claimed", qrCode: null });
    await runDue(t);

    const [row] = await attempts();
    expect(row.reference).toMatch(paymentReferencePattern);
    // Ngonlenin is asked for the total, the registration fee and the service fee, and keeps its gateway fee default.
    expect(ngonlenin.creates).toEqual([{
      amount: qris.total, method: "qris", customerName: "Nama kapten", customerEmail: "kapten@example.com", externalId: row.reference,
      returnUrl: "https://league.example.com/daftar", gatewayFeePaidByMerchant: true,
    }]);
    // Ngonlenin sends no expiry for QRIS: the code lives 5 minutes from its answer (#675, #834).
    expect(row).toMatchObject({ status: "pending", paymentTransactionId: "0193a1b2-0000-7000-8000-000000000001", expiresAt: Date.now() + qrisLifetimeMs });
    expect(await captain.query(api.leaguePayments.current, {})).toMatchObject({ status: "pending", method: "qris", amount: qris.total, price: 150000, fee: qris.fee, reference: row.reference, qrCode: row.qrCode });
    // Teammates see that the captain pays, never the QR.
    expect(await member.query(api.leaguePayments.current, {})).toBeNull();
    await expect(member.mutation(api.leaguePayments.pay, { method: "qris" })).rejects.toMatchObject(refused("FORBIDDEN"));
  });

  it("pays by virtual account at a bank the gateway has, and refuses one it lacks", async () => {
    const { t, ngonlenin, captain, attempts } = await world();
    await expect(captain.mutation(api.leaguePayments.pay, { method: "va" })).rejects.toMatchObject(refused("VALIDATION"));
    await expect(captain.mutation(api.leaguePayments.pay, { method: "va", bank: "bjb" })).rejects.toMatchObject(refused("VALIDATION"));
    await expect(captain.mutation(api.leaguePayments.pay, { method: "qris", bank: "bca" })).rejects.toMatchObject(refused("VALIDATION"));
    await captain.mutation(api.leaguePayments.pay, { method: "va", bank: "bca" });
    await runDue(t);
    const va = chargeFor(150000, "va");
    expect(ngonlenin.creates[0]).toMatchObject({ method: "va", bank: "bca", amount: va.total });
    expect(await attempts()).toMatchObject([{ status: "pending", method: "va", bank: "bca", vaNumber: "8808100000000000", amount: va.total, price: 150000, fee: va.fee }]);
  });

  it("refuses to pay while LEAGUE_MAINTENANCE pauses payment, until LEAGUE_MAINTENANCE_UNTIL", async () => {
    const { captain, attempts } = await world();
    vi.stubEnv("LEAGUE_MAINTENANCE", "payment");
    vi.stubEnv("LEAGUE_MAINTENANCE_UNTIL", "2026-12-10T11:00:00+07:00");
    await expect(captain.mutation(api.leaguePayments.pay, { method: "qris" })).rejects.toMatchObject({ data: { code: "MAINTENANCE", message: expect.stringMatching(/^Pembayaran Tech League sedang dalam pemeliharaan sampai .*11\.00 WIB/) } });
    expect(await attempts()).toEqual([]);
    expect(await captain.query(api.league.maintenance, {})).toEqual({ parts: ["payment"], from: null, until: Date.parse("2026-12-10T11:00:00+07:00"), kind: "pemeliharaan" });
    at("2026-12-10T11:00:00+07:00");
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    expect(await attempts()).toHaveLength(1);
  });

  it("pauses payment only from LEAGUE_MAINTENANCE_FROM, in the wording LEAGUE_MAINTENANCE_KIND chooses (#826)", async () => {
    const { captain, attempts } = await world();
    const from = Date.now() + 3600000;
    vi.stubEnv("LEAGUE_MAINTENANCE", "payment");
    vi.stubEnv("LEAGUE_MAINTENANCE_FROM", new Date(from).toISOString().replace(".000Z", "Z"));
    vi.stubEnv("LEAGUE_MAINTENANCE_KIND", "jeda");
    expect(await captain.query(api.league.maintenance, {})).toEqual({ parts: ["payment"], from, until: null, kind: "jeda" });
    vi.setSystemTime(from);
    await expect(captain.mutation(api.leaguePayments.pay, { method: "qris" })).rejects.toMatchObject({ data: { code: "MAINTENANCE", message: "Pembayaran Tech League sedang dijeda. Coba lagi nanti." } });
    expect(await attempts()).toEqual([]);
    vi.setSystemTime(from - 1);
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    expect(await attempts()).toHaveLength(1);
  });

  it("makes one payment for a double tap", async () => {
    const { t, ngonlenin, captain, attempts } = await world();
    const [first, second] = [await captain.mutation(api.leaguePayments.pay, { method: "qris" }), await captain.mutation(api.leaguePayments.pay, { method: "qris" })];
    expect(second).toBe(first);
    await runDue(t);
    // A tap once the QR is there returns the same payment, QR and all.
    expect(await captain.mutation(api.leaguePayments.pay, { method: "qris" })).toBe(first);
    await runDue(t);
    expect(ngonlenin.creates).toHaveLength(1);
    expect(await attempts()).toHaveLength(1);
  });

  it("makes one payment for two devices at once, whatever method the second picks", async () => {
    const { t, ngonlenin, captain, attempts } = await world();
    const ids = await Promise.all([captain.mutation(api.leaguePayments.pay, { method: "qris" }), captain.mutation(api.leaguePayments.pay, { method: "va", bank: "bni" })]);
    expect(ids[1]).toBe(ids[0]);
    await runDue(t);
    expect(ngonlenin.creates).toHaveLength(1);
    expect(await attempts()).toMatchObject([{ _id: ids[0], status: "pending" }]);
  });

  it("makes a new payment once the last one expired, leaving one live payment", async () => {
    const { t, ngonlenin, captain, attempts } = await world();
    const first = await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    vi.advanceTimersByTime(qrisLifetimeMs - 1000);
    expect(await captain.mutation(api.leaguePayments.pay, { method: "va", bank: "bri" })).toBe(first);
    vi.advanceTimersByTime(1000);
    const second = await captain.mutation(api.leaguePayments.pay, { method: "va", bank: "bri" });
    expect(second).not.toBe(first);
    await runDue(t);
    expect(ngonlenin.creates).toHaveLength(2);
    const rows = await attempts();
    expect(rows.filter((row) => row.status === "claimed" || (row.status === "pending" && row.expiresAt! > Date.now()))).toHaveLength(1);
    expect(await captain.query(api.leaguePayments.current, {})).toMatchObject({ _id: second, method: "va", bank: "bri", status: "pending" });
  });

  it("tells the payment step the server's time, the clock pay judges a live code by (#807)", async () => {
    const { t, captain, attempts } = await world();
    // Anyone may ask: it says only the time.
    expect(await t.mutation(api.leaguePayments.clock, {})).toBe(Date.now());
    const first = await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    const expiresAt = (await attempts())[0].expiresAt!;
    // Each call reads the clock again, never a cached answer. Until the code's expiry by that clock, pay hands it back.
    vi.setSystemTime(expiresAt - 1);
    expect(await captain.mutation(api.leaguePayments.clock, {})).toBe(expiresAt - 1);
    expect(await captain.mutation(api.leaguePayments.pay, { method: "qris" })).toBe(first);
    vi.setSystemTime(expiresAt);
    expect(await captain.mutation(api.leaguePayments.clock, {})).toBe(expiresAt);
    expect(await captain.mutation(api.leaguePayments.pay, { method: "qris" })).not.toBe(first);
  });

  it("releases the claim when Ngonlenin fails, so the captain can try again at once", async () => {
    const { t, ngonlenin, captain, attempts } = await world();
    ngonlenin.fail = () => Response.json({ code: "INTERNAL_ERROR", message: "AsteriPay checkout ditolak: Invalid parameters" }, { status: 500 });
    const first = await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    expect(await attempts()).toMatchObject([{ _id: first, status: "failed", error: "AsteriPay checkout ditolak: Invalid parameters (HTTP 500)" }]);
    expect(await captain.query(api.leaguePayments.current, {})).toMatchObject({ status: "failed" });
    expect(await captain.query(api.leaguePayments.current, {})).not.toHaveProperty("error");

    ngonlenin.fail = null;
    const second = await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    expect(second).not.toBe(first);
    await runDue(t);
    expect(await captain.query(api.leaguePayments.current, {})).toMatchObject({ _id: second, status: "pending" });
  });

  it("holds a claim with no answer for two minutes, then lets the captain retry", async () => {
    const { captain, attempts } = await world();
    // The action never runs, as when it died midway.
    const first = await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    vi.advanceTimersByTime(claimTimeoutMs - 1);
    expect(await captain.mutation(api.leaguePayments.pay, { method: "qris" })).toBe(first);
    vi.advanceTimersByTime(1);
    const second = await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    expect(second).not.toBe(first);
    expect((await attempts()).map((row) => [row._id, row.status])).toEqual([[first, "failed"], [second, "claimed"]]);
    expect((await attempts())[0].error).toMatch(/tidak diketahui/);
  });

  it("keeps a late answer on a claim that timed out, so a payment on it is still found", async () => {
    const { t, captain, attempts } = await world();
    const first = await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    vi.advanceTimersByTime(claimTimeoutMs);
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    // The first call's answer arrives after the second claim replaced it.
    await t.mutation(internal.leaguePayments.store, { paymentId: first, paymentTransactionId: "tx-late", qrCode: "000201", vaNumber: null, paymentUrl: null, expiresAt: null });
    expect((await attempts()).find((row) => row._id === first)).toMatchObject({ status: "failed", paymentTransactionId: "tx-late" });
  });

  it("opens only with a key, from the day payment opens, for a registered team with a price", async () => {
    const { t, captain, teamId } = await world();
    vi.stubEnv("NGONLENIN_API_KEY", "");
    await expect(captain.mutation(api.leaguePayments.pay, { method: "qris" })).rejects.toMatchObject(refused("CLOSED"));
    vi.stubEnv("NGONLENIN_API_KEY", "ngk_test");
    const lock = (await t.run((ctx) => ctx.db.get(teamId)))!.registrationLock!;
    await t.run((ctx) => ctx.db.patch(teamId, { registrationLock: { ...lock, price: null } }));
    wave.price = null;
    await expect(captain.mutation(api.leaguePayments.pay, { method: "qris" })).rejects.toMatchObject(refused("NO_PRICE"));
    wave.price = 150000;
    // The deadline to pay passed: the lock lapsed, and Daftar comes first.
    vi.advanceTimersByTime(4 * 86400000);
    await expect(captain.mutation(api.leaguePayments.pay, { method: "qris" })).rejects.toMatchObject(refused("NOT_REGISTERED"));
    await t.run((ctx) => ctx.db.patch(teamId, { registrationLock: undefined }));
    await expect(captain.mutation(api.leaguePayments.pay, { method: "qris" })).rejects.toMatchObject(refused("NOT_REGISTERED"));
  });

  it("is closed before payment opens, even for a team registered early where the deployment opens teams early", async () => {
    vi.stubEnv("LEAGUE_TEAMS_OPEN", "true");
    at("2026-12-06T10:00:00+07:00");
    const { captain } = await world();
    await expect(captain.mutation(api.leaguePayments.pay, { method: "qris" })).rejects.toMatchObject(refused("CLOSED"));
  });

  it("charges a lock's null price at its wave's price once set", async () => {
    wave.price = null;
    const { t, ngonlenin, captain, teamId } = await world();
    expect((await t.run((ctx) => ctx.db.get(teamId)))!.registrationLock).toMatchObject({ wave: "regular", price: null });
    wave.price = regularPrice;
    expect(await captain.query(api.league.mine, {})).toMatchObject({ team: { lock: { wave: "regular", price: null } } });
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    expect(ngonlenin.creates[0]).toMatchObject({ amount: chargeFor(regularPrice!, "qris").total });
    expect(await t.run((ctx) => ctx.db.query("leaguePayments").collect())).toMatchObject([{ amount: chargeFor(regularPrice!, "qris").total, price: regularPrice, wave: "regular" }]);
  });

  it("opens early at the test amount only where LEAGUE_PAYMENT_TEST is true, as on staging", async () => {
    at("2026-12-04T10:00:00+07:00");
    vi.stubEnv("LEAGUE_TEAMS_OPEN", "true");
    const { t, ngonlenin, captain, member, teamId } = await world();
    expect((await t.run((ctx) => ctx.db.get(teamId)))!.registrationLock).toMatchObject({ wave: "early", price: 69000 });
    for (const value of [undefined, "1", "false"]) {
      if (value !== undefined) vi.stubEnv("LEAGUE_PAYMENT_TEST", value);
      expect(await member.query(api.league.mine, {})).toMatchObject({ paymentTest: false });
      await expect(captain.mutation(api.leaguePayments.pay, { method: "qris" })).rejects.toMatchObject(refused("CLOSED"));
    }
    vi.stubEnv("LEAGUE_PAYMENT_TEST", "true");
    expect(await member.query(api.league.mine, {})).toMatchObject({ paymentTest: true });
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    expect(ngonlenin.creates).toMatchObject([{ amount: chargeFor(testAmount, "qris").total }]);
  });

  it("charges the test amount and the service fee on top, never the wave's real price, while LEAGUE_PAYMENT_TEST is on", async () => {
    vi.stubEnv("LEAGUE_PAYMENT_TEST", "true");
    wave.price = regularPrice;
    const { t, ngonlenin, captain, teamId, attempts } = await world();
    expect((await t.run((ctx) => ctx.db.get(teamId)))!.registrationLock).toMatchObject({ wave: "regular", price: regularPrice });
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    expect(ngonlenin.creates).toMatchObject([{ amount: 1033 }]);
    // The attempt holds the test total, so it is what Ngonlenin's paid read is checked against.
    expect(await attempts()).toMatchObject([{ amount: 1033, price: testAmount, fee: 33, status: "pending" }]);
  });

  it("refuses a team that is already paid", async () => {
    const { t, captain, teamId } = await world();
    await t.run((ctx) => ctx.db.insert("leaguePayments", {
      teamId: teamId as Id<"leagueTeams">, season: leagueSeason, reference: "TL23456789ABCDEFGHJK", status: "paid", method: "transfer", amount: 150000, wave: "regular",
      startedBy: "staff", createdAt: Date.now(), updatedAt: Date.now(), paidAt: Date.now(), confirmedVia: "staff", confirmedBy: "staff", reason: "Transfer BCA",
    }));
    await expect(captain.mutation(api.leaguePayments.pay, { method: "qris" })).rejects.toMatchObject(refused("PAID"));
  });
});

const secret = "whsec_test";
/** Sends Ngonlenin's `payment.paid` webhook for a payment, signed now unless told otherwise. */
async function webhook(t: Test, body: Record<string, unknown>, { key = secret, age = 0, event = "payment.paid" } = {}) {
  const raw = JSON.stringify(body);
  const stamp = Math.floor(Date.now() / 1000) - age;
  return t.fetch("/league/payments/ngonlenin", {
    method: "POST", body: raw,
    headers: { "content-type": "application/json", "x-ngonlenin-signature": await signWebhook(key, stamp, raw), "x-ngonlenin-timestamp": String(stamp), "x-ngonlenin-event": event },
  });
}
const paidEvent = (id: string, amount = qris.total) => ({ event: "payment.paid", paymentTransactionId: id, status: "paid", amount, merchantId: "m-gdgoc", orderId: null, paidAt: new Date().toISOString() });
const events = (t: Test) => t.run((ctx) => ctx.db.query("leaguePaymentEvents").collect());

/** A team whose captain has a pending QRIS payment. */
async function pending() {
  const setup = await world();
  await setup.captain.mutation(api.leaguePayments.pay, { method: "qris" });
  await runDue(setup.t);
  const [row] = await setup.attempts();
  return { ...setup, id: row.paymentTransactionId!, row };
}

describe("the payment webhook", () => {
  beforeEach(() => { vi.stubEnv("NGONLENIN_WEBHOOK_SECRET", secret); });

  it("marks the attempt paid once Ngonlenin's own read says paid for the total", async () => {
    const { t, ngonlenin, id, attempts } = await pending();
    vi.advanceTimersByTime(5 * minute);
    ngonlenin.pay(id);
    const response = await webhook(t, paidEvent(id));
    expect(response.status).toBe(200);
    expect(ngonlenin.reads).toEqual([id]);
    expect(await attempts()).toMatchObject([{ status: "paid", confirmedVia: "webhook", paidAt: Date.now() }]);
    expect(await events(t)).toMatchObject([{ paymentTransactionId: id, outcome: "paid", readStatus: "paid", readAmount: qris.total, amount: qris.total }]);
  });

  it("refuses a bad signature, an old timestamp and a body that is not JSON, and answers 503 without a secret", async () => {
    const { t, ngonlenin, id, attempts } = await pending();
    ngonlenin.pay(id);
    expect((await webhook(t, paidEvent(id), { key: "whsec_wrong" })).status).toBe(400);
    expect(await (await webhook(t, paidEvent(id), { age: 301 })).json()).toEqual({ error: "stale_timestamp" });
    const unsigned = await t.fetch("/league/payments/ngonlenin", { method: "POST", body: JSON.stringify(paidEvent(id)) });
    expect(unsigned.status).toBe(400);
    const stamp = Math.floor(Date.now() / 1000);
    const notJson = await t.fetch("/league/payments/ngonlenin", { method: "POST", body: "paid", headers: { "x-ngonlenin-signature": await signWebhook(secret, stamp, "paid"), "x-ngonlenin-timestamp": String(stamp) } });
    expect(notJson.status).toBe(400);
    vi.stubEnv("NGONLENIN_WEBHOOK_SECRET", "");
    expect((await webhook(t, paidEvent(id))).status).toBe(503);
    expect(ngonlenin.reads).toEqual([]);
    expect(await events(t)).toEqual([]);
    expect(await attempts()).toMatchObject([{ status: "pending" }]);
  });

  it("processes a payment once: a replay is answered without reading or writing again", async () => {
    const { t, ngonlenin, id } = await pending();
    ngonlenin.pay(id);
    await webhook(t, paidEvent(id));
    const again = await webhook(t, paidEvent(id));
    expect(await again.json()).toEqual({ ok: true, duplicate: true });
    expect(ngonlenin.reads).toHaveLength(1);
    expect(await events(t)).toHaveLength(1);
  });

  it("does not mark a team paid for another amount, and leaves it for staff", async () => {
    const { t, ngonlenin, id, attempts, captain } = await pending();
    // Paid for the registration fee alone, without the service fee: not the total asked for.
    ngonlenin.pay(id, 150000);
    // The webhook's own amount is not trusted either: only the read counts.
    await webhook(t, paidEvent(id, qris.total));
    expect(await attempts()).toMatchObject([{ status: "failed", error: "Ngonlenin mencatat lunas Rp150.000, bukan Rp154.959." }]);
    expect(await events(t)).toMatchObject([{ outcome: "mismatch", readAmount: 150000 }]);
    expect(await captain.query(api.leaguePayments.current, {})).toMatchObject({ status: "failed" });
  });

  it("waits for polling when the read does not say paid yet", async () => {
    const { t, ngonlenin, id, attempts } = await pending();
    await webhook(t, paidEvent(id));
    expect(await events(t)).toMatchObject([{ outcome: "unconfirmed", readStatus: "pending" }]);
    expect(await attempts()).toMatchObject([{ status: "pending" }]);
    ngonlenin.pay(id);
    vi.advanceTimersByTime(minute);
    await t.action(internal.ngonlenin.poll, {});
    expect(await attempts()).toMatchObject([{ status: "paid", confirmedVia: "poll" }]);
  });

  it("keeps a paid payment no attempt knows as unmatched, for staff", async () => {
    const { t, ngonlenin } = await pending();
    // As when the create answer was lost: Ngonlenin has the payment, the league never stored its id.
    ngonlenin.payments.set("tx-lost", { id: "tx-lost", status: "paid", amount: 150000, method: "qris", expiresAt: Date.now() + 60 * minute, paidAt: Date.now() });
    expect((await webhook(t, paidEvent("tx-lost"))).status).toBe(200);
    expect(await events(t)).toMatchObject([{ paymentTransactionId: "tx-lost", outcome: "unmatched", readStatus: "paid", readAmount: 150000 }]);
  });

  it("answers the dashboard's test webhook and store sales without treating them as league payments", async () => {
    const { t, ngonlenin } = await pending();
    const test = await webhook(t, { ...paidEvent("00000000-0000-0000-0000-000000000000", 100000), test: true });
    expect(await test.json()).toEqual({ ok: true, test: true });
    const sale = await webhook(t, { ...paidEvent("tx-order"), orderId: "0193f000-aaaa-7000-8000-000000000001" });
    expect(await sale.json()).toEqual({ ok: true, ignored: true });
    expect(ngonlenin.reads).toEqual([]);
    expect(await events(t)).toMatchObject([{ paymentTransactionId: "tx-order", outcome: "ignored", orderId: "0193f000-aaaa-7000-8000-000000000001" }]);
    expect((await webhook(t, paidEvent("tx-1"), { event: "payment.refunded" })).status).toBe(200);
    expect(await events(t)).toHaveLength(1);
  });
});

describe("the paid state on the team home", () => {
  it("gives every member the paid payment in league.mine, says whether payment is configured, and keeps Daftar from locking again", async () => {
    const { t, ngonlenin, captain, member, attempts, teamId } = await pending();
    expect(await member.query(api.league.mine, {})).toMatchObject({ paymentConfigured: true, team: { paid: null } });
    const [row] = await attempts();
    ngonlenin.pay(row.paymentTransactionId!);
    await t.action(internal.ngonlenin.poll, {});
    for (const caller of [captain, member]) {
      expect(await caller.query(api.league.mine, {})).toMatchObject({ team: { paid: { amount: qris.total, price: 150000, fee: qris.fee, paidAt: Date.now(), reference: row.reference, method: "qris" } } });
    }
    // Paid after the deadline: the lock lapsed, but Daftar keeps the paid team's lock.
    vi.advanceTimersByTime(4 * 86400000);
    const before = (await t.run((ctx) => ctx.db.get(teamId)))!.registrationLock;
    await captain.mutation(api.league.register, { accepted: true });
    expect((await t.run((ctx) => ctx.db.get(teamId)))!.registrationLock).toEqual(before);
    vi.stubEnv("NGONLENIN_API_KEY", "");
    expect(await member.query(api.league.mine, {})).toMatchObject({ paymentConfigured: false });
  });
});

describe("polling pending payments", () => {
  it("marks a payment paid within a minute without any webhook", async () => {
    const { t, ngonlenin, id, attempts } = await pending();
    await t.action(internal.ngonlenin.poll, {});
    expect(await attempts()).toMatchObject([{ status: "pending", checkedAt: Date.now() }]);
    vi.advanceTimersByTime(20 * minute);
    ngonlenin.pay(id);
    vi.advanceTimersByTime(minute);
    await t.action(internal.ngonlenin.poll, {});
    expect(await attempts()).toMatchObject([{ status: "paid", confirmedVia: "poll", paidAt: Date.now() - minute }]);
    expect(ngonlenin.reads).toEqual([id, id]);
  });

  it("reads until ten minutes after expiry, then marks it expired", async () => {
    const { t, ngonlenin, id, attempts } = await pending();
    vi.advanceTimersByTime(qrisLifetimeMs + lateReadsMs - 1);
    await t.action(internal.ngonlenin.poll, {});
    expect(ngonlenin.reads).toEqual([id]);
    expect(await attempts()).toMatchObject([{ status: "pending" }]);
    vi.advanceTimersByTime(1);
    await t.action(internal.ngonlenin.poll, {});
    expect(ngonlenin.reads).toEqual([id, id]);
    expect(await attempts()).toMatchObject([{ status: "expired" }]);
    // Expired attempts are not read again.
    vi.advanceTimersByTime(minute);
    await t.action(internal.ngonlenin.poll, {});
    expect(ngonlenin.reads).toEqual([id, id]);
  });

  it("still counts a payment the gateway confirms after it expired", async () => {
    vi.stubEnv("NGONLENIN_WEBHOOK_SECRET", secret);
    const { t, ngonlenin, id, attempts } = await pending();
    vi.advanceTimersByTime(62 * minute);
    await t.action(internal.ngonlenin.poll, {});
    expect(await attempts()).toMatchObject([{ status: "expired" }]);
    ngonlenin.pay(id);
    await webhook(t, paidEvent(id));
    expect(await attempts()).toMatchObject([{ status: "paid", confirmedVia: "webhook" }]);
  });

  it("fails a payment Ngonlenin failed or cancelled, and does nothing without a key", async () => {
    const { t, ngonlenin, id, attempts } = await pending();
    vi.stubEnv("NGONLENIN_API_KEY", "");
    await t.action(internal.ngonlenin.poll, {});
    expect(ngonlenin.reads).toEqual([]);
    vi.stubEnv("NGONLENIN_API_KEY", "ngk_test");
    ngonlenin.payments.get(id)!.status = "cancelled";
    await t.action(internal.ngonlenin.poll, {});
    expect(await attempts()).toMatchObject([{ status: "failed", error: "Ngonlenin: cancelled." }]);
  });

  it("keeps trying when a read fails", async () => {
    const { t, ngonlenin, id, attempts } = await pending();
    ngonlenin.fail = () => new Response("Bad gateway", { status: 502 });
    vi.advanceTimersByTime(62 * minute);
    await t.action(internal.ngonlenin.poll, {});
    expect(await attempts()).toMatchObject([{ status: "pending" }]);
    ngonlenin.fail = null;
    ngonlenin.pay(id);
    vi.advanceTimersByTime(minute);
    await t.action(internal.ngonlenin.poll, {});
    expect(await attempts()).toMatchObject([{ status: "paid", confirmedVia: "poll" }]);
  });
});

/** An owner of the dashboard: a member profile and the owners' email list. */
async function staff(t: Test) {
  vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
  const owner = await account(t, "owner@example.com");
  await t.run((ctx) => ctx.db.insert("memberProfiles", {
    ownerId: owner.id, fullName: "Aldio Lisafron", campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: Date.now(), memberType: "member", completedAt: Date.now(),
  }));
  return owner;
}
const accessLog = (t: Test) => t.run((ctx) => ctx.db.query("accessLog").collect());
/** Every attempt on one page of the staff list (#787). */
const allPayments = { search: "", status: "all" as const, page: 1, pageSize: 100 };

describe("payments for staff", () => {
  beforeEach(() => { vi.stubEnv("NGONLENIN_WEBHOOK_SECRET", secret); });

  it("lists every attempt with its team and how it was confirmed, and the paid payments no attempt matches", async () => {
    const { t, ngonlenin, id } = await pending();
    ngonlenin.pay(id);
    await webhook(t, paidEvent(id));
    ngonlenin.payments.set("tx-lost", { id: "tx-lost", status: "paid", amount: 150000, method: "va", expiresAt: Date.now(), paidAt: Date.now() });
    await webhook(t, paidEvent("tx-lost"));
    const owner = await staff(t);
    const { rows: attempts, unmatched } = await owner.query(api.leaguePayments.staffPayments, allPayments);
    expect(attempts).toMatchObject([{ team: { name: "Tim Hujan" }, wave: "regular", amount: qris.total, price: 150000, fee: qris.fee, method: "qris", status: "paid", paymentTransactionId: id, confirmedVia: "webhook", paidAt: Date.now() }]);
    expect(unmatched).toMatchObject([{ paymentTransactionId: "tx-lost", outcome: "unmatched", amount: 150000, status: "paid", team: null, expected: null }]);
    // @ts-expect-error Only the old Convex client sends {}. No paidTwice on the old attempts.
    expect(await owner.query(api.leaguePayments.staffPayments, {})).toEqual({ attempts: await owner.query(api.leaguePayments.exportAttempts, {}), unmatched });
  });

  it("shows a payment for another amount with the team and the amount expected", async () => {
    const { t, ngonlenin, id } = await pending();
    ngonlenin.pay(id, 1500);
    await webhook(t, paidEvent(id));
    const { rows: attempts, unmatched } = await (await staff(t)).query(api.leaguePayments.staffPayments, allPayments);
    expect(attempts).toMatchObject([{ status: "failed", error: expect.any(String) }]);
    expect(unmatched).toMatchObject([{ outcome: "mismatch", amount: 1500, expected: qris.total, team: { name: "Tim Hujan" } }]);
  });

  it("marks a team paid by bank transfer with a reason, logs it, and turns the team Terdaftar", async () => {
    const { t, captain, member, teamId } = await world();
    const owner = await staff(t);
    const markPaid = (args: object = {}) => owner.mutation(api.leaguePayments.markPaid, { teamId: teamId as Id<"leagueTeams">, amount: 150000, reason: "Transfer BCA 10 Des, bukti di grup panitia", ...args });
    await expect(markPaid({ reason: "   " })).rejects.toMatchObject(refused("VALIDATION"));
    await expect(markPaid({ amount: 0 })).rejects.toMatchObject(refused("VALIDATION"));
    await expect(markPaid({ amount: 1500.5 })).rejects.toMatchObject(refused("VALIDATION"));
    await markPaid();
    const [row] = await t.run((ctx) => ctx.db.query("leaguePayments").collect());
    // A transfer has no gateway, so no service fee.
    expect(row).toMatchObject({ status: "paid", method: "transfer", amount: 150000, price: 150000, fee: 0, wave: "regular", confirmedVia: "staff", confirmedBy: owner.id, reason: "Transfer BCA 10 Des, bukti di grup panitia", paidAt: Date.now() });
    expect(await accessLog(t)).toMatchObject([{ actorId: owner.id, targetId: captain.id, change: "leaguePaid", from: "Tim Hujan", to: "Transfer BCA 10 Des, bukti di grup panitia" }]);
    expect(await member.query(api.league.mine, {})).toMatchObject({ team: { paid: { amount: 150000, price: 150000, fee: 0, method: "transfer", reference: row.reference } } });
    expect((await owner.query(api.leagueStaff.teams, { search: "", track: "all", standing: "all", registration: "all", page: 1, pageSize: 25 })).rows[0]).toMatchObject({ registration: "paid" });
    expect((await owner.query(api.leagueStaff.exportTeams, {}))[0]).toMatchObject({ paid: { amount: 150000 } });
    expect((await owner.query(api.leaguePayments.staffPayments, allPayments)).rows).toMatchObject([{ confirmedVia: "staff", confirmedBy: "Nama owner", reason: "Transfer BCA 10 Des, bukti di grup panitia" }]);
    // Once is enough: a second mark, or the captain paying again, is refused.
    await expect(markPaid()).rejects.toMatchObject(refused("PAID"));
    await expect(captain.mutation(api.leaguePayments.pay, { method: "qris" })).rejects.toMatchObject(refused("PAID"));
    expect(await captain.query(api.leaguePayments.current, {})).toBeNull();
  });

  it("refuses while the captain holds a live QR, and keeps a late payment of it as a second paid attempt", async () => {
    const { t, ngonlenin, id, row, attempts } = await pending();
    const owner = await staff(t);
    const markPaid = () => owner.mutation(api.leaguePayments.markPaid, { teamId: row.teamId, amount: 150000, reason: "Transfer BCA 10 Des" });
    await expect(markPaid()).rejects.toMatchObject({ data: { code: "PAYING", message: expect.stringContaining("berlaku sampai 2026-12-10 10:05 WIB") } });
    vi.advanceTimersByTime(qrisLifetimeMs);
    await markPaid();
    // The gateway still takes the expired QR: both payments count, and the later one says to return it (#675).
    ngonlenin.pay(id);
    await webhook(t, paidEvent(id));
    const [qr, transfer] = await attempts();
    expect([[qr.method, qr.status], [transfer.method, transfer.status]]).toEqual([["qris", "paid"], ["transfer", "paid"]]);
    expect(qr.reason).toBe(`Pembayaran kedua: tim ini sudah lunas lewat ${transfer.reference}. Kembalikan Rp${qris.total.toLocaleString("id-ID")} ke kapten.`);
  });

  it("refuses a team that has not pressed Daftar", async () => {
    const t = setup();
    const captain = await account(t, "kapten@example.com");
    const teamId = await captain.mutation(api.league.create, { name: "Tim Hujan", track: "software" });
    await expect((await staff(t)).mutation(api.leaguePayments.markPaid, { teamId: teamId as Id<"leagueTeams">, amount: 150000, reason: "Transfer" })).rejects.toMatchObject(refused("NOT_REGISTERED"));
  });

  it("gives staff a page of attempts by status, found by team, code, reference or Ngonlenin ID, with the season's summary (#787)", async () => {
    const t = setup();
    const owner = await staff(t);
    const now = Date.now();
    const ids = await t.run(async (ctx) => {
      const teamIds = [];
      for (const [name, code] of [["Tim Hujan", "HUJAN234"], ["Tim Pelangi", "PELANG23"], ["Tim Senja", "SENJA234"]]) {
        teamIds.push(await ctx.db.insert("leagueTeams", { season: leagueSeason, name, track: "software", code, inviteToken: `I${code}`, captainId: owner.id, createdBy: owner.id, createdAt: now, updatedAt: now }));
      }
      // Oldest first: Hujan expired, then paid; Pelangi failed; Senja paid by QRIS and then again by staff; Senja still waits on a new code.
      const attempts = [[0, "expired", undefined], [0, "paid", "tx-hujan"], [1, "failed", undefined], [2, "paid", "tx-senja"], [2, "paid", undefined], [2, "pending", "tx-baru"]] as const;
      const rows = [];
      for (const [index, [team, status, transaction]] of attempts.entries()) {
        rows.push(await ctx.db.insert("leaguePayments", {
          teamId: teamIds[team], season: leagueSeason, reference: `TL${index}REF`, status, method: transaction ? "qris" : "transfer", amount: 150000, price: 150000, fee: 0, wave: "regular",
          startedBy: owner.id, createdAt: now + index * 1000, updatedAt: now, ...(transaction ? { paymentTransactionId: transaction } : {}),
          ...(status === "paid" ? { paidAt: now, confirmedVia: transaction ? "webhook" as const : "staff" as const, ...(transaction ? {} : { confirmedBy: owner.id, reason: "Transfer BCA" }) } : {}),
        }));
      }
      return rows;
    });
    const list = { search: "", status: "all" as "all" | "paid" | "waiting" | "expired" | "failed", page: 1, pageSize: 4 };
    const page = (args: Partial<typeof list>) => owner.query(api.leaguePayments.staffPayments, { ...list, ...args });
    const references = (result: { rows: { reference: string }[] }) => result.rows.map((row) => row.reference);
    const first = await page({});
    // Newest first; the summary and the payments to check are the season's, whatever the page.
    expect(first).toMatchObject({ total: 6, page: 1, pageSize: 4, pageCount: 2, counts: { all: 6, paid: 3, waiting: 1, expired: 1, failed: 1 }, summary: { attempts: 6, paid: 3, price: 450000 }, twice: [{ _id: expect.any(String), name: "Tim Senja", code: "SENJA234" }] });
    expect(references(first)).toEqual(["TL5REF", "TL4REF", "TL3REF", "TL2REF"]);
    expect(first.rows[1]).toMatchObject({ _id: ids[4], team: { name: "Tim Senja" }, status: "paid", confirmedVia: "staff", confirmedBy: "Nama owner", paidTwice: true });
    expect(first.rows[0]).toMatchObject({ status: "pending", paidTwice: false });
    expect(references(await page({ page: 2 }))).toEqual(["TL1REF", "TL0REF"]);
    // A page past the end comes back as the last one.
    expect(await page({ page: 9 })).toMatchObject({ page: 2, pageCount: 2 });
    // The status and the search narrow before the page is cut, and the counts follow the search.
    expect(references(await page({ status: "paid" }))).toEqual(["TL4REF", "TL3REF", "TL1REF"]);
    expect(references(await page({ status: "waiting" }))).toEqual(["TL5REF"]);
    expect(await page({ search: "senja" })).toMatchObject({ total: 3, counts: { all: 3, paid: 2, waiting: 1, expired: 0 }, summary: { attempts: 6 } });
    expect(references(await page({ search: "pelang23" }))).toEqual(["TL2REF"]);
    expect(references(await page({ search: "tl0ref" }))).toEqual(["TL0REF"]);
    expect(references(await page({ search: "tx-hujan" }))).toEqual(["TL1REF"]);
    expect(await page({ search: "senja", status: "failed" })).toMatchObject({ total: 0, rows: [], page: 1, pageCount: 1 });
    // The CSV reads every attempt, newest first, whatever the page.
    expect((await owner.query(api.leaguePayments.exportAttempts, {})).map((row) => [row.reference, row.team?.code, row.confirmedBy])).toEqual([
      ["TL5REF", "SENJA234", null], ["TL4REF", "SENJA234", "Nama owner"], ["TL3REF", "SENJA234", null], ["TL2REF", "PELANG23", null], ["TL1REF", "HUJAN234", null], ["TL0REF", "HUJAN234", null],
    ]);
    // A member without "Lihat Tech League" is refused both.
    const member = await account(t, "member@example.com");
    await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: member.id, fullName: "Nama member", campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: now, memberType: "member", completedAt: now }));
    await expect(member.query(api.leaguePayments.staffPayments, list)).rejects.toMatchObject(refused("FORBIDDEN"));
    await expect(member.query(api.leaguePayments.exportAttempts, {})).rejects.toMatchObject(refused("FORBIDDEN"));
  });

  it("logs each download of the payments CSV with its row count", async () => {
    const { t } = await pending();
    const owner = await staff(t);
    expect(await owner.mutation(api.leaguePayments.exportPayments, {})).toBe(1);
    expect(await accessLog(t)).toMatchObject([{ actorId: owner.id, targetId: "", change: "leaguePaymentsExport", from: "", to: "1" }]);
  });
});

describe("extending a team's deadline to pay (#835)", () => {
  const day = 86_400_000;
  const extend = (owner: Awaited<ReturnType<typeof staff>>, teamId: string, days = 1, reason = "Kendala bank kapten") =>
    owner.mutation(api.leaguePayments.extendPayBy, { teamId: teamId as Id<"leagueTeams">, days, reason });
  const lockOf = async (t: Test, teamId: string) => (await t.run((ctx) => ctx.db.get(teamId as Id<"leagueTeams">)))!.registrationLock!;

  it("moves the stored deadline by whole days from where it stands, keeps the wave and price, and logs it", async () => {
    const { t, captain, teamId } = await world();
    const owner = await staff(t);
    const before = await lockOf(t, teamId);
    expect(before.payBy).toBeDefined();
    const payBy = await extend(owner, teamId, 2, "  Kendala bank kapten  ");
    expect(payBy).toBe(before.payBy! + 2 * day);
    expect(await lockOf(t, teamId)).toEqual({ ...before, payBy });
    expect(await accessLog(t)).toMatchObject([{ actorId: owner.id, targetId: captain.id, change: "leaguePayBy", from: "Tim Hujan", to: "Kendala bank kapten", detail: `${before.payBy},${payBy}` }]);
    // A second extension counts from the new deadline.
    expect(await extend(owner, teamId)).toBe(payBy + day);
  });

  it("counts from payByBeforeOpen for a team that registered before payment opened", async () => {
    const { t, teamId } = await world();
    const owner = await staff(t);
    const early = { ...(await lockOf(t, teamId)) };
    delete early.payBy;
    await t.run((ctx) => ctx.db.patch(teamId as Id<"leagueTeams">, { registrationLock: early }));
    expect(await extend(owner, teamId)).toBe(Date.parse("2026-12-13T23:59:59.999+07:00"));
    expect(await accessLog(t)).toMatchObject([{ detail: `${Date.parse("2026-12-12T23:59:59.999+07:00")},${Date.parse("2026-12-13T23:59:59.999+07:00")}` }]);
  });

  it("makes a lapsed team payable again, and Daftar keeps the wave and price while the extension holds", async () => {
    const { t, captain, teamId, attempts } = await world();
    const owner = await staff(t);
    const before = await lockOf(t, teamId);
    vi.setSystemTime(before.payBy! + minute);
    await expect(captain.mutation(api.leaguePayments.pay, { method: "qris" })).rejects.toMatchObject(refused("NOT_REGISTERED"));
    const page = { search: "", track: "all" as const, standing: "all" as const, registration: "all" as const, page: 1, pageSize: 25 };
    expect((await owner.query(api.leagueStaff.teams, page)).rows[0]).toMatchObject({ registration: "lapsed" });
    const payBy = await extend(owner, teamId);
    expect((await owner.query(api.leagueStaff.teams, page)).rows[0]).toMatchObject({ registration: "pending", lock: { payBy } });
    // A Daftar now would lock today's price; the extended lock holds instead.
    wave.price = 160000;
    await captain.mutation(api.league.register, { accepted: true });
    expect(await lockOf(t, teamId)).toEqual({ ...before, payBy });
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    expect(await attempts()).toMatchObject([{ status: "claimed", price: 150000, wave: "regular" }]);
  });

  it("refuses a paid team, a withdrawn team, a team that has not pressed Daftar, bad days or no reason, and anyone without league.manage", async () => {
    const { t, captain, member, teamId } = await world();
    const owner = await staff(t);
    const before = await lockOf(t, teamId);
    for (const days of [0, 1.5, 15]) await expect(extend(owner, teamId, days)).rejects.toMatchObject(refused("VALIDATION"));
    await expect(extend(owner, teamId, 1, "   ")).rejects.toMatchObject(refused("VALIDATION"));
    await expect(extend(owner, teamId, 1, "x".repeat(501))).rejects.toMatchObject(refused("VALIDATION"));
    for (const caller of [captain, member]) await expect(caller.mutation(api.leaguePayments.extendPayBy, { teamId: teamId as Id<"leagueTeams">, days: 1, reason: "Minta" })).rejects.toThrow();
    await expect(captain.query(api.leaguePayments.payByExtendable, {})).rejects.toThrow();
    await t.run((ctx) => ctx.db.patch(teamId as Id<"leagueTeams">, { withdrawnAt: Date.now() }));
    await expect(extend(owner, teamId)).rejects.toMatchObject(refused("WITHDRAWN"));
    await t.run((ctx) => ctx.db.patch(teamId as Id<"leagueTeams">, { withdrawnAt: undefined }));
    await t.run((ctx) => ctx.db.insert("leaguePayments", {
      teamId: teamId as Id<"leagueTeams">, season: leagueSeason, reference: "TL23456789ABCDEFGHJK", status: "paid", method: "transfer", amount: 150000, wave: "regular",
      startedBy: "staff", createdAt: Date.now(), updatedAt: Date.now(), paidAt: Date.now(), confirmedVia: "staff", confirmedBy: "staff", reason: "Transfer BCA",
    }));
    await expect(extend(owner, teamId)).rejects.toMatchObject(refused("PAID"));
    const other = await account(t, "lain@example.com");
    const unregistered = await other.mutation(api.league.create, { name: "Tim Angin", track: "software" });
    await expect(extend(owner, unregistered)).rejects.toMatchObject(refused("NOT_REGISTERED"));
    expect(await lockOf(t, teamId)).toEqual(before);
    expect(await accessLog(t)).toEqual([]);
  });

  it("extends all at once only the teams that qualify, at most 100 a call", async () => {
    const { t, teamId } = await world();
    const owner = await staff(t);
    const lock = await lockOf(t, teamId);
    const now = Date.now();
    const team = (name: string, extra: object) => t.run((ctx) => ctx.db.insert("leagueTeams", {
      season: leagueSeason, name, track: "software", code: name.slice(4, 10).toUpperCase().padEnd(6, "X"), inviteToken: name, createdBy: "staff", createdAt: now, updatedAt: now, ...extra,
    }));
    const lapsed = await team("Tim Lewat", { registrationLock: { ...lock, payBy: now - minute } });
    const imported = await team("Tim Impor", { registrationLock: lock, registration: { paid: true, importedAt: now, importedBy: "staff" } });
    const transferred = await team("Tim Transfer", { registrationLock: lock });
    await t.run((ctx) => ctx.db.insert("leaguePayments", {
      teamId: transferred, season: leagueSeason, reference: "TL23456789ABCDEFGHJK", status: "paid", method: "transfer", amount: 150000, wave: "regular",
      startedBy: "staff", createdAt: now, updatedAt: now, paidAt: now, confirmedVia: "staff", confirmedBy: "staff", reason: "Transfer BCA",
    }));
    const withdrawn = await team("Tim Mundur", { registrationLock: lock, withdrawnAt: now });
    const unregistered = await team("Tim Angin", {});
    expect(await owner.query(api.leaguePayments.payByExtendable, {})).toEqual([
      { _id: lapsed, name: "Tim Lewat", payBy: now - minute }, { _id: teamId, name: "Tim Hujan", payBy: lock.payBy },
    ]);
    const all = [teamId as Id<"leagueTeams">, lapsed, imported, transferred, withdrawn, unregistered];
    const extendAll = (teamIds: Id<"leagueTeams">[]) => owner.mutation(api.leaguePayments.extendPayByAll, { teamIds, days: 3, reason: "Ngonlenin gangguan" });
    await expect(extendAll(Array(101).fill(lapsed))).rejects.toMatchObject(refused("VALIDATION"));
    expect(await extendAll(all)).toEqual({ extended: 2, skipped: 4 });
    expect((await lockOf(t, teamId)).payBy).toBe(lock.payBy! + 3 * day);
    expect((await lockOf(t, lapsed)).payBy).toBe(now - minute + 3 * day);
    for (const id of [imported, transferred, withdrawn]) expect(await lockOf(t, id)).toEqual(lock);
    expect((await t.run((ctx) => ctx.db.get(unregistered)))!.registrationLock).toBeUndefined();
    expect((await accessLog(t)).map((row) => [row.change, row.from])).toEqual([["leaguePayBy", "Tim Hujan"], ["leaguePayBy", "Tim Lewat"]]);
  });
});

describe("on Ngonlenin's merchant API (#755)", () => {
  const merchantId = "0193f000-0000-7000-8000-00000000abcd";
  beforeEach(() => {
    vi.stubEnv("NGONLENIN_API_URL", "https://api.ngonlenin.test");
    vi.stubEnv("NGONLENIN_MERCHANT_ID", merchantId);
    vi.stubEnv("NGONLENIN_WEBHOOK_SECRET", secret);
  });
  /** Runs a create sent again after `createRetryMs`. */
  const retry = async (t: Test) => { vi.advanceTimersByTime(5_000); await runDue(t); };

  it("creates under the merchant with our reference, reads by it, and settles on the v1 webhook", async () => {
    const { t, ngonlenin, captain, attempts } = await world();
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    const [row] = await attempts();
    expect(ngonlenin.creates).toEqual([{ orderReference: row.reference, amount: String(qris.total), method: "qris", customer: { name: "Nama kapten", email: "kapten@example.com" } }]);
    expect(row).toMatchObject({ status: "pending", paymentTransactionId: "0193a1b2-0000-7000-8000-000000000001", qrCode: expect.stringContaining("000201") });
    // An attempt whose create answer was lost has no id: the webhook's orderReference still finds it, and gives it the id.
    await t.run((ctx) => ctx.db.patch(row._id, { paymentTransactionId: undefined }));
    ngonlenin.pay("0193a1b2-0000-7000-8000-000000000001");
    const paidAt = new Date(Date.now() - minute).toISOString();
    const envelope = { id: "ev-1", type: "payment.paid", merchantId, createdAt: paidAt, data: { paymentTransactionId: "0193a1b2-0000-7000-8000-000000000001", orderReference: row.reference, status: "paid", amount: String(qris.total), orderId: null, paidAt } };
    expect((await webhook(t, envelope)).status).toBe(200);
    expect(ngonlenin.reads).toEqual([row.reference]);
    expect(await attempts()).toMatchObject([{ status: "paid", confirmedVia: "webhook", paidAt: Date.parse(paidAt), paymentTransactionId: "0193a1b2-0000-7000-8000-000000000001" }]);
    // Ngonlenin retries a delivery; the retry is answered as a duplicate.
    expect(await (await webhook(t, envelope)).json()).toEqual({ ok: true, duplicate: true });
    expect(await (await webhook(t, { id: "ev-2", type: "webhook.test", merchantId, data: {} }, { event: "webhook.test" })).json()).toEqual({ ok: true, test: true });
  });

  it("sends the same create again after a 503 and while the gateway is still processing, making one payment", async () => {
    const { t, ngonlenin, captain, attempts } = await world();
    let calls = 0;
    ngonlenin.fail = () => ++calls === 1 ? Response.json({ message: "Service unavailable", data: {}, meta: { requestId: "req-503" } }, { status: 503 }) : null;
    ngonlenin.merchantStatus = "processing";
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    expect(await attempts()).toMatchObject([{ status: "claimed" }]);
    await retry(t);
    expect(await attempts()).toMatchObject([{ status: "claimed" }]);
    ngonlenin.payments.get("0193a1b2-0000-7000-8000-000000000001")!.status = "awaiting_payment";
    await retry(t);
    expect(ngonlenin.creates).toHaveLength(2);
    expect(ngonlenin.creates[1]).toEqual(ngonlenin.creates[0]);
    expect(ngonlenin.payments.size).toBe(1);
    expect(await attempts()).toMatchObject([{ status: "pending", paymentTransactionId: "0193a1b2-0000-7000-8000-000000000001" }]);
  });

  it("keeps what Ngonlenin said about a create that failed, and lets the captain try again", async () => {
    const { t, ngonlenin, captain, attempts } = await world();
    ngonlenin.merchantStatus = "failed";
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    expect(await attempts()).toMatchObject([{ status: "failed", error: "Ngonlenin gagal membuat pembayaran (status failed, request req-1)." }]);
    ngonlenin.merchantStatus = "awaiting_payment";
    ngonlenin.fail = () => Response.json({ message: "amount: Invalid", data: { errors: [] }, meta: { requestId: "req-400" } }, { status: 400 });
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    // A 400 is not sent again: the same request would fail the same way.
    expect((await attempts()).map((row) => row.error)).toEqual(["Ngonlenin gagal membuat pembayaran (status failed, request req-1).", "amount: Invalid (HTTP 400, request req-400)"]);
    ngonlenin.fail = () => new Response("down", { status: 502 });
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    for (let round = 0; round <= 3; round++) await (round ? retry(t) : runDue(t));
    expect((await attempts()).at(-1)).toMatchObject({ status: "failed", error: "Ngonlenin menjawab 502. (HTTP 502)" });
  });

  it("offers only the banks the merchant API takes", async () => {
    const { t, ngonlenin, captain } = await world();
    expect(await captain.query(api.leaguePayments.banks, {})).toEqual(merchantApiBanks);
    await expect(captain.mutation(api.leaguePayments.pay, { method: "va", bank: "bca" })).rejects.toMatchObject(refused("VALIDATION"));
    await captain.mutation(api.leaguePayments.pay, { method: "va", bank: "bni" });
    await runDue(t);
    expect(ngonlenin.creates).toMatchObject([{ method: "va", bank: "bni" }]);
    vi.stubEnv("NGONLENIN_API_URL", apiUrl);
    expect(await captain.query(api.leaguePayments.banks, {})).toEqual(vaBanks.map((bank) => bank.code));
  });
});

describe("a new code once the last one expired (#675)", () => {
  beforeEach(() => { vi.stubEnv("NGONLENIN_WEBHOOK_SECRET", secret); });
  const paidReference = async (member: Awaited<ReturnType<typeof world>>["member"]) => {
    const mine = await member.query(api.league.mine, {});
    return mine.eligible ? mine.team?.paid?.reference : undefined;
  };

  it("makes a new QRIS code at the same price and wave once the first expired, and keeps reading the first", async () => {
    const { t, ngonlenin, captain, attempts } = await pending();
    vi.advanceTimersByTime(qrisLifetimeMs);
    expect(await captain.query(api.leaguePayments.current, {})).toMatchObject({ status: "pending", expiresAt: Date.now() });
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    const [first, second] = await attempts();
    expect(second).toMatchObject({ status: "pending", amount: first.amount, price: first.price, fee: first.fee, wave: first.wave, expiresAt: Date.now() + qrisLifetimeMs });
    expect(second.reference).not.toBe(first.reference);
    // Before the new code was made, the first was read once more; it is read on until ten minutes after it expired.
    expect(ngonlenin.reads).toEqual([first.paymentTransactionId]);
    vi.advanceTimersByTime(minute);
    await t.action(internal.ngonlenin.poll, {});
    expect(ngonlenin.reads.slice(1).sort()).toEqual([first.paymentTransactionId, second.paymentTransactionId].sort());
  });

  it("settles the team instead of making a new code when the old one turns out paid", async () => {
    const { t, ngonlenin, captain, member, id, row, attempts } = await pending();
    vi.advanceTimersByTime(qrisLifetimeMs);
    // The QR was paid at the last moment; neither webhook nor poll has said so yet.
    ngonlenin.pay(id);
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    expect(ngonlenin.creates).toHaveLength(1);
    expect(await attempts()).toMatchObject([{ status: "paid", confirmedVia: "poll" }, { status: "failed", error: `Tidak dibuat: pembayaran ${row.reference} ternyata sudah lunas.` }]);
    expect(await paidReference(member)).toBe(row.reference);
    await expect(captain.mutation(api.leaguePayments.pay, { method: "qris" })).rejects.toMatchObject(refused("PAID"));
  });

  it("settles the team once when the old code is paid after the new one is made, and marks the second payment for staff to return", async () => {
    const { t, ngonlenin, captain, member, id, row, attempts } = await pending();
    vi.advanceTimersByTime(qrisLifetimeMs);
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    const [, next] = await attempts();
    // The old QR is paid after the new one exists: the next poll, still within ten minutes of its expiry, settles the team.
    ngonlenin.pay(id);
    vi.advanceTimersByTime(minute);
    await t.action(internal.ngonlenin.poll, {});
    expect(await paidReference(member)).toBe(row.reference);
    // Someone pays the new QR too, and its webhook comes in: the team stays settled by the first, and staff see a refund.
    vi.advanceTimersByTime(minute);
    ngonlenin.pay(next.paymentTransactionId!);
    await webhook(t, paidEvent(next.paymentTransactionId!));
    const [first, second] = await attempts();
    expect([first.status, first.reason, second.status]).toEqual(["paid", undefined, "paid"]);
    expect(second.reason).toContain(`Pembayaran kedua: tim ini sudah lunas lewat ${row.reference}`);
    expect(await paidReference(member)).toBe(row.reference);
    // The poll's own late read of the first changes nothing more.
    await t.action(internal.ngonlenin.poll, {});
    expect((await attempts()).filter((attempt) => attempt.status === "paid")).toHaveLength(2);
  });

  it("lets a team start at most eight payments an hour, and says when it may start the next", async () => {
    const { t, captain, attempts } = await world();
    const started = Date.now();
    for (let n = 0; n < maxAttemptsPerHour; n++) {
      await captain.mutation(api.leaguePayments.pay, { method: "qris" });
      await runDue(t);
      vi.advanceTimersByTime(qrisLifetimeMs);
    }
    await expect(captain.mutation(api.leaguePayments.pay, { method: "qris" })).rejects.toMatchObject({ data: { code: "RATE_LIMITED", message: expect.stringContaining("11.00 WIB") } });
    vi.setSystemTime(started + 3600_000 + 1);
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    expect(await attempts()).toHaveLength(maxAttemptsPerHour + 1);
  });

  it("lets a team whose tries all failed or expired pay, as the teams caught by Ngonlenin's migration on 7 December", async () => {
    const { t, ngonlenin, captain, teamId, attempts } = await world();
    const earlier = Date.now() - 2 * 86400000;
    await t.run(async (ctx) => {
      for (let n = 0; n < 10; n++) {
        await ctx.db.insert("leaguePayments", {
          teamId, season: leagueSeason, reference: `TLOLD${n}`, status: n < 9 ? "failed" : "expired", method: "qris", amount: qris.total, price: 150000, fee: qris.fee, wave: "regular",
          ...(n < 9 ? {} : { paymentTransactionId: "tx-old", expiresAt: earlier + qrisLifetimeMs }), startedBy: captain.id, createdAt: earlier + n * minute, updatedAt: earlier + n * minute,
        });
      }
    });
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    expect(ngonlenin.creates).toHaveLength(1);
    expect((await attempts()).at(-1)).toMatchObject({ status: "pending", qrCode: expect.stringContaining("000201") });
    expect(await captain.query(api.leaguePayments.current, {})).toMatchObject({ status: "pending", expiresAt: Date.now() + qrisLifetimeMs });
  });
});

describe("the payment log (#838)", () => {
  beforeEach(() => { vi.stubEnv("NGONLENIN_WEBHOOK_SECRET", secret); });
  const log = (t: Test) => t.run((ctx) => ctx.db.query("leaguePaymentLog").collect());
  const tally = async (t: Test) => (await log(t)).reduce<Record<string, number>>((sum, event) => ({ ...sum, [event.kind]: (sum[event.kind] ?? 0) + 1 }), {});
  const summary = (t: Test, teamId: string) => t.run((ctx) => ctx.db.query("leaguePaymentLogTeams").withIndex("by_team", (q) => q.eq("teamId", teamId as Id<"leagueTeams">)).unique());

  it("writes one event per change from Daftar to paid, and nothing for a read that changes nothing", async () => {
    const { t, ngonlenin, captain, teamId, attempts } = await world();
    expect(await log(t)).toMatchObject([{ kind: "locked", teamId, actor: "captain", actorId: captain.id, source: "captain", wave: "regular", price: 150000, rebuilt: false }]);
    await captain.mutation(api.leaguePayments.pay, { method: "va", bank: "bca" });
    await runDue(t);
    const [row] = await attempts();
    const [, claimed, created] = await log(t);
    expect(claimed).toMatchObject({ kind: "claimed", paymentId: row._id, statusAfter: "claimed", method: "va", bank: "bca", amount: row.amount, price: 150000, fee: row.fee, reference: row.reference });
    // Ngonlenin's answer, its VA number only partly.
    expect(created).toMatchObject({ kind: "created", actor: "ngonlenin", source: "api", statusBefore: "claimed", statusAfter: "pending", transactionId: row.paymentTransactionId, expiresAt: row.expiresAt, vaNumber: "8808••••••••0000" });
    // A read that finds it still waiting only stamps the attempt.
    vi.advanceTimersByTime(minute);
    await t.action(internal.ngonlenin.poll, {});
    expect(await log(t)).toHaveLength(3);
    ngonlenin.pay(row.paymentTransactionId!);
    await webhook(t, paidEvent(row.paymentTransactionId!, row.amount));
    await webhook(t, paidEvent(row.paymentTransactionId!, row.amount));
    await t.action(internal.ngonlenin.poll, {});
    expect(await tally(t)).toEqual({ locked: 1, claimed: 1, created: 1, webhook: 2, paid: 1 });
    const events = await log(t);
    expect(events.find((event) => event.kind === "paid")).toMatchObject({ source: "webhook", statusBefore: "pending", statusAfter: "paid", amountRead: row.amount, readStatus: "paid" });
    expect(events.filter((event) => event.kind === "webhook").map((event) => event.webhookOutcome)).toEqual(["paid", "duplicate"]);
    expect(await summary(t, teamId)).toMatchObject({ events: 6, attempts: 1, paid: 1, status: "paid", amount: row.amount, failures: 0, lastKind: "webhook" });
  });

  it("logs a failed create, a claim that timed out and an expiry once each", async () => {
    const { t, ngonlenin, captain, teamId } = await world();
    ngonlenin.fail = () => Response.json({ code: "INTERNAL_ERROR", message: "AsteriPay checkout ditolak" }, { status: 500 });
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    ngonlenin.fail = null;
    // A claim whose action never answers, then a new one replaces it.
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    vi.advanceTimersByTime(claimTimeoutMs);
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    vi.advanceTimersByTime(qrisLifetimeMs + lateReadsMs);
    await t.action(internal.ngonlenin.poll, {});
    vi.advanceTimersByTime(minute);
    await t.action(internal.ngonlenin.poll, {});
    expect(await tally(t)).toEqual({ locked: 1, claimed: 3, failed: 1, timedOut: 1, created: 1, expired: 1 });
    const events = await log(t);
    expect(events.find((event) => event.kind === "failed")).toMatchObject({ actor: "ngonlenin", source: "api", statusBefore: "claimed", statusAfter: "failed", reason: "AsteriPay checkout ditolak (HTTP 500)", problem: "failed" });
    expect(events.find((event) => event.kind === "timedOut")).toMatchObject({ actor: "system", source: "captain", statusAfter: "failed", problem: "failed" });
    expect(events.find((event) => event.kind === "expired")).toMatchObject({ actor: "system", source: "poll", statusBefore: "pending", statusAfter: "expired" });
    expect(await summary(t, teamId)).toMatchObject({ attempts: 3, paid: 0, status: "expired", failures: 2 });
  });

  it("logs a mismatch and a webhook no attempt knows as problems", async () => {
    const { t, ngonlenin, id, teamId } = await pending();
    ngonlenin.payments.set("tx-lost", { id: "tx-lost", status: "paid", amount: 150000, method: "qris", expiresAt: Date.now() + 60 * minute, paidAt: Date.now() });
    await webhook(t, paidEvent("tx-lost"));
    expect((await log(t)).at(-1)).toMatchObject({ kind: "webhook", webhookOutcome: "unmatched", transactionId: "tx-lost", amountRead: 150000, problem: "unmatched" });
    expect((await log(t)).at(-1)).not.toHaveProperty("teamId");
    // Paid at the gateway for the registration fee alone.
    ngonlenin.pay(id, 150000);
    await webhook(t, paidEvent(id));
    expect((await log(t)).filter((event) => event.problem).map((event) => [event.kind, event.problem])).toEqual([["webhook", "unmatched"], ["failed", "mismatch"], ["webhook", "mismatch"]]);
    expect((await log(t)).find((event) => event.kind === "failed")).toMatchObject({ source: "webhook", amountRead: 150000, reason: "Ngonlenin mencatat lunas Rp150.000, bukan Rp154.959." });
    expect(await summary(t, teamId)).toMatchObject({ mismatches: 2, paid: 0, status: "failed" });
  });

  it("logs a second payment of a settled team as a problem, with the refund note", async () => {
    const { t, ngonlenin, captain, id, row, teamId, attempts } = await pending();
    vi.advanceTimersByTime(qrisLifetimeMs);
    await captain.mutation(api.leaguePayments.pay, { method: "qris" });
    await runDue(t);
    const [, next] = await attempts();
    ngonlenin.pay(id);
    vi.advanceTimersByTime(minute);
    await t.action(internal.ngonlenin.poll, {});
    vi.advanceTimersByTime(minute);
    ngonlenin.pay(next.paymentTransactionId!);
    await webhook(t, paidEvent(next.paymentTransactionId!));
    const paid = (await log(t)).filter((event) => event.kind === "paid");
    expect(paid).toMatchObject([{ paymentId: row._id, source: "poll" }, { paymentId: next._id, source: "webhook", problem: "twice", reason: expect.stringContaining(`sudah lunas lewat ${row.reference}`) }]);
    expect(paid[0]).not.toHaveProperty("problem");
    expect(await summary(t, teamId)).toMatchObject({ attempts: 2, paid: 2, status: "paid", amount: row.amount });
  });

  it("logs Tandai lunas, Perpanjang batas bayar and a confirmed team withdrawal with who did it and why", async () => {
    const { t, captain, teamId } = await world();
    const other = await world();
    const owner = await staff(t);
    const lock = (await t.run((ctx) => ctx.db.get(teamId)))!.registrationLock!;
    await owner.mutation(api.leaguePayments.extendPayBy, { teamId, days: 2, reason: "Kendala bank kapten" });
    await owner.mutation(api.leaguePayments.markPaid, { teamId, amount: 150000, reason: "Transfer BCA" });
    const [extension] = await accessLog(t);
    const withdrawalId = await t.run((ctx) => ctx.db.insert("leagueWithdrawals", { teamId, season: leagueSeason, ownerId: captain.id, kind: "team", key: "w/1", name: "mundur.pdf", size: 2048, state: "waiting", createdAt: Date.now() }));
    await owner.mutation(api.leagueWithdrawals.decide, { withdrawalId, decision: "confirmed" });
    const [, extended, marked, withdrawn] = await log(t);
    expect(extended).toMatchObject({ kind: "payByExtended", actor: "staff", actorId: owner.id, source: "staff", payByBefore: lock.payBy, payBy: lock.payBy! + 2 * 86_400_000, reason: "Kendala bank kapten", key: `access:${extension._id}` });
    expect(marked).toMatchObject({ kind: "markedPaid", actorId: owner.id, method: "transfer", amount: 150000, statusAfter: "paid", reason: "Transfer BCA" });
    expect(withdrawn).toMatchObject({ kind: "withdrawn", teamId, actorId: owner.id, key: `withdrawal:${withdrawalId}` });
    expect(await summary(t, teamId)).toMatchObject({ events: 4, status: "paid", paid: 1 });
    expect(await log(other.t)).toHaveLength(1);
  });
});
