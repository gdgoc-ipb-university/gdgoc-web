import { ConvexError, v } from "convex/values";
import { internalAction, internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { participantAccess, requirePermission } from "./access";
import { logAccess } from "./accessLog";
import { authComponent } from "./auth";
import { leaguePaymentTest, myTeam, profileName, requireNoMaintenance } from "./league";
import { amountDue, chargeFor, chargeOf, defaultExpiryMs, isLive, isVaBank, maxAttemptsPerHour, newPaymentReference, qrisLifetimeMs, vaBanksFor } from "../src/lib/league-payment";
import { jakartaStamp, leagueSeason } from "../src/lib/league-team";
import { wibLabel } from "../src/lib/league-time";
import { createPayment, failureText, ngonleninConfig, paymentState, readPayment, retryable } from "../src/lib/ngonlenin";
import { payByOf, paymentOpen } from "../src/lib/tech-league";

// Paying a Tech League team's registration through Ngonlenin (#461, PRD 8.4, D20). The old API's create has no
// idempotency key, so the captain's "Bayar pendaftaran" first claims the team's one active attempt in a mutation (one
// Convex transaction, so a double tap or a second device sees the first claim), and only then does an action call
// Ngonlenin. The merchant API's create is idempotent by our reference (#755), so there the action may send it again. The webhook and the polling that mark attempts paid are `ngonlenin.ts`; staff's view is at the end.

function fail(code: string, message: string): never { throw new ConvexError({ code, message }); }

/**
 * The deployment's Ngonlenin settings from Convex env, or null without `NGONLENIN_API_KEY` (or, on the merchant API,
 * `NGONLENIN_MERCHANT_ID`): payment is then not open.
 */
export const ngonlenin = () => ngonleninConfig({
  NGONLENIN_API_KEY: process.env.NGONLENIN_API_KEY, NGONLENIN_API_URL: process.env.NGONLENIN_API_URL, NGONLENIN_MERCHANT_ID: process.env.NGONLENIN_MERCHANT_ID,
});

/** A team's attempts, newest first. */
export function attemptsOf(ctx: QueryCtx | MutationCtx, teamId: Id<"leagueTeams">) {
  return ctx.db.query("leaguePayments").withIndex("by_team", (q) => q.eq("teamId", teamId)).order("desc").collect();
}

/**
 * The captain pays (PRD 8.4): claims the team's one active attempt and asks Ngonlenin for a payment in the background,
 * for the registration fee and the payment service fee on top (`chargeFor`, #611), so the chapter nets the fee.
 * A claim still waiting, or a payment that has not expired, is returned as it is, QR and all, whatever method this call
 * asks for, so a double tap or a second device never makes a second payment. A claim with no answer after
 * `claimTimeoutMs` is marked failed, and a new one is made. A team starts at most `maxAttemptsPerHour` payments in any
 * hour (#675); the answer says when it may start the next. Payment needs an API key on the deployment, the day payment
 * opens, a lock from "Daftar" that has not lapsed, and a price. Staging's `LEAGUE_PAYMENT_TEST` opens it early, at
 * `testAmount` whatever the wave's price, with the service fee on top.
 */
export const pay = mutation({
  args: { method: v.union(v.literal("qris"), v.literal("va")), bank: v.optional(v.string()) },
  handler: async (ctx, { method, bank }): Promise<Id<"leaguePayments">> => {
    const { user, team } = await myTeam(ctx);
    if (team.captainId !== user._id) fail("FORBIDDEN", "Kapten timmu yang membayar pendaftaran.");
    requireNoMaintenance("payment");
    const now = Date.now();
    const test = leaguePaymentTest();
    const config = ngonlenin();
    if (!config || !paymentOpen(now, test)) fail("CLOSED", "Pembayaran pendaftaran belum dibuka.");
    const attempts = await attemptsOf(ctx, team._id);
    if (team.registration?.paid || attempts.some((attempt) => attempt.status === "paid")) fail("PAID", "Timmu sudah lunas.");
    const lock = team.registrationLock;
    if (!lock || now > payByOf(lock)) fail("NOT_REGISTERED", "Daftarkan timmu dulu di langkah Pendaftaran.");
    const live = attempts.find((attempt) => isLive(attempt, now));
    if (live) return live._id;
    const lastHour = attempts.filter((attempt) => attempt.method !== "transfer" && attempt.createdAt > now - 3600_000);
    if (lastHour.length >= maxAttemptsPerHour) {
      fail("RATE_LIMITED", `Timmu sudah membuat ${maxAttemptsPerHour} pembayaran dalam satu jam terakhir. Buat lagi mulai ${wibLabel(lastHour[lastHour.length - 1].createdAt + 3600_000)}.`);
    }
    const price = amountDue(lock, test);
    if (price === null) fail("NO_PRICE", "Harga gelombang timmu belum ditetapkan panitia.");
    if (method === "va" ? !bank || !isVaBank(bank, config.api) : bank !== undefined) fail("VALIDATION", "Pilih bank untuk virtual account.");
    for (const attempt of attempts) {
      if (attempt.status === "claimed") await ctx.db.patch(attempt._id, { status: "failed", error: "Tidak ada jawaban dari Ngonlenin; hasilnya tidak diketahui.", updatedAt: now });
    }
    const { fee, total } = chargeFor(price, method);
    const paymentId = await ctx.db.insert("leaguePayments", {
      teamId: team._id, season: leagueSeason, reference: newPaymentReference(), status: "claimed", method, ...(bank ? { bank } : {}), amount: total, price, fee, wave: lock.wave,
      startedBy: user._id, createdAt: now, updatedAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.leaguePayments.create, { paymentId });
    return paymentId;
  },
});

/** The team home: where the league sends the payer back to, on this deployment's league host. */
function returnUrl() {
  try { return process.env.LEAGUE_URL ? `${new URL(process.env.LEAGUE_URL).origin}/daftar` : undefined; } catch { return undefined; }
}

/** What the create call sends for a claim still waiting, or null once it is not: the total, the method, the captain and our reference. */
export const createRequest = internalQuery({
  args: { paymentId: v.id("leaguePayments") },
  handler: async (ctx, { paymentId }) => {
    const row = await ctx.db.get(paymentId);
    if (row?.status !== "claimed" || (row.method !== "qris" && row.method !== "va")) return null;
    const [participant, account] = await Promise.all([
      ctx.db.query("leagueParticipants").withIndex("by_owner", (q) => q.eq("ownerId", row.startedBy).eq("season", row.season)).unique(),
      authComponent.getAnyUserById(ctx, row.startedBy),
    ]);
    if (!account?.email) return null;
    const url = returnUrl();
    return {
      amount: row.amount, method: row.method, ...(row.bank ? { bank: row.bank } : {}), customerName: participant?.fullName || account.name || "Kapten tim",
      customerEmail: account.email, externalId: row.reference, ...(url ? { returnUrl: url } : {}),
    };
  },
});

/** How many times the merchant API's create is sent again, and how long after, while its claim holds (#755). */
export const createRetries = 3;
export const createRetryMs = 5_000;

/**
 * The team's earlier tries that might still turn out paid (#675): unpaid ones from the last day that Ngonlenin can
 * read, by id or, on the merchant API, by reference. Newest first, at most five.
 */
export const earlier = internalQuery({
  args: { paymentId: v.id("leaguePayments") },
  handler: async (ctx, { paymentId }) => {
    const row = await ctx.db.get(paymentId);
    if (!row) return [];
    const readable = ngonlenin()?.api === "merchant" ? () => true : (attempt: Doc<"leaguePayments">) => Boolean(attempt.paymentTransactionId);
    return (await attemptsOf(ctx, row.teamId))
      .filter((attempt) => attempt._id !== paymentId && attempt.method !== "transfer" && attempt.status !== "paid" && attempt.status !== "claimed")
      .filter((attempt) => attempt.createdAt > row.createdAt - 86_400_000 && readable(attempt))
      .slice(0, 5)
      .map((attempt) => ({ _id: attempt._id, paymentTransactionId: attempt.paymentTransactionId ?? null, reference: attempt.reference }));
  },
});

/**
 * Calls Ngonlenin for a claim, then stores the payment or releases the claim with what Ngonlenin said. First, before
 * any new code exists, it reads the team's earlier tries (`earlier`): one that reads paid settles the team, and no new
 * code is made, so an old QR paid at the last moment is not followed by a second payment (#675). On the merchant
 * API, whose create is idempotent by our reference, no answer, a 429 or a 5xx sends the same create again, and so does
 * a payment still `processing` (no QR yet), `createRetries` times `createRetryMs` apart; a claim that has stopped
 * waiting meanwhile ends the retries (`createRequest` is then null).
 */
export const create = internalAction({
  args: { paymentId: v.id("leaguePayments"), tries: v.optional(v.number()) },
  handler: async (ctx, { paymentId, tries = 0 }) => {
    const request = await ctx.runQuery(internal.leaguePayments.createRequest, { paymentId });
    const config = ngonlenin();
    if (!request || !config) {
      await ctx.runMutation(internal.leaguePayments.release, { paymentId, error: config ? "Data kapten tidak lengkap." : "Kunci API Ngonlenin belum dipasang." });
      return;
    }
    if (!tries) {
      for (const row of await ctx.runQuery(internal.leaguePayments.earlier, { paymentId })) {
        const read = await readPayment(config, row);
        if (!read.ok || paymentState(read.data.status) !== "paid") continue;
        const { status, amount, paidAt } = read.data;
        if (await ctx.runMutation(internal.ngonlenin.settle, { paymentId: row._id, read: { status, amount, paidAt }, final: false }) !== "paid") continue;
        await ctx.runMutation(internal.leaguePayments.release, { paymentId, error: `Tidak dibuat: pembayaran ${row.reference} ternyata sudah lunas.` });
        return;
      }
    }
    const result = await createPayment(config, request);
    const again = config.api === "merchant" && tries < createRetries && (result.ok ? paymentState(result.data.status) === "processing" : retryable(result));
    if (again) {
      await ctx.scheduler.runAfter(createRetryMs, internal.leaguePayments.create, { paymentId, tries: tries + 1 });
      return;
    }
    if (!result.ok) {
      await ctx.runMutation(internal.leaguePayments.release, { paymentId, error: failureText(result) });
      return;
    }
    const { paymentTransactionId, status, requestId, qrCode, vaNumber, paymentUrl, expiresAt } = result.data;
    await ctx.runMutation(internal.leaguePayments.store, { paymentId, paymentTransactionId, status, requestId, qrCode, vaNumber, paymentUrl, expiresAt });
  },
});

const optionalText = v.union(v.string(), v.null());

/**
 * Stores Ngonlenin's payment on its claim, which becomes pending until `expiresAt`: when Ngonlenin leaves it out, as it
 * does for every QRIS code, 150 seconds for QRIS (`qrisLifetimeMs`, #675) and 60 minutes for a virtual account. An answer with no QR string or VA number to show, or that Ngonlenin already calls failed, is failed with
 * Ngonlenin's status and request id as the reason. A claim already marked failed for taking too long keeps that status
 * but gets the transaction id, so a payment on it is still found.
 */
export const store = internalMutation({
  args: {
    paymentId: v.id("leaguePayments"), paymentTransactionId: v.string(), status: v.optional(v.string()), requestId: v.optional(optionalText),
    qrCode: optionalText, vaNumber: optionalText, paymentUrl: optionalText, expiresAt: v.union(v.number(), v.null()),
  },
  handler: async (ctx, { paymentId, paymentTransactionId, status = "pending", requestId, qrCode, vaNumber, paymentUrl, expiresAt }) => {
    const row = await ctx.db.get(paymentId);
    if (!row) return;
    const now = Date.now();
    const shown = row.method === "qris" ? qrCode : vaNumber;
    const details = {
      paymentTransactionId, ...(qrCode ? { qrCode } : {}), ...(vaNumber ? { vaNumber } : {}), ...(paymentUrl ? { paymentUrl } : {}),
      expiresAt: expiresAt ?? now + (row.method === "qris" ? qrisLifetimeMs : defaultExpiryMs), updatedAt: now,
    };
    const why = `status ${status}${requestId ? `, request ${requestId}` : ""}`;
    if (row.status !== "claimed") await ctx.db.patch(paymentId, details);
    else if (paymentState(status) === "failed") await ctx.db.patch(paymentId, { ...details, status: "failed", error: `Ngonlenin gagal membuat pembayaran (${why}).` });
    else if (!shown) await ctx.db.patch(paymentId, { ...details, status: "failed", error: `Ngonlenin tidak mengirim kode pembayaran (${why}).` });
    else await ctx.db.patch(paymentId, { ...details, status: "pending" });
  },
});

/** A failed call releases its claim, so the captain can try again at once. */
export const release = internalMutation({
  args: { paymentId: v.id("leaguePayments"), error: v.string() },
  handler: async (ctx, { paymentId, error }) => {
    const row = await ctx.db.get(paymentId);
    if (row?.status === "claimed") await ctx.db.patch(paymentId, { status: "failed", error: error.slice(0, 500), updatedAt: Date.now() });
  },
});

/** The virtual account banks the deployment's Ngonlenin API takes, for the captain's choice (#755). */
export const banks = query({
  args: {},
  handler: async () => vaBanksFor(ngonlenin()?.api ?? "v1"),
});

/** An attempt as the captain's payment step shows it, `amount` being the total to pay. Ngonlenin's error text stays with staff. */
export function attemptView(row: Doc<"leaguePayments">) {
  const { price, fee } = chargeOf(row);
  return {
    _id: row._id, status: row.status, method: row.method, bank: row.bank ?? null, amount: row.amount, price, fee, reference: row.reference,
    qrCode: row.qrCode ?? null, vaNumber: row.vaNumber ?? null, expiresAt: row.expiresAt ?? null, createdAt: row.createdAt, paidAt: row.paidAt ?? null,
  };
}

/**
 * The caller's team's latest payment attempt, for its captain only: teammates see that the captain pays, and every
 * member sees the paid state from `league.mine`. Null for anyone else, or before the first attempt.
 */
export const current = query({
  args: {},
  handler: async (ctx) => {
    const access = await participantAccess(ctx);
    if (!access?.participant || !access.active) return null;
    const row = await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", access.user._id).eq("season", leagueSeason)).first();
    const team = row && await ctx.db.get(row.teamId);
    if (!team || team.captainId !== access.user._id) return null;
    const latest = (await attemptsOf(ctx, team._id)).find((attempt) => attempt.method !== "transfer");
    return latest ? attemptView(latest) : null;
  },
});

// ——— Staff (#461) ———

/** The largest amount staff can record for one team, well above any wave's price. */
const maxAmount = 10_000_000;

/**
 * For owners and admins: every payment attempt of the season, newest first, with its team, its registration fee, service
 * fee and total (`amount`), how a paid one was confirmed and why one failed; and the paid payments Ngonlenin reported
 * that match no attempt, or not its total.
 */
export const staffPayments = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "league.view");
    const rows = await ctx.db.query("leaguePayments").withIndex("by_season", (q) => q.eq("season", leagueSeason)).order("desc").collect();
    const teams = new Map<Id<"leagueTeams">, Promise<Doc<"leagueTeams"> | null>>();
    const teamOf = async (id: Id<"leagueTeams">) => {
      if (!teams.has(id)) teams.set(id, ctx.db.get(id));
      const team = await teams.get(id)!;
      return team ? { _id: team._id, name: team.name, code: team.code } : null;
    };
    const events = (await Promise.all((["unmatched", "mismatch"] as const).map((outcome) =>
      ctx.db.query("leaguePaymentEvents").withIndex("by_outcome", (q) => q.eq("outcome", outcome)).collect()))).flat().sort((a, b) => b.receivedAt - a.receivedAt);
    return {
      attempts: await Promise.all(rows.map(async (row) => ({
        _id: row._id, team: await teamOf(row.teamId), wave: row.wave, amount: row.amount, price: chargeOf(row).price, fee: chargeOf(row).fee, method: row.method, bank: row.bank ?? null, status: row.status,
        reference: row.reference, paymentTransactionId: row.paymentTransactionId ?? null, createdAt: row.createdAt, expiresAt: row.expiresAt ?? null,
        paidAt: row.paidAt ?? null, confirmedVia: row.confirmedVia ?? null, confirmedBy: row.confirmedBy ? await profileName(ctx, row.confirmedBy) : null,
        reason: row.reason ?? null, error: row.error ?? null,
      }))),
      unmatched: await Promise.all(events.map(async (event) => {
        const attempt = event.paymentId ? await ctx.db.get(event.paymentId) : null;
        return {
          _id: event._id, paymentTransactionId: event.paymentTransactionId, receivedAt: event.receivedAt, outcome: event.outcome,
          amount: event.readAmount ?? event.amount ?? null, status: event.readStatus ?? null, team: attempt ? await teamOf(attempt.teamId) : null,
          expected: attempt?.amount ?? null,
        };
      })),
    };
  },
});

