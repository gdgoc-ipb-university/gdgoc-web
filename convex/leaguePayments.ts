import { ConvexError, v } from "convex/values";
import { internalAction, internalMutation, internalQuery, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { mutation, pagedQuery } from "./functions";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { participantAccess, requirePermission } from "./access";
import { logAccess } from "./accessLog";
import { logPayment } from "./leaguePaymentLog";
import { authComponent } from "./auth";
import { leaguePaymentTest, myTeam, profileName, requireNoMaintenance } from "./league";
import { amountDue, chargeFor, chargeOf, defaultExpiryMs, isLive, isVaBank, maxAttemptsPerHour, newPaymentReference, payByExtension, qrisLifetimeMs, vaBanksFor } from "../src/lib/league-payment";
import { jakartaStamp, leagueSeason } from "../src/lib/league-team";
import { inPaymentFilter, paymentFilters, type PaymentFilter } from "../src/lib/league-staff";
import { matchesSearch } from "../src/lib/list-params";
import { pageSlice } from "../src/lib/member-table";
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
    for (const attempt of attempts.filter((row) => row.status === "claimed")) {
      const error = "Tidak ada jawaban dari Ngonlenin; hasilnya tidak diketahui.";
      await ctx.db.patch(attempt._id, { status: "failed", error, updatedAt: now });
      await logPayment(ctx, { attempt, kind: "timedOut", actor: "system", source: "captain", statusBefore: "claimed", statusAfter: "failed", reason: error, problem: "failed", key: `fail:${attempt._id}` });
    }
    const { fee, total } = chargeFor(price, method);
    const paymentId = await ctx.db.insert("leaguePayments", {
      teamId: team._id, season: leagueSeason, reference: newPaymentReference(), status: "claimed", method, ...(bank ? { bank } : {}), amount: total, price, fee, wave: lock.wave,
      startedBy: user._id, createdAt: now, updatedAt: now,
    });
    await logPayment(ctx, { attempt: (await ctx.db.get(paymentId))!, kind: "claimed", actor: "captain", actorId: user._id, source: "captain", statusAfter: "claimed", key: `claim:${paymentId}` });
    await ctx.scheduler.runAfter(0, internal.leaguePayments.create, { paymentId });
    return paymentId;
  },
});

/**
 * The server's clock, for the captain's payment step (#807): a code's countdown and expiry are the server's, and a
 * phone's clock is often minutes off. A mutation, so the answer is read when asked, never a cached query result.
 */
export const clock = mutation({ args: {}, handler: async () => Date.now() });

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
      await ctx.runMutation(internal.leaguePayments.release, { paymentId, error: failureText(result), by: "ngonlenin" });
      return;
    }
    const { paymentTransactionId, status, requestId, qrCode, vaNumber, paymentUrl, expiresAt } = result.data;
    await ctx.runMutation(internal.leaguePayments.store, { paymentId, paymentTransactionId, status, requestId, qrCode, vaNumber, paymentUrl, expiresAt });
  },
});

const optionalText = v.union(v.string(), v.null());

