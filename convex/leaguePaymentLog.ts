import { v, type Infer } from "convex/values";
import { internalAction, internalMutation, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { leaguePaymentLogKind } from "./schema";
import { chargeOf, type PaymentStatus } from "../src/lib/league-payment";
import { leagueSeason } from "../src/lib/league-team";
import { payByOf, techLeagueFees, waveOf } from "../src/lib/tech-league";
import { startOfDay } from "../src/lib/schedule";

// The Tech League payment log (#838): an append-only record of every change to a team's payment, for staff answering
// "I paid" or "the code expired". `logPayment` is its one writer, called by each change in the change's own transaction;
// a status read that changes nothing writes nothing, to keep database I/O low. Each team's events are summed up in
// `leaguePaymentLogTeams`, so the grouped log reads one row per team. Steps from before the log are rebuilt once by
// `backfill`.

export type LogKind = Infer<typeof leaguePaymentLogKind>;
type Event = Omit<Doc<"leaguePaymentLog">, "_id" | "_creationTime">;
/** One event: what happened and the facts the change knows. `attempt` gives the attempt's own facts. */
export type LogEntry = Partial<Event> & Pick<Event, "kind" | "actor" | "source"> & { attempt?: Doc<"leaguePayments"> };

/** A VA number as the log keeps it: its first four digits, the bank's prefix, and its last four. */
export function maskVa(number: string) {
  const digits = number.replace(/\s/g, "");
  return digits.length > 8 ? `${digits.slice(0, 4)}${"•".repeat(digits.length - 8)}${digits.slice(-4)}` : `••••${digits.slice(-4)}`;
}

/** What an event copies from its attempt: the team, the amounts, how it is paid, our reference and Ngonlenin's id. Never the QR string. */
function factsOf(row: Doc<"leaguePayments">) {
  const { price, fee } = chargeOf(row);
  return {
    season: row.season, teamId: row.teamId, paymentId: row._id, amount: row.amount, price, fee, method: row.method, bank: row.bank, wave: row.wave,
    reference: row.reference, transactionId: row.paymentTransactionId, expiresAt: row.expiresAt, vaNumber: row.vaNumber && maskVa(row.vaNumber),
  };
}

const defined = <T extends object>(value: T) => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Partial<T>;

/**
 * Writes one event of the payment log and, unless `summarize` is false, refreshes its team's row. Callers log a change
 * after its checks pass, in its transaction, with the status before and after when it moves one.
 */
export async function logPayment(ctx: MutationCtx, { attempt, ...entry }: LogEntry, { summarize = true } = {}) {
  const event = { season: leagueSeason, at: Date.now(), rebuilt: false, ...(attempt ? defined(factsOf(attempt)) : {}), ...defined(entry) } as Event;
  await ctx.db.insert("leaguePaymentLog", event);
  if (event.teamId && summarize) await summarizeTeam(ctx, event.teamId);
}

/** Refreshes a team's row from its events, or removes it when the team has none. */
export async function summarizeTeam(ctx: MutationCtx, teamId: Id<"leagueTeams">) {
  const [events, row] = await Promise.all([
    ctx.db.query("leaguePaymentLog").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect(),
    ctx.db.query("leaguePaymentLogTeams").withIndex("by_team", (q) => q.eq("teamId", teamId)).unique(),
  ]);
  if (!events.length) { if (row) await ctx.db.delete(row._id); return; }
  const summary = summaryOf(teamId, events);
  if (row) await ctx.db.replace(row._id, summary); else await ctx.db.insert("leaguePaymentLogTeams", summary);
}

/**
 * A team's row from its events, oldest first: each attempt's latest status and total, the team paid once an attempt
 * is (its earliest paid one counting), else at its latest attempt's status.
 */
export function summaryOf(teamId: Id<"leagueTeams">, events: Doc<"leaguePaymentLog">[]): Omit<Doc<"leaguePaymentLogTeams">, "_id" | "_creationTime"> {
  const kinds: Record<string, number> = {};
  const attempts = new Map<string, { at: number; status?: PaymentStatus; amount?: number; paidAt?: number }>();
  let failures = 0, mismatches = 0;
  for (const event of events) {
    kinds[event.kind] = (kinds[event.kind] ?? 0) + 1;
    if (event.problem === "failed") failures++;
    if (event.problem === "mismatch") mismatches++;
    if (!event.paymentId) continue;
    const attempt = attempts.get(event.paymentId) ?? { at: event.at };
    if (event.statusAfter) attempt.status = event.statusAfter;
    if (event.statusAfter === "paid") attempt.paidAt ??= event.at;
    attempt.amount = event.amount ?? attempt.amount;
    attempts.set(event.paymentId, attempt);
  }
  const all = [...attempts.values()];
  const paid = all.filter((attempt) => attempt.status === "paid").sort((a, b) => a.paidAt! - b.paidAt!);
  const latest = all.reduce<(typeof all)[number] | undefined>((last, attempt) => !last || attempt.at >= last.at ? attempt : last, undefined);
  const amount = paid[0]?.amount ?? latest?.amount;
  const last = events[events.length - 1];
  return {
    teamId, season: events[0].season, events: events.length, kinds, attempts: all.length, paid: paid.length, ...(paid.length ? { paidAt: paid[0].paidAt } : {}),
    status: paid.length ? "paid" : latest?.status ?? "none", ...(amount === undefined ? {} : { amount }),
    failures, mismatches, firstAt: events[0].at, lastAt: last.at, lastKind: last.kind,
  };
}

// ——— Backfill (#838) ———

/** The steps of `backfill`, in order: extensions before teams, whose lock shows the deadline from before them. */
const steps = ["payments", "webhooks", "extensions", "teams"] as const;
const stepArg = v.union(...steps.map((value) => v.literal(value)));
/** Rows per call of `rebuild`; a team's step also reads its events again. */
const batch = { payments: 100, webhooks: 200, extensions: 200, teams: 25 } as const;

/** Errors as `leaguePayments.ts` and `ngonlenin.ts` write them, for telling a rebuilt failure's kind and source. */
const errors = {
  timeout: /^Tidak ada jawaban dari Ngonlenin/, create: /^Ngonlenin (gagal membuat|tidak mengirim kode)/, mismatch: /^Ngonlenin mencatat lunas/,
  read: /^Ngonlenin: /, ours: /^(Kunci API Ngonlenin|Data kapten|Tidak dibuat:)/, twice: /^Pembayaran kedua/,
};

/** Inserts a rebuilt event unless one with its key, rebuilt or live, is there already. */
async function rebuilt(ctx: MutationCtx, entry: LogEntry & { key: string }) {
  if (await ctx.db.query("leaguePaymentLog").withIndex("by_key", (q) => q.eq("key", entry.key)).first()) return 0;
  await logPayment(ctx, { ...entry, rebuilt: true }, { summarize: false });
  return 1;
}

/**
 * An attempt's events from its stored row: the claim (or staff's "Tandai lunas"), Ngonlenin's answer when it has an id
 * and no failure to create, and the status it ended in. The answer's own time is not stored, so it takes the claim's.
 */
async function rebuildPayment(ctx: MutationCtx, row: Doc<"leaguePayments">) {
  if (row.method === "transfer") {
    return rebuilt(ctx, { attempt: row, kind: "markedPaid", at: row.paidAt ?? row.createdAt, actor: "staff", actorId: row.confirmedBy ?? row.startedBy, source: "staff", statusAfter: "paid", reason: row.reason, key: `paid:${row._id}` });
  }
  const error = row.error ?? "";
  let written = await rebuilt(ctx, { attempt: row, kind: "claimed", at: row.createdAt, actor: "captain", actorId: row.startedBy, source: "captain", statusAfter: "claimed", key: `claim:${row._id}` });
  const failedToCreate = row.status === "failed" && (errors.timeout.test(error) || errors.create.test(error) || errors.ours.test(error) || !row.paymentTransactionId);
  if (row.paymentTransactionId && !failedToCreate) {
    written += await rebuilt(ctx, { attempt: row, kind: "created", at: row.createdAt, actor: "ngonlenin", source: "api", statusBefore: "claimed", statusAfter: "pending", key: `create:${row._id}` });
  }
  const end = row.checkedAt ?? row.updatedAt;
  if (row.status === "paid") {
    const twice = errors.twice.test(row.reason ?? "");
    written += await rebuilt(ctx, {
      attempt: row, kind: "paid", at: end, actor: "ngonlenin", source: row.confirmedVia ?? "backfill", statusAfter: "paid", reason: row.reason, ...(twice ? { problem: "twice" as const } : {}), key: `paid:${row._id}`,
    });
  } else if (row.status === "expired") {
    written += await rebuilt(ctx, { attempt: row, kind: "expired", at: row.checkedAt ?? row.expiresAt ?? row.updatedAt, actor: "system", source: "poll", statusBefore: "pending", statusAfter: "expired", key: `expired:${row._id}` });
  } else if (row.status === "failed") {
    const timedOut = errors.timeout.test(error);
    const fromCreate = failedToCreate && !timedOut;
    written += await rebuilt(ctx, {
      attempt: row, kind: timedOut ? "timedOut" : "failed", at: row.updatedAt, actor: timedOut || errors.ours.test(error) ? "system" : "ngonlenin",
      source: timedOut ? "captain" : fromCreate ? "api" : "backfill", ...(failedToCreate ? { statusBefore: "claimed" as const } : {}), statusAfter: "failed",
      reason: error || undefined, problem: errors.mismatch.test(error) ? "mismatch" : "failed", key: `fail:${row._id}`,
    });
  }
  return written;
}

/** A stored webhook, with its outcome and the amount Ngonlenin's read said. A sale in the merchant's own store is not the league's. */
async function rebuildWebhook(ctx: MutationCtx, event: Doc<"leaguePaymentEvents">) {
  if (event.outcome === "ignored") return 0;
  const attempt = event.paymentId ? await ctx.db.get(event.paymentId) : null;
  return rebuilt(ctx, {
    ...(attempt ? { attempt } : {}), kind: "webhook", at: event.receivedAt, actor: "ngonlenin", source: "webhook", transactionId: event.paymentTransactionId,
    webhookOutcome: event.outcome, amountRead: event.readAmount ?? event.amount, readStatus: event.readStatus,
    ...(event.outcome === "mismatch" || event.outcome === "unmatched" ? { problem: event.outcome } : {}), key: `webhook:${event._id}`,
  });
}

/**
 * A "Perpanjang batas bayar" from the access log: the team by its name then, or else by its captain's team now; the old
 * and new deadline from `detail`.
 */
async function rebuildExtension(ctx: MutationCtx, row: Doc<"accessLog">, teams: Doc<"leagueTeams">[]) {
  const [from, to] = (row.detail ?? "").split(",").map(Number);
  const member = row.targetId ? await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", row.targetId).eq("season", leagueSeason)).first() : null;
  const team = teams.find((item) => item.name === row.from) ?? (member ? teams.find((item) => item._id === member.teamId) : undefined);
  if (!team || !Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return rebuilt(ctx, {
    teamId: team._id, season: team.season, kind: "payByExtended", at: row.at, actor: "staff", actorId: row.actorId, source: "staff", wave: team.registrationLock?.wave,
    payByBefore: from, payBy: to, reason: row.to, key: `access:${row._id}`,
  });
}

/**
 * A team's lock from "Daftar", with the deadline it set: the one the first extension moved, if staff extended it. A
 * confirmed team withdrawal. Then the team's row, from all its events.
 */
async function rebuildTeam(ctx: MutationCtx, team: Doc<"leagueTeams">) {
  let written = 0;
  const lock = team.registrationLock;
  if (lock) {
    const extended = await ctx.db.query("leaguePaymentLog").withIndex("by_team", (q) => q.eq("teamId", team._id)).filter((q) => q.eq(q.field("kind"), "payByExtended")).first();
    written += await rebuilt(ctx, {
      teamId: team._id, season: team.season, kind: "locked", at: lock.lockedAt, actor: "captain", actorId: lock.lockedBy, source: "captain", wave: lock.wave,
      price: lock.price ?? waveOf(lock.wave)?.price ?? undefined, payBy: extended?.payByBefore ?? payByOf(lock), key: `lock:${team._id}:${lock.lockedAt}`,
    });
  }
  if (team.withdrawnAt) {
    const requests = await ctx.db.query("leagueWithdrawals").withIndex("by_team", (q) => q.eq("teamId", team._id)).collect();
    for (const request of requests.filter((item) => item.kind === "team" && item.state === "confirmed")) {
      written += await rebuilt(ctx, { teamId: team._id, season: team.season, kind: "withdrawn", at: request.decidedAt ?? team.withdrawnAt, actor: "staff", actorId: request.decidedBy, source: "staff", key: `withdrawal:${request._id}` });
    }
  }
  await summarizeTeam(ctx, team._id);
  return written;
}

/** One batch of one step of `backfill`: the rows after `cursor`, how many events it wrote, and where the next batch starts. */
export const rebuild = internalMutation({
  args: { step: stepArg, cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { step, cursor }) => {
    const page = { cursor, numItems: batch[step] };
    let written = 0;
    if (step === "payments") {
      const rows = await ctx.db.query("leaguePayments").paginate(page);
      for (const row of rows.page) written += await rebuildPayment(ctx, row);
      return { written, cursor: rows.continueCursor, done: rows.isDone };
    }
    if (step === "webhooks") {
      const rows = await ctx.db.query("leaguePaymentEvents").paginate(page);
      for (const row of rows.page) written += await rebuildWebhook(ctx, row);
      return { written, cursor: rows.continueCursor, done: rows.isDone };
    }
    if (step === "extensions") {
      // "Perpanjang batas bayar" came after payment opened, so the log is read from that day.
      const rows = await ctx.db.query("accessLog").withIndex("by_at", (q) => q.gte("at", startOfDay(techLeagueFees.payment.opensAt))).paginate(page);
      const extensions = rows.page.filter((row) => row.change === "leaguePayBy");
      const teams = extensions.length ? await ctx.db.query("leagueTeams").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect() : [];
      for (const row of extensions) written += await rebuildExtension(ctx, row, teams);
      return { written, cursor: rows.continueCursor, done: rows.isDone };
    }
    const rows = await ctx.db.query("leagueTeams").paginate(page);
    for (const row of rows.page) written += await rebuildTeam(ctx, row);
    return { written, cursor: rows.continueCursor, done: rows.isDone };
  },
});

/**
 * Rebuilds the log from what was stored before it (#838): each attempt's row, the webhooks, the deadline extensions in
 * the access log, "Daftar"'s locks and confirmed team withdrawals, every event marked `rebuilt`. A step never stored
 * stays missing. Each event has a key, so running it again adds nothing; run it once on each deployment after the
 * release, `pnpm exec convex run --prod leaguePaymentLog:backfill` on production. Staff's "Tandai lunas" rows in the
 * access log are covered by their transfer attempts, which hold the same facts.
 */
export const backfill = internalAction({
  args: {},
  handler: async (ctx) => {
    const written: Record<string, number> = {};
    for (const name of steps) {
      written[name] = 0;
      for (let cursor: string | null = null, done = false; !done;) {
        const result: { written: number; cursor: string; done: boolean } = await ctx.runMutation(internal.leaguePaymentLog.rebuild, { step: name, cursor });
        written[name] += result.written;
        ({ cursor, done } = result);
      }
    }
    return written;
  },
});