/**
 * "Tandai lunas": staff record a team's registration paid by a backup bank transfer, with the amount received and why,
 * as an attempt staff confirmed. A transfer has no gateway, so no service fee: the amount is all registration fee. It needs "Daftar"'s lock for the wave. The owners' log keeps who did it. A team already
 * paid is refused, and so is one whose captain still holds a live QR or VA, which they could pay within the hour.
 */
export const markPaid = mutation({
  args: { teamId: v.id("leagueTeams"), amount: v.number(), reason: v.string() },
  handler: async (ctx, { teamId, amount, reason }) => {
    const { user } = await requirePermission(ctx, "league.manage");
    const team = await ctx.db.get(teamId);
    if (!team || team.season !== leagueSeason) fail("NOT_FOUND", "Tim tidak ditemukan.");
    const why = reason.trim();
    if (!why) fail("VALIDATION", "Tulis alasannya, misalnya bukti transfer yang diterima.");
    if (why.length > 500) fail("VALIDATION", "Alasan maksimal 500 karakter.");
    if (!Number.isInteger(amount) || amount < 1 || amount > maxAmount) fail("VALIDATION", "Isi jumlah yang diterima dalam rupiah.");
    const lock = team.registrationLock;
    if (!lock) fail("NOT_REGISTERED", "Tim ini belum menekan Daftar, jadi belum punya gelombang.");
    const attempts = await attemptsOf(ctx, teamId);
    if (team.registration?.paid || attempts.some((attempt) => attempt.status === "paid")) fail("PAID", "Tim ini sudah lunas.");
    const now = Date.now();
    const live = attempts.find((attempt) => isLive(attempt, now));
    if (live) fail("PAYING", `Kapten tim ini masih memegang kode bayar Ngonlenin${live.expiresAt ? ` yang berlaku sampai ${jakartaStamp(live.expiresAt)}` : " yang sedang dibuat"}. Tunggu sampai kodenya dibayar atau kedaluwarsa, supaya tim tidak membayar dua kali.`);
    const paymentId = await ctx.db.insert("leaguePayments", {
      teamId, season: team.season, reference: newPaymentReference(), status: "paid", method: "transfer", amount, price: amount, fee: 0, wave: lock.wave,
      startedBy: user._id, createdAt: now, updatedAt: now, paidAt: now, confirmedVia: "staff", confirmedBy: user._id, reason: why,
    });
    await logAccess(ctx, { actorId: user._id, targetId: team.captainId ?? "", change: "leaguePaid", from: team.name, to: why });
    return paymentId;
  },
});

/** Logs a download of the payments CSV for owners and returns its row count; the dashboard builds the file from `staffPayments`. */
export const exportPayments = mutation({
  args: {},
  handler: async (ctx) => {
    const { user } = await requirePermission(ctx, "league.manage");
    const rows = await ctx.db.query("leaguePayments").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect();
    await logAccess(ctx, { actorId: user._id, targetId: "", change: "leaguePaymentsExport", from: "", to: String(rows.length) });
    return rows.length;
  },
});
