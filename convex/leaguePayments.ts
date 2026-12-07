import { ConvexError, v } from "convex/values";
import { internalAction, internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { participantAccess, requirePermission } from "./access";
import { logAccess } from "./accessLog";
import { authComponent } from "./auth";
import { leaguePaymentTest, myTeam, profileName } from "./league";
import { amountDue, chargeFor, chargeOf, defaultExpiryMs, isLive, isVaBank, newPaymentReference } from "../src/lib/league-payment";
import { jakartaStamp, leagueSeason } from "../src/lib/league-team";
import { createPayment, ngonleninConfig } from "../src/lib/ngonlenin";
import { payByOf, paymentOpen } from "../src/lib/tech-league";

// Paying a Tech League team's registration through Ngonlenin (#461, PRD 8.4, D20). Ngonlenin's create has no
// idempotency key, so the captain's "Bayar pendaftaran" first claims the team's one active attempt in a mutation (one
// Convex transaction, so a double tap or a second device sees the first claim), and only then does an action call
// Ngonlenin. The webhook and the polling that mark attempts paid are `ngonlenin.ts`; staff's view is at the end.

function fail(code: string, message: string): never { throw new ConvexError({ code, message }); }

/** The deployment's Ngonlenin settings from Convex env, or null without `NGONLENIN_API_KEY`: payment is then not open. */
export const ngonlenin = () => ngonleninConfig({ NGONLENIN_API_KEY: process.env.NGONLENIN_API_KEY, NGONLENIN_API_URL: process.env.NGONLENIN_API_URL });

/** A team's attempts, newest first. */
export function attemptsOf(ctx: QueryCtx | MutationCtx, teamId: Id<"leagueTeams">) {
  return ctx.db.query("leaguePayments").withIndex("by_team", (q) => q.eq("teamId", teamId)).order("desc").collect();
}

/**
 * The captain pays (PRD 8.4): claims the team's one active attempt and asks Ngonlenin for a payment in the background,
 * for the registration fee and the payment service fee on top (`chargeFor`, #611), so the chapter nets the fee.
 * A claim still waiting, or a payment that has not expired, is returned as it is, QR and all, whatever method this call
 * asks for, so a double tap or a second device never makes a second payment. A claim with no answer after
 * `claimTimeoutMs` is marked failed, and a new one is made. Payment needs an API key on the deployment, the day payment
 * opens, a lock from "Daftar" that has not lapsed, and a price. Staging's `LEAGUE_PAYMENT_TEST` opens it early, at
 * `testAmount` whatever the wave's price, with the service fee on top.
 */
export const pay = mutation({
  args: { method: v.union(v.literal("qris"), v.literal("va")), bank: v.optional(v.string()) },
  handler: async (ctx, { method, bank }): Promise<Id<"leaguePayments">> => {
    const { user, team } = await myTeam(ctx);
    if (team.captainId !== user._id) fail("FORBIDDEN", "Kapten timmu yang membayar pendaftaran.");
    const now = Date.now();
    const test = leaguePaymentTest();
    if (!ngonlenin() || !paymentOpen(now, test)) fail("CLOSED", "Pembayaran pendaftaran belum dibuka.");
    const attempts = await attemptsOf(ctx, team._id);
    if (team.registration?.paid || attempts.some((attempt) => attempt.status === "paid")) fail("PAID", "Timmu sudah lunas.");
    const lock = team.registrationLock;
    if (!lock || now > payByOf(lock)) fail("NOT_REGISTERED", "Daftarkan timmu dulu di langkah Pendaftaran.");
    const live = attempts.find((attempt) => isLive(attempt, now));
    if (live) return live._id;
    const price = amountDue(lock, test);
    if (price === null) fail("NO_PRICE", "Harga gelombang timmu belum ditetapkan panitia.");
    if (method === "va" ? !bank || !isVaBank(bank) : bank !== undefined) fail("VALIDATION", "Pilih bank untuk virtual account.");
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

/** Calls Ngonlenin for a claim, then stores the payment or releases the claim. */
export const create = internalAction({
  args: { paymentId: v.id("leaguePayments") },
  handler: async (ctx, { paymentId }) => {
    const request = await ctx.runQuery(internal.leaguePayments.createRequest, { paymentId });
    const config = ngonlenin();
    if (!request || !config) {
      await ctx.runMutation(internal.leaguePayments.release, { paymentId, error: config ? "Data kapten tidak lengkap." : "Kunci API Ngonlenin belum dipasang." });
      return;
    }
    const result = await createPayment(config, request);
    if (!result.ok) {
      await ctx.runMutation(internal.leaguePayments.release, { paymentId, error: `${result.message}${result.status ? ` (HTTP ${result.status})` : ""}` });
      return;
    }
    const { paymentTransactionId, qrCode, vaNumber, paymentUrl, expiresAt } = result.data;
    await ctx.runMutation(internal.leaguePayments.store, { paymentId, paymentTransactionId, qrCode, vaNumber, paymentUrl, expiresAt });
  },
});

const optionalText = v.union(v.string(), v.null());

/**
 * Stores Ngonlenin's payment on its claim, which becomes pending until `expiresAt` (60 minutes when Ngonlenin leaves it
 * out). An answer with no QR string or VA number to show is failed. A claim already marked failed for taking too long
 * keeps that status but gets the transaction id, so a payment on it is still found.
 */
export const store = internalMutation({
  args: { paymentId: v.id("leaguePayments"), paymentTransactionId: v.string(), qrCode: optionalText, vaNumber: optionalText, paymentUrl: optionalText, expiresAt: v.union(v.number(), v.null()) },
  handler: async (ctx, { paymentId, paymentTransactionId, qrCode, vaNumber, paymentUrl, expiresAt }) => {
    const row = await ctx.db.get(paymentId);
    if (!row) return;
    const now = Date.now();
    const shown = row.method === "qris" ? qrCode : vaNumber;
    const details = {
      paymentTransactionId, ...(qrCode ? { qrCode } : {}), ...(vaNumber ? { vaNumber } : {}), ...(paymentUrl ? { paymentUrl } : {}),
      expiresAt: expiresAt ?? now + defaultExpiryMs, updatedAt: now,
    };
    if (row.status !== "claimed") await ctx.db.patch(paymentId, details);
    else if (!shown) await ctx.db.patch(paymentId, { ...details, status: "failed", error: "Ngonlenin tidak mengirim kode pembayaran." });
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
    // The season's teams in one range, not a read per attempt's team (#727).
    const [rows, season] = await Promise.all([
      ctx.db.query("leaguePayments").withIndex("by_season", (q) => q.eq("season", leagueSeason)).order("desc").collect(),
      ctx.db.query("leagueTeams").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect(),
    ]);
    const teams = new Map(season.map((team) => [team._id, team]));
    const teamOf = async (id: Id<"leagueTeams">) => {
      const team = teams.get(id) ?? await ctx.db.get(id);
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