/**
 * Stores Ngonlenin's payment on its claim, which becomes pending until `expiresAt`: when Ngonlenin leaves it out, as it
 * does for every QRIS code, 5 minutes for QRIS (`qrisLifetimeMs`, #675, #834) and 60 minutes for a virtual account. An answer with no QR string or VA number to show, or that Ngonlenin already calls failed, is failed with
 * Ngonlenin's status and request id as the reason. A claim already marked failed for taking too long keeps that status
 * but gets the transaction id, so a payment on it is still found. Each answer is one event in the payment log (#838).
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
    const error = row.status !== "claimed" ? undefined
      : paymentState(status) === "failed" ? `Ngonlenin gagal membuat pembayaran (${why}).` : !shown ? `Ngonlenin tidak mengirim kode pembayaran (${why}).` : undefined;
    const next = row.status !== "claimed" ? row.status : error ? "failed" : "pending";
    await ctx.db.patch(paymentId, { ...details, ...(row.status === "claimed" ? { status: next } : {}), ...(error ? { error } : {}) });
    await logPayment(ctx, {
      attempt: { ...row, ...details }, kind: error ? "failed" : "created", actor: "ngonlenin", source: "api", statusBefore: row.status, statusAfter: next,
      requestId: requestId ?? undefined, reason: error ?? (row.status === "claimed" ? undefined : "Jawaban datang setelah percobaan ditandai gagal."),
      ...(error ? { problem: "failed" as const, key: `fail:${paymentId}` } : { key: `create:${paymentId}` }),
    });
  },
});

/** A failed call releases its claim, so the captain can try again at once. `by` says Ngonlenin refused, not our side. */
export const release = internalMutation({
  args: { paymentId: v.id("leaguePayments"), error: v.string(), by: v.optional(v.literal("ngonlenin")) },
  handler: async (ctx, { paymentId, error, by }) => {
    const row = await ctx.db.get(paymentId);
    if (row?.status !== "claimed") return;
    const reason = error.slice(0, 500);
    await ctx.db.patch(paymentId, { status: "failed", error: reason, updatedAt: Date.now() });
    await logPayment(ctx, { attempt: row, kind: "failed", actor: by ?? "system", source: "api", statusBefore: "claimed", statusAfter: "failed", reason, problem: "failed", key: `fail:${paymentId}` });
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

/** An attempt as staff see it on the Pembayaran tab and in its CSV: its team (null once deleted), its registration fee, service fee and total (`amount`), how a paid one was confirmed and why one failed. */
function staffAttempt(row: Doc<"leaguePayments">, team: { _id: Id<"leagueTeams">; name: string; code: string } | null, confirmedBy: string | null) {
  const { price, fee } = chargeOf(row);
  return {
    _id: row._id, team, wave: row.wave, amount: row.amount, price, fee, method: row.method, bank: row.bank ?? null, status: row.status,
    reference: row.reference, paymentTransactionId: row.paymentTransactionId ?? null, createdAt: row.createdAt, expiresAt: row.expiresAt ?? null,
    paidAt: row.paidAt ?? null, confirmedVia: row.confirmedVia ?? null, confirmedBy, reason: row.reason ?? null, error: row.error ?? null,
  };
}

/** The season's attempts, newest first, and its teams by id, in two index ranges. */
async function seasonPayments(ctx: QueryCtx) {
  const [rows, teams] = await Promise.all([
    ctx.db.query("leaguePayments").withIndex("by_season", (q) => q.eq("season", leagueSeason)).order("desc").collect(),
    ctx.db.query("leagueTeams").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect(),
  ]);
  const byId = new Map(teams.map((team) => [team._id, { _id: team._id, name: team.name, code: team.code }]));
  const teamOf = (id: Id<"leagueTeams">) => byId.get(id) ?? null;
  function allAttempts() {
    // Only attempts staff marked paid name who did; one read per person.
    const names = new Map<string, Promise<string>>();
    const nameOf = (ownerId: string) => { if (!names.has(ownerId)) names.set(ownerId, profileName(ctx, ownerId)); return names.get(ownerId)!; };
    return Promise.all(rows.map(async (row) => staffAttempt(row, teamOf(row.teamId), row.confirmedBy ? await nameOf(row.confirmedBy) : null)));
  }
  return { rows, teamOf, allAttempts };
}

/**
 * For holders of `league.view` (#461): one page of the season's payment attempts, newest first (#787), in `status`
 * ("waiting" holds those made and those waiting to be paid) and whose team name or code, reference or Ngonlenin id
 * holds `search`; `counts` gives each status after the search. Beside the page, for the whole season: `summary` (the
 * attempts, the paid ones and their registration fees), the teams that paid more than once (`twice`), and the paid
 * payments Ngonlenin reported that match no attempt, or not its total (`unmatched`).
 *
 * The attempts and the season's teams are two index ranges and the payments to check two more; who confirmed an attempt
 * is read only for the page's rows.
 */
export const staffPayments = pagedQuery({
  args: { search: v.string(), status: v.union(...paymentFilters.map((value) => v.literal(value))), page: v.number(), pageSize: v.number() },
  load: async (ctx) => {
    await requirePermission(ctx, "league.view");
    const [season, ...events] = await Promise.all([
      seasonPayments(ctx),
      ...(["unmatched", "mismatch"] as const).map((outcome) => ctx.db.query("leaguePaymentEvents").withIndex("by_outcome", (q) => q.eq("outcome", outcome)).collect()),
    ]);
    const unmatched = await Promise.all(events.flat().sort((a, b) => b.receivedAt - a.receivedAt).map(async (event) => {
      const attempt = event.paymentId ? await ctx.db.get(event.paymentId) : null;
      return {
        _id: event._id, paymentTransactionId: event.paymentTransactionId, receivedAt: event.receivedAt, outcome: event.outcome,
        amount: event.readAmount ?? event.amount ?? null, status: event.readStatus ?? null, team: attempt ? season.teamOf(attempt.teamId) : null,
        expected: attempt?.amount ?? null,
      };
    }));
    return { season, unmatched };
  },
  legacy: async (_, { season, unmatched }) => ({ attempts: await season.allAttempts(), unmatched }),
  page: async (ctx, { season: { rows, teamOf }, unmatched }, { search, status, page, pageSize }) => {
    const term = search.slice(0, 80);
    const paid = rows.filter((row) => row.status === "paid");
    const paidTimes = new Map<Id<"leagueTeams">, number>();
    for (const row of paid) paidTimes.set(row.teamId, (paidTimes.get(row.teamId) ?? 0) + 1);
    const found = rows.filter((row) => matchesSearch(term, teamOf(row.teamId)?.name, teamOf(row.teamId)?.code, row.reference, row.paymentTransactionId));
    const matching = found.filter((row) => inPaymentFilter(row.status, status));
    const slice = pageSlice(matching.length, page, pageSize);
    return {
      rows: await Promise.all(matching.slice(slice.start, slice.end).map(async (row) => ({
        ...staffAttempt(row, teamOf(row.teamId), row.confirmedBy ? await profileName(ctx, row.confirmedBy) : null),
        // A team paid twice, an expired QR paid after "Tandai lunas" say, waits for a refund by hand.
        paidTwice: row.status === "paid" && (paidTimes.get(row.teamId) ?? 0) > 1,
      }))),
      counts: Object.fromEntries(paymentFilters.map((key) => [key, found.filter((row) => inPaymentFilter(row.status, key)).length])) as Record<PaymentFilter, number>,
      total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
      summary: { attempts: rows.length, paid: paid.length, price: paid.reduce((sum, row) => sum + chargeOf(row).price, 0) },
      twice: [...paidTimes].filter(([, times]) => times > 1).flatMap(([teamId]) => teamOf(teamId) ?? []),
      unmatched,
    };
  },
});

/** Every attempt of the season, newest first, for "Unduh CSV pembayaran" (#787): read when pressed, after `exportPayments` logs it. */
export const exportAttempts = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "league.view");
    return (await seasonPayments(ctx)).allAttempts();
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
    await logPayment(ctx, { attempt: (await ctx.db.get(paymentId))!, kind: "markedPaid", actor: "staff", actorId: user._id, source: "staff", statusAfter: "paid", reason: why, key: `paid:${paymentId}` });
    return paymentId;
  },
});

