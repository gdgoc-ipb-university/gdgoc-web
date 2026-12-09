import type { Infer } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { leaguePaymentLogKind } from "./schema";
import { chargeOf, type PaymentStatus } from "../src/lib/league-payment";
import { leagueSeason } from "../src/lib/league-team";

// The Tech League payment log (#838): an append-only record of every change to a team's payment, for staff answering
// "I paid" or "the code expired". `logPayment` is its one writer, called by each change in the change's own transaction;
// a status read that changes nothing writes nothing, to keep database I/O low. Each team's events are summed up in
// `leaguePaymentLogTeams`, so the grouped log reads one row per team.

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
