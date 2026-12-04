import { v, type Infer } from "convex/values";
import { httpAction, internalAction, internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { reply } from "./botApi";
import { ngonlenin } from "./leaguePayments";
import { finalCheckAfterMs } from "../src/lib/league-payment";
import { checkSignature, readPayment, webhookHeaders } from "../src/lib/ngonlenin";

// How a Tech League payment becomes paid (#461, PRD 8.4): Ngonlenin's `payment.paid` webhook makes it fast, and a cron
// that reads every pending payment each minute makes it sure, since the webhook is sent once, with a 10-second timeout
// and no retry. Either way only Ngonlenin's own read (`GET /payments/:id`) marks an attempt paid, and only for the
// attempt's amount.

export const webhookPath = "/league/payments/ngonlenin";
/** The largest webhook body read; Ngonlenin's is about 250 bytes. */
const maxBody = 16 * 1024;

const read = v.union(v.null(), v.object({ status: v.string(), amount: v.number(), paidAt: v.union(v.number(), v.null()) }));
type Read = Infer<typeof read>;
const readOf = (result: Awaited<ReturnType<typeof readPayment>>): Read => result.ok ? { status: result.data.status, amount: result.data.amount, paidAt: result.data.paidAt } : null;
const rupiah = (amount: number) => `Rp${amount.toLocaleString("id-ID")}`;

/**
 * Applies one read of Ngonlenin's payment to its attempt: paid for the attempt's amount marks it paid, however it was
 * before (a payment confirmed late, after it expired, still counts); paid for another amount fails it for staff to look
 * at; failed or cancelled fails it. `final` is the read after expiry: still pending there means expired. A read that
 * failed (null) changes nothing, so the next minute tries again.
 */
async function settleAttempt(ctx: MutationCtx, row: Doc<"leaguePayments">, result: Read, via: "webhook" | "poll", final: boolean) {
  if (row.status === "paid") return "paid" as const;
  const now = Date.now();
  if (!result) return "unconfirmed" as const;
  const checked = { checkedAt: now, updatedAt: now };
  if (result.status === "paid") {
    if (result.amount !== row.amount) {
      await ctx.db.patch(row._id, { ...checked, status: "failed", error: `Ngonlenin mencatat lunas ${rupiah(result.amount)}, bukan ${rupiah(row.amount)}.` });
      return "mismatch" as const;
    }
    await ctx.db.patch(row._id, { ...checked, status: "paid", paidAt: result.paidAt ?? now, confirmedVia: via, error: undefined });
    return "paid" as const;
  }
  if (row.status === "pending" && (result.status === "failed" || result.status === "cancelled")) {
    await ctx.db.patch(row._id, { ...checked, status: "failed", error: `Ngonlenin: ${result.status}.` });
  } else if (row.status === "pending" && final && result.status === "pending") {
    await ctx.db.patch(row._id, { ...checked, status: "expired" });
  } else {
    await ctx.db.patch(row._id, checked);
  }
  return "unconfirmed" as const;
}

/**
 * Records a `payment.paid` webhook once per `paymentTransactionId`. Returns null for a replay, else the attempt it
 * names, if any. A store sale (`orderId`) that names no attempt is recorded as ignored and needs no read.
 */
export const receive = internalMutation({
  args: { paymentTransactionId: v.string(), amount: v.optional(v.number()), paidAt: v.optional(v.number()), orderId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    if (await ctx.db.query("leaguePaymentEvents").withIndex("by_transaction", (q) => q.eq("paymentTransactionId", args.paymentTransactionId)).first()) return null;
    const attempt = await ctx.db.query("leaguePayments").withIndex("by_transaction", (q) => q.eq("paymentTransactionId", args.paymentTransactionId)).first();
    const outcome = !attempt && args.orderId ? "ignored" as const : "received" as const;
    const eventId = await ctx.db.insert("leaguePaymentEvents", { ...args, receivedAt: Date.now(), outcome, ...(attempt ? { paymentId: attempt._id } : {}) });
    return { eventId, known: Boolean(attempt), ignored: outcome === "ignored" };
  },
});

/** Settles a webhook's attempt with Ngonlenin's read, or keeps an id no attempt has as unmatched, for staff. */
export const resolve = internalMutation({
  args: { eventId: v.id("leaguePaymentEvents"), read },
  handler: async (ctx, { eventId, read: result }) => {
    const event = await ctx.db.get(eventId);
    if (!event) return;
    const readFields = result ? { readStatus: result.status, readAmount: result.amount } : {};
    const attempt = event.paymentId && await ctx.db.get(event.paymentId);
    const outcome = attempt ? await settleAttempt(ctx, attempt, result, "webhook", false) : "unmatched";
    await ctx.db.patch(eventId, { outcome, ...readFields });
  },
});

/**
 * Ngonlenin's `payment.paid` webhook (WEBHOOK.md). Without `NGONLENIN_WEBHOOK_SECRET` it answers 503. A missing, wrong
 * or more than five minutes old signature gets 400, as WEBHOOK.md asks; so does a body that isn't JSON. The dashboard's
 * test webhook and other events get 200 and change nothing. A payment is processed once: Ngonlenin's read decides.
 */
export const webhook = httpAction(async (ctx, request) => {
  const secret = process.env.NGONLENIN_WEBHOOK_SECRET?.trim();
  if (!secret) return reply(503, { error: "unavailable" });
  const raw = await request.text();
  if (raw.length > maxBody) return reply(413, { error: "too_large" });
  const check = await checkSignature(secret, { signature: request.headers.get(webhookHeaders.signature), timestamp: request.headers.get(webhookHeaders.timestamp) }, raw, Date.now());
  if (check !== "ok") return reply(400, { error: check === "stale" ? "stale_timestamp" : "invalid_signature" });
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw); } catch { return reply(400, { error: "bad_request" }); }
  if (body?.test === true) return reply(200, { ok: true, test: true });
  const event = request.headers.get(webhookHeaders.event) ?? body?.event;
  const id = typeof body?.paymentTransactionId === "string" ? body.paymentTransactionId : "";
  if (event !== "payment.paid" || !id) return reply(200, { ok: true, ignored: true });
  const paidAt = typeof body.paidAt === "string" ? Date.parse(body.paidAt) : NaN;
  const received = await ctx.runMutation(internal.ngonlenin.receive, {
    paymentTransactionId: id, ...(typeof body.amount === "number" ? { amount: body.amount } : {}), ...(Number.isFinite(paidAt) ? { paidAt } : {}),
    ...(typeof body.orderId === "string" && body.orderId ? { orderId: body.orderId } : {}),
  });
  if (!received) return reply(200, { ok: true, duplicate: true });
  if (received.ignored) return reply(200, { ok: true, ignored: true });
  const config = ngonlenin();
  await ctx.runMutation(internal.ngonlenin.resolve, { eventId: received.eventId, read: config ? readOf(await readPayment(config, id)) : null });
  return reply(200, { ok: true });
});