const day = 86_400_000;

/**
 * Why "Perpanjang batas bayar" (#835) cannot extend a team's deadline, or null when it can: the team must have pressed
 * "Daftar" and be neither paid nor withdrawn. A lapsed deadline can be extended; that makes the team payable again.
 */
function payByRefusal(team: Doc<"leagueTeams">, paid: boolean): [string, string] | null {
  if (!team.registrationLock) return ["NOT_REGISTERED", "Tim ini belum menekan Daftar, jadi belum punya batas bayar."];
  if (paid) return ["PAID", "Tim ini sudah lunas."];
  if (team.withdrawnAt) return ["WITHDRAWN", "Tim ini sudah mengundurkan diri."];
  return null;
}

/** The days and reason of an extension, checked; the reason trimmed. */
function extensionOf(days: number, reason: string) {
  if (!Number.isInteger(days) || days < 1 || days > payByExtension.maxDays) fail("VALIDATION", `Perpanjang 1 sampai ${payByExtension.maxDays} hari.`);
  const why = reason.trim();
  if (!why) fail("VALIDATION", "Tulis alasannya, misalnya permintaan tim atau kendala pembayaran.");
  if (why.length > 500) fail("VALIDATION", "Alasan maksimal 500 karakter.");
  return why;
}

/** Whether a team has paid: imported as paid, or an attempt paid. */
async function hasPaid(ctx: QueryCtx | MutationCtx, team: Doc<"leagueTeams">) {
  return Boolean(team.registration?.paid) || (await attemptsOf(ctx, team._id)).some((attempt) => attempt.status === "paid");
}

