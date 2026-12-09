import { v, type Infer } from "convex/values";
import { internalAction, internalMutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { requirePermission } from "./access";
import { emailsOf } from "./auth";
import { leaguePaymentTest } from "./league";
import { leaguePaymentLogKind } from "./schema";
import { amountDue, chargeOf, type PaymentStatus } from "../src/lib/league-payment";
import { dayRange, filtersEvents, logFiltersFrom, logStatuses, paidBy, type LogFilters, type LogProblem, type LogStatus } from "../src/lib/league-payment-log";
import { leagueSeason, trackName } from "../src/lib/league-team";
import { pageSlice } from "../src/lib/member-table";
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

// ——— Staff (#838) ———

/** The most events one load reads to filter by what happened, how or when; past it the answer says it stopped. */
export const scanCap = 2000;
/** Up to this many teams, a filtered load reads each team's events instead of the season's. */
const fewTeams = 25;
const filterArgs = {
  search: v.string(), kind: v.string(), status: v.string(), method: v.string(), wave: v.string(), track: v.string(), from: v.string(), to: v.string(), problems: v.string(),
};
const pageArgs = { page: v.number(), pageSize: v.number() };
type Fact = Awaited<ReturnType<typeof readSeason>>["facts"][number];

/**
 * The season's teams with payment activity: each one's row, its team (null once deleted), its status now and what makes
 * it a problem: a mismatch, a second payment, or, while unpaid and not withdrawn, a latest attempt that failed or expired.
 * Also the events with no team, webhooks no attempt knows. Two index ranges and one small one, whatever the log's size.
 */
async function readSeason(ctx: QueryCtx) {
  const [summaries, teams, teamless] = await Promise.all([
    ctx.db.query("leaguePaymentLogTeams").withIndex("by_season", (q) => q.eq("season", leagueSeason)).order("desc").collect(),
    ctx.db.query("leagueTeams").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect(),
    ctx.db.query("leaguePaymentLog").withIndex("by_team", (q) => q.eq("teamId", undefined)).collect(),
  ]);
  const byId = new Map(teams.map((team) => [team._id as string, team]));
  const facts = summaries.map((summary) => {
    const team = byId.get(summary.teamId) ?? null;
    const paid = summary.paid > 0 || Boolean(team?.registration?.paid);
    const status: Exclude<LogStatus, "all"> = paid ? "paid" : summary.status === "claimed" || summary.status === "pending" ? "waiting" : summary.status;
    const open = !paid && !team?.withdrawnAt;
    const problems = ([summary.paid > 1 && "twice", summary.mismatches > 0 && "mismatch", open && status === "failed" && "failed", open && status === "expired" && "expired"] as const)
      .filter((problem): problem is Exclude<typeof problem, false> => Boolean(problem));
    return { summary, team, paid, status, open, problems: problems as LogProblem[] };
  });
  return { facts, byTeam: new Map(facts.map((fact) => [fact.summary.teamId as string, fact])), teamless: teamless.filter((event) => event.season === leagueSeason) };
}

/**
 * The teams `search`, `wave` and `track` keep: by name or code, the captain's email when the search holds "@", or our
 * reference or Ngonlenin's id, exactly, read through their indexes. `null` when none of the three is set.
 */
async function teamsFound(ctx: QueryCtx, facts: Fact[], filters: LogFilters) {
  const { search, wave, track } = filters;
  if (!search && wave === "all" && track === "all") return null;
  const kept = facts.filter((fact) => (wave === "all" || fact.team?.registrationLock?.wave === wave) && (track === "all" || fact.team?.track === track));
  if (!search) return new Set(kept.map((fact) => fact.summary.teamId as string));
  const term = search.toLowerCase();
  const found = new Set(kept.filter((fact) => fact.team && (fact.team.name.toLowerCase().includes(term) || fact.team.code.toLowerCase().includes(term))).map((fact) => fact.summary.teamId as string));
  if (search.includes("@")) {
    const rest = kept.filter((fact) => !found.has(fact.summary.teamId) && fact.team?.captainId);
    const emails = await emailsOf(ctx, rest.map((fact) => fact.team!.captainId!));
    for (const fact of rest) if (emails.get(fact.team!.captainId!)?.toLowerCase().includes(term)) found.add(fact.summary.teamId);
  }
  const attempts = await Promise.all([
    ctx.db.query("leaguePayments").withIndex("by_reference", (q) => q.eq("reference", search.toUpperCase())).first(),
    ctx.db.query("leaguePayments").withIndex("by_transaction", (q) => q.eq("paymentTransactionId", search)).first(),
  ]);
  const keptIds = new Set(kept.map((fact) => fact.summary.teamId as string));
  for (const attempt of attempts) if (attempt && keptIds.has(attempt.teamId)) found.add(attempt.teamId);
  return found;
}

/** The teams `found` keeps, how many have each status now, and how many have a problem: the quick filters' counts. */
function teamCounts(facts: Fact[], found: Set<string> | null) {
  const inFound = facts.filter((fact) => !found || found.has(fact.summary.teamId));
  const counts = Object.fromEntries(logStatuses.map((status) => [status, status === "all" ? inFound.length : inFound.filter((fact) => fact.status === status).length])) as Record<LogStatus, number>;
  return { inFound, counts, problems: inFound.filter((fact) => fact.problems.length > 0).length };
}

/** What makes an event a problem: as it was written, or an expiry of a team that has not paid since and has not withdrawn. */
function problemOf(event: Doc<"leaguePaymentLog">, fact: Fact | undefined): LogProblem | null {
  return event.problem ?? (event.kind === "expired" && fact?.open ? "expired" : null);
}

/**
 * The season's events that pass `keep`, newest first: the teams' own events when there are few (`teams`), else the
 * season's in time order, by kind when `kind` is set, cut to the date range. At most `scanCap` events are read; `capped`
 * says the range held more. `loose` adds the webhooks with no team whose Ngonlenin id is the search.
 */
async function eventsWhere(ctx: QueryCtx, filters: LogFilters, teams: Set<string> | null, keep: (event: Doc<"leaguePaymentLog">) => boolean, loose = false) {
  const { start, end } = dayRange(filters.from, filters.to);
  if (teams && teams.size <= fewTeams) {
    const lists = await Promise.all([...teams].map((teamId) => ctx.db.query("leaguePaymentLog")
      .withIndex("by_team", (q) => q.eq("teamId", teamId as Id<"leagueTeams">).gte("at", start).lt("at", end)).collect()));
    const extra = loose && filters.search
      ? (await ctx.db.query("leaguePaymentLog").withIndex("by_transaction", (q) => q.eq("transactionId", filters.search)).collect()).filter((event) => !event.teamId && event.season === leagueSeason)
      : [];
    const events = [...lists.flat(), ...extra].filter((event) => event.at >= start && event.at < end && keep(event));
    return { events: events.sort((a, b) => b.at - a.at || b._creationTime - a._creationTime), capped: false };
  }
  const range = filters.kind !== "all"
    ? ctx.db.query("leaguePaymentLog").withIndex("by_kind", (q) => q.eq("season", leagueSeason).eq("kind", filters.kind as Doc<"leaguePaymentLog">["kind"]).gte("at", start).lt("at", end))
    : ctx.db.query("leaguePaymentLog").withIndex("by_season", (q) => q.eq("season", leagueSeason).gte("at", start).lt("at", end));
  const read = await range.order("desc").take(scanCap + 1);
  return { events: read.slice(0, scanCap).filter((event) => (!teams || (event.teamId !== undefined && teams.has(event.teamId))) && keep(event)), capped: read.length > scanCap };
}

/** The filters as the URL gives them, the season's teams, and the log's totals. */
async function staffRead(ctx: QueryCtx, raw: Record<keyof LogFilters, string>) {
  const filters = logFiltersFrom(raw);
  const season = await readSeason(ctx);
  return { filters, season, totals: { teams: season.facts.length, events: season.facts.reduce((sum, fact) => sum + fact.summary.events, 0) + season.teamless.length, unmatched: season.teamless.filter((event) => event.problem === "unmatched").length } };
}

/** The name of a captain or staff member who acted, from their participant or member profile; read once per person. */
function namesOf(ctx: QueryCtx) {
  const names = new Map<string, Promise<string | null>>();
  return (ownerId: string | undefined) => {
    if (!ownerId) return Promise.resolve(null);
    if (!names.has(ownerId)) {
      names.set(ownerId, (async () => {
        const participant = await ctx.db.query("leagueParticipants").withIndex("by_owner", (q) => q.eq("ownerId", ownerId).eq("season", leagueSeason)).unique();
        return participant?.fullName ?? (await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique())?.fullName ?? null;
      })());
    }
    return names.get(ownerId)!;
  };
}

/** An event as staff read it: what it holds, its team, who acted by name, and why it needs a person. */
async function eventRow(event: Doc<"leaguePaymentLog">, fact: Fact | undefined, nameOf: ReturnType<typeof namesOf>) {
  const team = fact?.team;
  return {
    _id: event._id, at: event.at, kind: event.kind, paymentId: event.paymentId ?? null, team: event.teamId ? { _id: event.teamId, name: team?.name ?? null, code: team?.code ?? null } : null,
    actor: event.actor, actorName: event.actor === "captain" || event.actor === "staff" ? await nameOf(event.actorId) : null, source: event.source,
    statusBefore: event.statusBefore ?? null, statusAfter: event.statusAfter ?? null, amount: event.amount ?? null, price: event.price ?? null, fee: event.fee ?? null,
    amountRead: event.amountRead ?? null, readStatus: event.readStatus ?? null, method: event.method ?? null, bank: event.bank ?? null, wave: event.wave ?? null,
    reference: event.reference ?? null, transactionId: event.transactionId ?? null, requestId: event.requestId ?? null, vaNumber: event.vaNumber ?? null,
    expiresAt: event.expiresAt ?? null, payBy: event.payBy ?? null, payByBefore: event.payByBefore ?? null, reason: event.reason ?? null,
    webhookOutcome: event.webhookOutcome ?? null, problem: problemOf(event, fact), rebuilt: event.rebuilt,
  };
}
export type LogEventRow = Awaited<ReturnType<typeof eventRow>>;

/**
 * The log grouped by team (#838), the default view, for holders of `league.view`: one page of the teams with payment
 * activity, the latest first, after the filters. Search, wave, category, status and "Hanya masalah" pick teams by what
 * they are now; what happened, how it was paid and the dates pick the teams with at least one such event, and `matches`
 * counts them. `counts` gives each status, and `problems` the teams with one, after the search, wave and category.
 *
 * Without a filter on events it reads the season's team rows and teams, and the few events with no team. Filtering by
 * events adds the teams' own events when 25 or fewer are left, else at most `scanCap` events.
 */
export const teams = query({
  args: { ...filterArgs, ...pageArgs },
  handler: async (ctx, { page, pageSize, ...raw }) => {
    await requirePermission(ctx, "league.view");
    const { filters, season, totals } = await staffRead(ctx, raw);
    const found = await teamsFound(ctx, season.facts, filters);
    const { inFound, counts, problems } = teamCounts(season.facts, found);
    let shown = inFound.filter((fact) => (filters.status === "all" || fact.status === filters.status) && (filters.problems === "all" || fact.problems.length > 0));
    const matches = new Map<string, number>();
    let capped = false;
    if (filtersEvents(filters)) {
      const ids = new Set(shown.map((fact) => fact.summary.teamId as string));
      const result = await eventsWhere(ctx, filters, ids, (event) => Boolean(event.teamId) && (filters.kind === "all" || event.kind === filters.kind) && paidBy(event, filters.method));
      for (const event of result.events) matches.set(event.teamId!, (matches.get(event.teamId!) ?? 0) + 1);
      shown = shown.filter((fact) => matches.has(fact.summary.teamId));
      capped = result.capped;
    }
    const slice = pageSlice(shown.length, page, pageSize);
    const test = leaguePaymentTest();
    return {
      rows: shown.slice(slice.start, slice.end).map(({ summary, team, status, problems }) => {
        const lock = team?.registrationLock;
        return {
          teamId: summary.teamId, name: team?.name ?? null, code: team?.code ?? null, track: team ? trackName(team.track) : null, wave: lock?.wave ?? null,
          status, attempts: summary.attempts, events: summary.events, matches: matches.get(summary.teamId) ?? null, lastAt: summary.lastAt, lastKind: summary.lastKind,
          // The total paid once paid, else the registration fee the lock asks for.
          amount: status === "paid" ? summary.amount ?? null : lock ? amountDue(lock, test) : null, problems, withdrawn: Boolean(team?.withdrawnAt), imported: Boolean(team?.registration?.paid && !summary.paid),
        };
      }),
      counts, problems, totals, capped,
      total: shown.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
    };
  },
});

/**
 * "Semua kejadian" (#838), for holders of `league.view`: one page of every event of the season, newest first, after the
 * filters. Search, wave, category and status pick the teams; the rest pick events, and "Hanya masalah" the events that
 * need a person. `counts` and `problems` count teams, as the grouped view's do, so both views show the same quick filters. Without a filter but kind, the total comes from the team rows and only the page is read, through the
 * index; with one, at most `scanCap` events are read, or the few teams' own.
 */
export const events = query({
  args: { ...filterArgs, ...pageArgs },
  handler: async (ctx, { page, pageSize, ...raw }) => {
    await requirePermission(ctx, "league.view");
    const { filters, season, totals } = await staffRead(ctx, raw);
    const nameOf = namesOf(ctx);
    const factOf = (event: Doc<"leaguePaymentLog">) => event.teamId ? season.byTeam.get(event.teamId) : undefined;
    let found = await teamsFound(ctx, season.facts, filters);
    const { counts, problems } = teamCounts(season.facts, found);
    if (filters.status !== "all") found = new Set(season.facts.filter((fact) => fact.status === filters.status && (!found || found.has(fact.summary.teamId))).map((fact) => fact.summary.teamId as string));
    const plain = !found && filters.method === "all" && !filters.from && !filters.to && filters.problems === "all";
    if (plain) {
      const kind = filters.kind;
      const total = kind === "all" ? totals.events : season.facts.reduce((sum, fact) => sum + (fact.summary.kinds[kind] ?? 0), 0) + season.teamless.filter((event) => event.kind === kind).length;
      const slice = pageSlice(total, page, pageSize);
      const range = () => kind === "all"
        ? ctx.db.query("leaguePaymentLog").withIndex("by_season", (q) => q.eq("season", leagueSeason))
        : ctx.db.query("leaguePaymentLog").withIndex("by_kind", (q) => q.eq("season", leagueSeason).eq("kind", kind));
      // A page in the older half is read from the oldest end, so no page reads more than half the log.
      const read = slice.start > total / 2
        ? (await range().order("asc").take(total - slice.start)).slice(Math.max(0, total - slice.end)).reverse()
        : (await range().order("desc").take(slice.end)).slice(slice.start);
      return { rows: await Promise.all(read.map((event) => eventRow(event, factOf(event), nameOf))), counts, problems, totals, capped: false, total, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount };
    }
    const keep = (event: Doc<"leaguePaymentLog">) => (filters.kind === "all" || event.kind === filters.kind) && paidBy(event, filters.method)
      && (filters.problems === "all" || problemOf(event, factOf(event)) !== null);
    // The webhooks no attempt knows have no team: a search for their id finds them, a filter by team does not.
    const loose = filters.status === "all" && filters.wave === "all" && filters.track === "all";
    const { events, capped } = await eventsWhere(ctx, filters, found, keep, loose);
    const slice = pageSlice(events.length, page, pageSize);
    return {
      rows: await Promise.all(events.slice(slice.start, slice.end).map((event) => eventRow(event, factOf(event), nameOf))),
      counts, problems, totals, capped, total: events.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
    };
  },
});

/** One team's events, newest first, a page at a time (#838), for holders of `league.view`: the team's own index range and its row. */
export const timeline = query({
  args: { teamId: v.id("leagueTeams"), ...pageArgs },
  handler: async (ctx, { teamId, page, pageSize }) => {
    await requirePermission(ctx, "league.view");
    const [events, summary, team] = await Promise.all([
      ctx.db.query("leaguePaymentLog").withIndex("by_team", (q) => q.eq("teamId", teamId)).order("desc").collect(),
      ctx.db.query("leaguePaymentLogTeams").withIndex("by_team", (q) => q.eq("teamId", teamId)).unique(),
      ctx.db.get(teamId),
    ]);
    const paid = (summary?.paid ?? 0) > 0 || Boolean(team?.registration?.paid);
    const fact = { open: !paid && !team?.withdrawnAt } as Fact;
    const nameOf = namesOf(ctx);
    const slice = pageSlice(events.length, page, pageSize);
    return {
      rows: await Promise.all(events.slice(slice.start, slice.end).map((event) => eventRow(event, { ...fact, team }, nameOf))),
      total: events.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
    };
  },
});