/** Pending attempts to read at `now`: each until it expires, then once `finalCheckAfterMs` after, oldest read first. */
export const due = internalQuery({
  args: { now: v.number() },
  handler: async (ctx, { now }) => {
    const rows = await ctx.db.query("leaguePayments").withIndex("by_status", (q) => q.eq("status", "pending")).collect();
    return rows
      .filter((row) => row.paymentTransactionId && row.expiresAt !== undefined && (now < row.expiresAt || now >= row.expiresAt + finalCheckAfterMs))
      .sort((a, b) => (a.checkedAt ?? 0) - (b.checkedAt ?? 0))
      .slice(0, 200)
      .map((row) => ({ _id: row._id, paymentTransactionId: row.paymentTransactionId!, final: now >= row.expiresAt! }));
  },
});

export const settle = internalMutation({
  args: { paymentId: v.id("leaguePayments"), read, final: v.boolean() },
  handler: async (ctx, { paymentId, read: result, final }) => {
    const row = await ctx.db.get(paymentId);
    if (row) await settleAttempt(ctx, row, result, "poll", final);
  },
});

/**
 * Every minute (crons.ts): reads each pending payment at Ngonlenin until it expires and once after, so a lost webhook
 * only delays "Terdaftar". Ten reads at a time.
 */
export const poll = internalAction({
  args: {},
  handler: async (ctx) => {
    const config = ngonlenin();
    if (!config) return;
    const rows = await ctx.runQuery(internal.ngonlenin.due, { now: Date.now() });
    for (let start = 0; start < rows.length; start += 10) {
      await Promise.all(rows.slice(start, start + 10).map(async (row) => {
        const result = readOf(await readPayment(config, row.paymentTransactionId));
        await ctx.runMutation(internal.ngonlenin.settle, { paymentId: row._id, read: result, final: row.final });
      }));
    }
  },
});