/**
 * Moves a team's deadline `days` later than it stands, open or lapsed, keeping the wave and price "Daftar" locked, and
 * logs the team, the old and new deadline and why. Returns the new deadline.
 */
async function extendPayByOf(ctx: MutationCtx, actorId: string, team: Doc<"leagueTeams">, days: number, why: string) {
  const lock = team.registrationLock!;
  const from = payByOf(lock);
  const payBy = from + days * day;
  await ctx.db.patch(team._id, { registrationLock: { ...lock, payBy }, updatedAt: Date.now() });
  const accessId = await logAccess(ctx, { actorId, targetId: team.captainId ?? "", change: "leaguePayBy", from: team.name, to: why, detail: `${from},${payBy}` });
  await logPayment(ctx, { teamId: team._id, season: team.season, kind: "payByExtended", actor: "staff", actorId, source: "staff", wave: lock.wave, payByBefore: from, payBy, reason: why, key: `access:${accessId}` });
  return payBy;
}

/**
 * "Perpanjang batas bayar" (#835): staff give one registered, unpaid team that has not withdrawn `days` more whole days
 * to pay, from its deadline as it stands, with why. A lapsed deadline becomes payable again, so "Daftar" keeps the
 * wave and price it locked. Returns the new deadline.
 */
export const extendPayBy = mutation({
  args: { teamId: v.id("leagueTeams"), days: v.number(), reason: v.string() },
  handler: async (ctx, { teamId, days, reason }) => {
    const { user } = await requirePermission(ctx, "league.manage");
    const team = await ctx.db.get(teamId);
    if (!team || team.season !== leagueSeason) fail("NOT_FOUND", "Tim tidak ditemukan.");
    const why = extensionOf(days, reason);
    const refused = payByRefusal(team, await hasPaid(ctx, team));
    if (refused) fail(...refused);
    return extendPayByOf(ctx, user._id, team, days, why);
  },
});

/** The teams "Perpanjang semua" would extend (#835), with each deadline as it stands, soonest first. */
export const payByExtendable = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "league.manage");
    const [teams, payments] = await Promise.all([
      ctx.db.query("leagueTeams").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect(),
      ctx.db.query("leaguePayments").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect(),
    ]);
    const paid = new Set(payments.filter((row) => row.status === "paid").map((row) => row.teamId));
    return teams.filter((team) => !payByRefusal(team, Boolean(team.registration?.paid) || paid.has(team._id)))
      .map((team) => ({ _id: team._id, name: team.name, payBy: payByOf(team.registrationLock!) }))
      .sort((a, b) => a.payBy - b.payBy);
  },
});

/**
 * "Perpanjang semua" (#835): `extendPayBy` for the teams staff confirmed, at most `payByExtension.batch` a call. A team
 * that no longer qualifies (paid or withdrawn since) is skipped. Returns how many were extended and skipped.
 */
export const extendPayByAll = mutation({
  args: { teamIds: v.array(v.id("leagueTeams")), days: v.number(), reason: v.string() },
  handler: async (ctx, { teamIds, days, reason }) => {
    const { user } = await requirePermission(ctx, "league.manage");
    if (teamIds.length > payByExtension.batch) fail("VALIDATION", `Paling banyak ${payByExtension.batch} tim sekali simpan.`);
    const why = extensionOf(days, reason);
    let extended = 0;
    for (const teamId of new Set(teamIds)) {
      const team = await ctx.db.get(teamId);
      if (!team || team.season !== leagueSeason || payByRefusal(team, await hasPaid(ctx, team))) continue;
      await extendPayByOf(ctx, user._id, team, days, why);
      extended++;
    }
    return { extended, skipped: teamIds.length - extended };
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
