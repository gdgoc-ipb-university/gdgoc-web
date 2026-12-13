import { v, type Infer } from "convex/values";
import { httpAction, internalAction, internalMutation, internalQuery, type ActionCtx, type MutationCtx } from "./_generated/server";
import { scheduled } from "./cronTasks";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { reply } from "./botApi";
import { ngonlenin } from "./leaguePayments";
import { lateReadsMs } from "../src/lib/league-payment";
import { paidAttempt } from "./league";
import { logPayment } from "./leaguePaymentLog";
import { leagueSeason } from "../src/lib/league-team";
import { checkSignature, paymentState, readPayment, webhookEvent, webhookHeaders } from "../src/lib/ngonlenin";

// How a Tech League payment becomes paid (#461, PRD 8.4): Ngonlenin's `payment.paid` webhook makes it fast, and a cron
// that reads every pending payment each minute, until ten minutes after it expires, makes it sure, since the webhook is sent once, with a 10-second timeout
// and no retry on the old API (the merchant API retries it, #755). Either way only Ngonlenin's own read marks an attempt
// paid, and only for the attempt's amount.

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
 * at; failed, cancelled, reversed or refunded fails it; expired or superseded expires it. `final` is the read after
 * expiry: still pending there means expired. A read that failed (null) changes nothing, so the next minute tries again.
 * The merchant API's read has no paid time, so the webhook's `paidAt` stands in for it.
 *
 * A team is settled once (#675): its paid state is its earliest paid attempt (`paidAttempt`). Should a second code of
 * the same team be paid too, as when an old QR is paid while a new one is made, that attempt is still recorded paid,
 * with a reason telling staff to return it, and changes nothing for the team.
 *
 * Each change of status is one event in the payment log (#838); a read that changes nothing is not logged.
 */
async function settleAttempt(ctx: MutationCtx, row: Doc<"leaguePayments">, result: Read, via: "webhook" | "poll", final: boolean, paidAt?: number) {
  if (row.status === "paid") return "paid" as const;
  const now = Date.now();
  if (!result) return "unconfirmed" as const;
  const checked = { checkedAt: now, updatedAt: now };
  const state = paymentState(result.status);
  const log = { attempt: row, actor: "ngonlenin" as const, source: via, statusBefore: row.status, amountRead: result.amount, readStatus: result.status };
  if (state === "paid") {
    if (result.amount !== row.amount) {
      const error = `Ngonlenin mencatat lunas ${rupiah(result.amount)}, bukan ${rupiah(row.amount)}.`;
      await ctx.db.patch(row._id, { ...checked, status: "failed", error });
      if (row.status !== "failed" || row.error !== error) await logPayment(ctx, { ...log, kind: "failed", statusAfter: "failed", reason: error, problem: "mismatch", key: `fail:${row._id}` });
      return "mismatch" as const;
    }
    const earlier = await paidAttempt(ctx, row.teamId);
    const reason = earlier ? `Pembayaran kedua: tim ini sudah lunas lewat ${earlier.reference}. Kembalikan ${rupiah(row.amount)} ke kapten.` : undefined;
    await ctx.db.patch(row._id, { ...checked, status: "paid", paidAt: result.paidAt ?? paidAt ?? now, confirmedVia: via, error: undefined, ...(reason ? { reason } : {}) });
    await logPayment(ctx, { ...log, kind: "paid", statusAfter: "paid", reason, ...(earlier ? { problem: "twice" as const } : {}), key: `paid:${row._id}` });
    return "paid" as const;
  }
  if (row.status === "pending" && state === "failed") {
    const error = `Ngonlenin: ${result.status}.`;
    await ctx.db.patch(row._id, { ...checked, status: "failed", error });
    await logPayment(ctx, { ...log, kind: "failed", statusAfter: "failed", reason: error, problem: "failed", key: `fail:${row._id}` });
  } else if (row.status === "pending" && (state === "expired" || final)) {
    await ctx.db.patch(row._id, { ...checked, status: "expired" });
    // Ngonlenin says expired, or our last read after the expiry still found it unpaid.
    await logPayment(ctx, { ...log, kind: "expired", actor: state === "expired" ? "ngonlenin" : "system", statusAfter: "expired", key: `expired:${row._id}` });
  } else {
    await ctx.db.patch(row._id, checked);
  }
  return "unconfirmed" as const;
}

/**
 * Records a `payment.paid` webhook once per `paymentTransactionId`, so a delivery the merchant API retries is answered
 * as a duplicate. Returns null for a replay, else the event and the attempt it names, by Ngonlenin's id or, on the
 * merchant API, by our reference (which also gives the id to an attempt whose create answer was lost). A store sale
 * (`orderId`) that names no attempt is recorded as ignored and needs no read. A replay of a league payment is one
 * event in the payment log (#838).
 */
export const receive = internalMutation({
  args: { paymentTransactionId: v.string(), orderReference: v.optional(v.string()), amount: v.optional(v.number()), paidAt: v.optional(v.number()), orderId: v.optional(v.string()) },
  handler: async (ctx, { orderReference, ...args }) => {
    const seen = await ctx.db.query("leaguePaymentEvents").withIndex("by_transaction", (q) => q.eq("paymentTransactionId", args.paymentTransactionId)).first();
    if (seen) {
      const attempt = seen.paymentId && await ctx.db.get(seen.paymentId);
      if (seen.outcome !== "ignored") {
        await logPayment(ctx, { ...(attempt ? { attempt } : {}), kind: "webhook", actor: "ngonlenin", source: "webhook", transactionId: args.paymentTransactionId, webhookOutcome: "duplicate", amountRead: args.amount });
      }
      return null;
    }
    const attempt = await ctx.db.query("leaguePayments").withIndex("by_transaction", (q) => q.eq("paymentTransactionId", args.paymentTransactionId)).first()
      ?? (orderReference ? await ctx.db.query("leaguePayments").withIndex("by_reference", (q) => q.eq("reference", orderReference)).first() : null);
    if (attempt && !attempt.paymentTransactionId) await ctx.db.patch(attempt._id, { paymentTransactionId: args.paymentTransactionId });
    const outcome = !attempt && args.orderId ? "ignored" as const : "received" as const;
    const eventId = await ctx.db.insert("leaguePaymentEvents", { ...args, receivedAt: Date.now(), outcome, ...(attempt ? { paymentId: attempt._id } : {}) });
    return { eventId, ignored: outcome === "ignored", reference: attempt?.reference ?? orderReference ?? "" };
  },
});

/**
 * Settles a webhook's attempt with Ngonlenin's read, or keeps an id no attempt has as unmatched, for staff. The webhook
 * is one event in the payment log (#838), at the time it came, before any change it made.
 */
export const resolve = internalMutation({
  args: { eventId: v.id("leaguePaymentEvents"), read },
  handler: async (ctx, { eventId, read: result }) => {
    const event = await ctx.db.get(eventId);
    if (!event) return;
    const readFields = result ? { readStatus: result.status, readAmount: result.amount } : {};
    const attempt = event.paymentId && await ctx.db.get(event.paymentId);
    const outcome = attempt ? await settleAttempt(ctx, attempt, result, "webhook", false, event.paidAt) : "unmatched";
    await ctx.db.patch(eventId, { outcome, ...readFields });
    await logPayment(ctx, {
      ...(attempt ? { attempt } : { season: leagueSeason }), kind: "webhook", at: event.receivedAt, actor: "ngonlenin", source: "webhook", transactionId: event.paymentTransactionId,
      webhookOutcome: outcome, amountRead: result?.amount ?? event.amount, readStatus: result?.status,
      ...(outcome === "mismatch" || outcome === "unmatched" ? { problem: outcome } : {}), key: `webhook:${eventId}`,
    });
  },
});

/**
 * Ngonlenin's `payment.paid` webhook (WEBHOOK.md), in either body shape (`webhookEvent`). Without
 * `NGONLENIN_WEBHOOK_SECRET` it answers 503. A missing, wrong or more than five minutes old signature gets 400, as
 * WEBHOOK.md asks; so does a body that isn't JSON. The dashboard's test webhook and other events get 200 and change
 * nothing. A payment is processed once: Ngonlenin's read decides.
 */
export const webhook = httpAction(async (ctx, request) => {
  const secret = process.env.NGONLENIN_WEBHOOK_SECRET?.trim();
  if (!secret) return reply(503, { error: "unavailable" });
  const raw = await request.text();
  if (raw.length > maxBody) return reply(413, { error: "too_large" });
  const check = await checkSignature(secret, { signature: request.headers.get(webhookHeaders.signature), timestamp: request.headers.get(webhookHeaders.timestamp) }, raw, Date.now());
  if (check !== "ok") return reply(400, { error: check === "stale" ? "stale_timestamp" : "invalid_signature" });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return reply(400, { error: "bad_request" }); }
  const event = webhookEvent(request.headers.get(webhookHeaders.event), body && typeof body === "object" ? body as Record<string, unknown> : {});
  if (event.kind === "test") return reply(200, { ok: true, test: true });
  if (event.kind !== "paid") return reply(200, { ok: true, ignored: true });
  const received = await ctx.runMutation(internal.ngonlenin.receive, event.paid);
  if (!received) return reply(200, { ok: true, duplicate: true });
  if (received.ignored) return reply(200, { ok: true, ignored: true });
  const config = ngonlenin();
  const payment = { paymentTransactionId: event.paid.paymentTransactionId, reference: received.reference };
  await ctx.runMutation(internal.ngonlenin.resolve, { eventId: received.eventId, read: config ? readOf(await readPayment(config, payment)) : null });
  return reply(200, { ok: true });
});

/**
 * Pending attempts to read at `now`, oldest read first: each until `lateReadsMs` after it expires, the read past that
 * being its last (`final`).
 */
export const due = internalQuery({
  args: { now: v.number() },
  handler: async (ctx, { now }) => {
    const rows = await ctx.db.query("leaguePayments").withIndex("by_status", (q) => q.eq("status", "pending")).collect();
    return rows
      .filter((row) => row.paymentTransactionId && row.expiresAt !== undefined)
      .sort((a, b) => (a.checkedAt ?? 0) - (b.checkedAt ?? 0))
      .slice(0, 200)
      .map((row) => ({ _id: row._id, paymentTransactionId: row.paymentTransactionId!, reference: row.reference, final: now >= row.expiresAt! + lateReadsMs }));
  },
});

/** Applies a read to an attempt, for the poll and for the check before a new code (`leaguePayments.create`). */
export const settle = internalMutation({
  args: { paymentId: v.id("leaguePayments"), read, final: v.boolean() },
  handler: async (ctx, { paymentId, read: result, final }) => {
    const row = await ctx.db.get(paymentId);
    return row ? await settleAttempt(ctx, row, result, "poll", final) : null;
  },
});

/**
 * Every minute (crons.ts): reads each pending payment at Ngonlenin until ten minutes after it expires, so a lost
 * webhook only delays "Terdaftar". Ten reads at a time.
 */
const paymentPoll = {
  args: {},
  handler: async (ctx: ActionCtx) => {
    const config = ngonlenin();
    if (!config) return;
    const rows = await ctx.runQuery(internal.ngonlenin.due, { now: Date.now() });
    for (let start = 0; start < rows.length; start += 10) {
      await Promise.all(rows.slice(start, start + 10).map(async (row) => {
        const result = readOf(await readPayment(config, row));
        await ctx.runMutation(internal.ngonlenin.settle, { paymentId: row._id, read: result, final: row.final });
      }));
    }
  },
};
export const poll = internalAction(paymentPoll);
export const scheduledPoll = internalAction({ args: {}, handler: scheduled(paymentPoll.handler) });
