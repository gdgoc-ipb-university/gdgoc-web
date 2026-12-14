import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery, query, type ActionCtx, type MutationCtx, type QueryCtx } from "./_generated/server";
import { scheduled } from "./cronTasks";
import type { Doc, Id } from "./_generated/dataModel";
import { requireMember, requirePermission } from "./access";
import { flagMatches, flagPointsFor, flagPointsOf, nextTryAt, triesAvailable } from "../src/lib/flag-task";
import { BOARD_SIZE, shortName } from "../src/lib/bogor-run/leaderboard";
import { DEFAULT_PAGE_SIZE, pageSizes, pageSlice } from "../src/lib/member-table";

/** What a member's flag got: a solve with its locked points, or a refusal that still had to be written (#240). */
export type FlagResult =
  | { ok: true; points: number; place: number; solvedAt: number }
  | { ok: false; code: "WRONG"; message: string; triesLeft: number }
  | { ok: false; code: "LIMITED"; message: string; retryAt: number };

/** The flag row of a task. Staff functions and `checkFlag` only: it must never reach a member. */
export async function flagOf(ctx: QueryCtx | MutationCtx, id: Id<"assignments">) {
  return ctx.db.query("assignmentFlags").withIndex("by_assignment", (q) => q.eq("assignmentId", id)).unique();
}

/** A task's solves, earliest first. */
export async function solvesOf(ctx: QueryCtx | MutationCtx, id: Id<"assignments">) {
  return ctx.db.query("flagSolves").withIndex("by_assignment", (q) => q.eq("assignmentId", id)).collect();
}

export async function solveOf(ctx: QueryCtx | MutationCtx, id: Id<"assignments">, ownerId: string) {
  return ctx.db.query("flagSolves").withIndex("by_assignment_owner", (q) => q.eq("assignmentId", id).eq("ownerId", ownerId)).unique();
}

/**
 * The name other members see for a solver: the short name Papan skor uses ("Aldio L."), or null for an account that is
 * deactivated or gone, which other members don't see.
 */
export async function solverName(ctx: QueryCtx | MutationCtx, ownerId: string) {
  const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique();
  return profile && !profile.deactivatedAt ? shortName(profile.fullName) : null;
}

/**
 * What a member sees of a flag task (#240): the points the next solver gets, how many solved it, first blood (the earliest
 * solver still shown), their own solve with its order by time, and when their next try opens if they ran out. Never the flag.
 * The count and first blood come from the task's stored row (#626), which follows solves within BOARD_REFRESH_MS; the
 * member's own solve and order are read directly, from the solves up to theirs, so later solves don't rerun this. Before
 * the task's first rebuild it counts live.
 */
export async function flagSummary(ctx: QueryCtx, assignment: Doc<"assignments">, ownerId: string) {
  const stats = await ctx.db.query("flagTaskStats").withIndex("by_assignment", (q) => q.eq("assignmentId", assignment._id)).unique();
  const points = flagPointsOf(assignment);
  let solves: number, firstBlood: { name: string; you: boolean } | null = null, mine: { points: number; solvedAt: number; order: number } | null = null;
  if (stats) {
    const own = await solveOf(ctx, assignment._id, ownerId);
    if (own) {
      const upToMine = await ctx.db.query("flagSolves").withIndex("by_assignment", (q) => q.eq("assignmentId", assignment._id).lte("solvedAt", own.solvedAt)).collect();
      mine = { points: own.points, solvedAt: own.solvedAt, order: upToMine.findIndex((solve) => solve._id === own._id) + 1 };
    }
    // The stored count can trail a solve by a few seconds, but never shows fewer solves than the member's own order.
    solves = Math.max(stats.solves, mine?.order ?? 0);
    firstBlood = stats.firstBlood && { name: stats.firstBlood.name, you: stats.firstBlood.ownerId === ownerId };
  } else {
    const all = await solvesOf(ctx, assignment._id);
    for (const solve of all) {
      const name = await solverName(ctx, solve.ownerId);
      if (name) { firstBlood = { name, you: solve.ownerId === ownerId }; break; }
    }
    const index = all.findIndex((solve) => solve.ownerId === ownerId);
    solves = all.length;
    mine = index < 0 ? null : { points: all[index].points, solvedAt: all[index].solvedAt, order: index + 1 };
  }
  const attempts = mine ? null : await ctx.db.query("flagAttempts").withIndex("by_assignment_owner", (q) => q.eq("assignmentId", assignment._id).eq("ownerId", ownerId)).unique();
  return {
    ...points, pointsNow: flagPointsFor(points, solves + 1), solves, firstBlood, mine,
    // From the stored bucket alone, so the query stays the same as time passes; the page compares it with its clock.
    nextTryAt: attempts && attempts.tokens < 1 ? nextTryAt(attempts.tokens, attempts.tokensAt) : null,
  };
}

/** Sets a task's flag. Earlier solves stay: a new flag applies to later tries only. */
export async function setFlag(ctx: MutationCtx, id: Id<"assignments">, flag: string, by: string) {
  const row = await flagOf(ctx, id);
  if (!row) await ctx.db.insert("assignmentFlags", { assignmentId: id, flag, updatedAt: Date.now(), updatedBy: by });
  else if (row.flag !== flag) await ctx.db.patch(row._id, { flag, updatedAt: Date.now(), updatedBy: by });
}

/** A deleted task's flag and wrong-try counts. A task with solves cannot be deleted. */
export async function removeFlagRows(ctx: MutationCtx, id: Id<"assignments">) {
  const flag = await flagOf(ctx, id);
  if (flag) await ctx.db.delete(flag._id);
  for (const row of await ctx.db.query("flagAttempts").withIndex("by_assignment_owner", (q) => q.eq("assignmentId", id)).collect()) await ctx.db.delete(row._id);
}

/**
 * Checks one flag from a member who has not solved the task. With no try left the flag is not checked at all; a wrong one
 * uses a try and is counted. A right one locks the points of the next place, the solves before it plus one, read and
 * written in this one transaction, so two members solving at once never share a place.
 */
export async function checkFlag(ctx: MutationCtx, assignment: Doc<"assignments">, ownerId: string, input: string): Promise<FlagResult> {
  const now = Date.now();
  const attempts = await ctx.db.query("flagAttempts").withIndex("by_assignment_owner", (q) => q.eq("assignmentId", assignment._id).eq("ownerId", ownerId)).unique();
  const available = triesAvailable(attempts, now);
  if (available < 1) return { ok: false, code: "LIMITED", message: "Terlalu banyak flag yang belum tepat. Tunggu sebentar, lalu coba lagi.", retryAt: nextTryAt(available, now) };
  const answer = await flagOf(ctx, assignment._id);
  if (!answer || !flagMatches(input, answer.flag)) {
    const bucket = { tokens: available - 1, tokensAt: now };
    if (attempts) await ctx.db.patch(attempts._id, { wrong: attempts.wrong + 1, lastWrongAt: now, ...bucket });
    else await ctx.db.insert("flagAttempts", { assignmentId: assignment._id, ownerId, wrong: 1, lastWrongAt: now, ...bucket });
    return { ok: false, code: "WRONG", message: "Flag belum tepat.", triesLeft: Math.floor(bucket.tokens) };
  }
  const place = (await solvesOf(ctx, assignment._id)).length + 1;
  const points = flagPointsFor(flagPointsOf(assignment), place);
  await ctx.db.insert("flagSolves", { assignmentId: assignment._id, ownerId, points, place, solvedAt: now });
  await requestBoardRebuild(ctx);
  return { ok: true, points, place, solvedAt: now };
}

/** How long after a solve the stored Challenge board is rebuilt; solves in between share that one rebuild (#624). */
export const BOARD_REFRESH_MS = 10_000;
/** A rebuild asked for longer ago than this without running is treated as lost, and the next request schedules another. */
export const BOARD_STALE_REQUEST_MS = 5 * 60_000;
/** Rows per page the rebuild reads or writes, well inside one function's limits. */
const BOARD_PAGE = 500;

type BoardSolve = Pick<Doc<"flagSolves">, "assignmentId" | "ownerId" | "points" | "solvedAt">;
export type RankedPlayer = { ownerId: string; rank: number; name: string; points: number; tasks: number; firstBloods: number; reachedAt: number };

/**
 * The Challenge board's ranking (#240): members by their total locked points from flag tasks. A tie goes to whoever reached
 * the total first, the time of their last solve that added points. A solver without a name (deactivated or gone) is left
 * off, and first blood passes to the next solver still shown.
 */
export function rankSolves(solves: readonly BoardSolve[], names: ReadonlyMap<string, string | null>) {
  const sorted = [...solves].sort((a, b) => a.solvedAt - b.solvedAt);
  const totals = new Map<string, { points: number; tasks: number; firstBloods: number; reachedAt: number }>();
  const blooded = new Set<string>();
  for (const solve of sorted) {
    if (!names.get(solve.ownerId)) continue;
    const row = totals.get(solve.ownerId) ?? { points: 0, tasks: 0, firstBloods: 0, reachedAt: solve.solvedAt };
    row.points += solve.points; row.tasks++;
    if (solve.points > 0) row.reachedAt = solve.solvedAt;
    if (!blooded.has(solve.assignmentId)) { blooded.add(solve.assignmentId); row.firstBloods++; }
    totals.set(solve.ownerId, row);
  }
  const ranked: RankedPlayer[] = [...totals].sort(([, a], [, b]) => b.points - a.points || a.reachedAt - b.reachedAt)
    .map(([ownerId, row], index) => ({ ownerId, rank: index + 1, name: names.get(ownerId)!, ...row }));
  return { ranked, solves: ranked.reduce((sum, row) => sum + row.tasks, 0) };
}

/** A page size the board accepts: one the shared pager offers, else its default. */
const pageSizeOf = (size: number | undefined) => (pageSizes as readonly number[]).includes(size ?? 0) ? size! : DEFAULT_PAGE_SIZE;

/** What a member gets from the board: one page of names and totals, their own row marked, never an account ID. */
function boardView(rows: readonly RankedPlayer[], page: number, pageSize: number, players: number, solves: number, you: { rank: number; points: number; tasks: number } | null, userId: string) {
  return {
    entries: rows.map((row) => ({ rank: row.rank, name: row.name, points: row.points, tasks: row.tasks, firstBloods: row.firstBloods, reachedAt: row.reachedAt, you: row.ownerId === userId })),
    you: you && { ...you, page: Math.ceil(you.rank / pageSize) },
    page, pageSize, pages: Math.max(1, Math.ceil(players / pageSize)), stats: { players, solves },
  };
}

/**
 * The Challenge board on Papan skor (#240), one page at a time (#624). Members read the board the rebuild stored: the
 * page's rank rows by index, their own row and the counts, rerun only when those rows change. Before the first rebuild,
 * it is ranked here from every solve, as it was before, so a deploy never shows an empty board.
 */
export const board = query({
  args: { page: v.optional(v.number()), pageSize: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const { user } = await requireMember(ctx);
    // The pre-pager Convex client sends {} and has no way to request the rest of the top 100.
    const pageSize = args.page === undefined && args.pageSize === undefined ? BOARD_SIZE : pageSizeOf(args.pageSize);
    const page = Math.max(1, Math.floor(args.page ?? 1));
    const [first, last] = [(page - 1) * pageSize + 1, page * pageSize];
    const stored = await ctx.db.query("flagBoard").first();
    if (stored) {
      const rows = await ctx.db.query("flagBoardRanks").withIndex("by_rank", (q) => q.gte("rank", first).lte("rank", last)).collect();
      const mine = await ctx.db.query("flagBoardRanks").withIndex("by_owner", (q) => q.eq("ownerId", user._id)).unique();
      return boardView(rows, page, pageSize, stored.players, stored.solves, mine && { rank: mine.rank, points: mine.points, tasks: mine.tasks }, user._id);
    }
    const solves = await ctx.db.query("flagSolves").collect();
    const names = new Map<string, string | null>();
    for (const solve of solves) if (!names.has(solve.ownerId)) names.set(solve.ownerId, await solverName(ctx, solve.ownerId));
    const { ranked, solves: count } = rankSolves(solves, names);
    const you = ranked.find((row) => row.ownerId === user._id);
    return boardView(ranked.slice(first - 1, last), page, pageSize, ranked.length, count, you ? { rank: you.rank, points: you.points, tasks: you.tasks } : null, user._id);
  },
});

/**
 * Asks for a rebuild of the stored board BOARD_REFRESH_MS from now, unless one is already waiting: a burst of solves costs
 * one rebuild. The waiting flag lives in its own row, which the board query never reads, so asking reruns no member's board.
 */
export async function requestBoardRebuild(ctx: MutationCtx) {
  const now = Date.now();
  const state = await ctx.db.query("flagBoardState").first();
  if (state?.pendingAt !== undefined && now - state.pendingAt < BOARD_STALE_REQUEST_MS) return;
  if (state) await ctx.db.patch(state._id, { pendingAt: now });
  else await ctx.db.insert("flagBoardState", { pendingAt: now });
  await ctx.scheduler.runAfter(BOARD_REFRESH_MS, internal.flags.rebuildBoard, {});
}

/** The rebuild has started: solves from now on ask for the next one. */
export const startBoardRebuild = internalMutation({
  args: {},
  handler: async (ctx) => {
    const state = await ctx.db.query("flagBoardState").first();
    if (state?.pendingAt !== undefined) await ctx.db.patch(state._id, { pendingAt: undefined });
  },
});

export const solvesPage = internalQuery({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const page = await ctx.db.query("flagSolves").paginate(paginationOpts);
    return { ...page, page: page.page.map(({ assignmentId, ownerId, points, solvedAt }) => ({ assignmentId, ownerId, points, solvedAt })) };
  },
});

export const solverNames = internalQuery({
  args: { ownerIds: v.array(v.string()) },
  handler: async (ctx, { ownerIds }) => Promise.all(ownerIds.map(async (ownerId) => ({ ownerId, name: await solverName(ctx, ownerId) }))),
});

export const rankOwnersPage = internalQuery({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const page = await ctx.db.query("flagBoardRanks").paginate(paginationOpts);
    return { ...page, page: page.page.map((row) => row.ownerId) };
  },
});

const rankedPlayer = v.object({ ownerId: v.string(), rank: v.number(), name: v.string(), points: v.number(), tasks: v.number(), firstBloods: v.number(), reachedAt: v.number() });
const sameRow = (a: RankedPlayer, b: RankedPlayer) =>
  a.rank === b.rank && a.name === b.name && a.points === b.points && a.tasks === b.tasks && a.firstBloods === b.firstBloods && a.reachedAt === b.reachedAt;

/** The counts, written only when they changed, so an unchanged rebuild reruns no member's board. */
export const saveBoardCounts = internalMutation({
  args: { players: v.number(), solves: v.number() },
  handler: async (ctx, args) => {
    const stored = await ctx.db.query("flagBoard").first();
    if (stored && stored.players === args.players && stored.solves === args.solves) return;
    if (stored) await ctx.db.patch(stored._id, { ...args, builtAt: Date.now() });
    else await ctx.db.insert("flagBoard", { ...args, builtAt: Date.now() });
  },
});

/** Ranked members' rows, each written only when it changed: a page reruns only when one of its rows moves. */
export const saveBoardRanks = internalMutation({
  args: { ranks: v.array(rankedPlayer) },
  handler: async (ctx, { ranks }) => {
    let written = 0;
    for (const rank of ranks) {
      const row = await ctx.db.query("flagBoardRanks").withIndex("by_owner", (q) => q.eq("ownerId", rank.ownerId)).unique();
      if (!row) { await ctx.db.insert("flagBoardRanks", rank); written++; }
      else if (!sameRow(row, rank)) { await ctx.db.patch(row._id, rank); written++; }
    }
    return written;
  },
});

export const removeBoardRanks = internalMutation({
  args: { ownerIds: v.array(v.string()) },
  handler: async (ctx, { ownerIds }) => {
    for (const ownerId of ownerIds) {
      const row = await ctx.db.query("flagBoardRanks").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique();
      if (row) await ctx.db.delete(row._id);
    }
  },
});

/** Each task's solve count and first blood, the earliest solver with a name, from every solve (#626). */
export function taskStats(solves: readonly BoardSolve[], names: ReadonlyMap<string, string | null>) {
  const tasks = new Map<Id<"assignments">, { solves: number; firstBlood: { ownerId: string; name: string } | null }>();
  for (const solve of [...solves].sort((a, b) => a.solvedAt - b.solvedAt)) {
    const row = tasks.get(solve.assignmentId) ?? { solves: 0, firstBlood: null };
    row.solves++;
    const name = names.get(solve.ownerId);
    if (!row.firstBlood && name) row.firstBlood = { ownerId: solve.ownerId, name };
    tasks.set(solve.assignmentId, row);
  }
  return tasks;
}

const taskStatsRow = v.object({ assignmentId: v.id("assignments"), solves: v.number(), firstBlood: v.union(v.null(), v.object({ ownerId: v.string(), name: v.string() })) });

/** Tasks' stored rows, each written only when it changed, so a task page reruns only when its numbers move. */
export const saveTaskStats = internalMutation({
  args: { rows: v.array(taskStatsRow) },
  handler: async (ctx, { rows }) => {
    for (const next of rows) {
      const row = await ctx.db.query("flagTaskStats").withIndex("by_assignment", (q) => q.eq("assignmentId", next.assignmentId)).unique();
      if (!row) await ctx.db.insert("flagTaskStats", next);
      else if (row.solves !== next.solves || JSON.stringify(row.firstBlood) !== JSON.stringify(next.firstBlood)) await ctx.db.patch(row._id, next);
    }
  },
});

export const taskStatsPage = internalQuery({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const page = await ctx.db.query("flagTaskStats").paginate(paginationOpts);
    return { ...page, page: page.page.map((row) => row.assignmentId) };
  },
});

export const removeTaskStats = internalMutation({
  args: { assignmentIds: v.array(v.id("assignments")) },
  handler: async (ctx, { assignmentIds }) => {
    for (const assignmentId of assignmentIds) {
      const row = await ctx.db.query("flagTaskStats").withIndex("by_assignment", (q) => q.eq("assignmentId", assignmentId)).unique();
      if (row) await ctx.db.delete(row._id);
    }
  },
});

/**
 * Rebuilds the stored Challenge board (#624): every solve and each solver's name, read in pages so no single function
 * nears its limits, ranked by `rankSolves`, then only the rows that changed are written, members no longer ranked are
 * removed, and the counts are saved. The same pass stores each task's solve count and first blood (#626). Runs
 * BOARD_REFRESH_MS after a solve, an account deletion or a deactivation, and from a daily cron (03:00 WIB) as a backstop
 * that also picks up renamed members. Not more often: each run reads every solve and solver, and on Convex Cloud those
 * reads are billed database I/O.
 */
const boardRebuild = {
  args: {},
  handler: async (ctx: ActionCtx) => {
    await ctx.runMutation(internal.flags.startBoardRebuild, {});
    const solves: BoardSolve[] = [];
    for (let cursor: string | null = null, done = false; !done;) {
      const page: { page: BoardSolve[]; isDone: boolean; continueCursor: string } = await ctx.runQuery(internal.flags.solvesPage, { paginationOpts: { cursor, numItems: BOARD_PAGE } });
      solves.push(...page.page); done = page.isDone; cursor = page.continueCursor;
    }
    const owners = [...new Set(solves.map((solve) => solve.ownerId))];
    const names = new Map<string, string | null>();
    for (let i = 0; i < owners.length; i += BOARD_PAGE) {
      for (const { ownerId, name } of await ctx.runQuery(internal.flags.solverNames, { ownerIds: owners.slice(i, i + BOARD_PAGE) })) names.set(ownerId, name);
    }
    const { ranked, solves: count } = rankSolves(solves, names);
    const tasks = taskStats(solves, names);
    const taskIds = [...tasks.keys()];
    for (let i = 0; i < taskIds.length; i += BOARD_PAGE) {
      await ctx.runMutation(internal.flags.saveTaskStats, { rows: taskIds.slice(i, i + BOARD_PAGE).map((assignmentId) => ({ assignmentId, ...tasks.get(assignmentId)! })) });
    }
    const goneTasks: Id<"assignments">[] = [];
    for (let cursor: string | null = null, done = false; !done;) {
      const page: { page: Id<"assignments">[]; isDone: boolean; continueCursor: string } = await ctx.runQuery(internal.flags.taskStatsPage, { paginationOpts: { cursor, numItems: BOARD_PAGE } });
      goneTasks.push(...page.page.filter((id) => !tasks.has(id))); done = page.isDone; cursor = page.continueCursor;
    }
    if (goneTasks.length) await ctx.runMutation(internal.flags.removeTaskStats, { assignmentIds: goneTasks });
    for (let i = 0; i < ranked.length; i += BOARD_PAGE) await ctx.runMutation(internal.flags.saveBoardRanks, { ranks: ranked.slice(i, i + BOARD_PAGE) });
    const kept = new Set(ranked.map((row) => row.ownerId));
    const stale: string[] = [];
    for (let cursor: string | null = null, done = false; !done;) {
      const page: { page: string[]; isDone: boolean; continueCursor: string } = await ctx.runQuery(internal.flags.rankOwnersPage, { paginationOpts: { cursor, numItems: BOARD_PAGE } });
      stale.push(...page.page.filter((ownerId) => !kept.has(ownerId))); done = page.isDone; cursor = page.continueCursor;
    }
    for (let i = 0; i < stale.length; i += BOARD_PAGE) await ctx.runMutation(internal.flags.removeBoardRanks, { ownerIds: stale.slice(i, i + BOARD_PAGE) });
    // Last, so the first build's counts appear only once its rows exist: until then members get the board ranked live.
    await ctx.runMutation(internal.flags.saveBoardCounts, { players: ranked.length, solves: count });
  },
};
export const rebuildBoard = internalAction(boardRebuild);
export const scheduledRebuildBoard = internalAction({ args: {}, handler: scheduled(boardRebuild.handler) });

/**
 * For `assignments.review`: one page of a flag task's solves in order (who, when, points, place) with each solver's wrong
 * tries (#685), searchable by name through the profiles' search index; `solved` counts every solve, and `wrong` and
 * `wrongMembers` the task's wrong tries. Profiles are read for the page only.
 */
export const solves = query({
  args: { id: v.id("assignments"), search: v.string(), page: v.number(), pageSize: v.number() },
  handler: async (ctx, { id, search, page, pageSize }) => {
    await requirePermission(ctx, "assignments.review");
    const assignment = await ctx.db.get(id);
    if (!assignment || assignment.kind !== "flag") return null;
    const [all, attempts] = await Promise.all([
      solvesOf(ctx, id),
      ctx.db.query("flagAttempts").withIndex("by_assignment_owner", (q) => q.eq("assignmentId", id)).collect(),
    ]);
    const wrong = new Map(attempts.map((row) => [row.ownerId, row.wrong]));
    const term = search.trim().slice(0, 80);
    const named = term ? new Set((await ctx.db.query("memberProfiles").withSearchIndex("search_name", (q) => q.search("fullName", term)).take(256)).map((profile) => profile.ownerId)) : null;
    const matching = all.map((solve, index) => ({ solve, order: index + 1 })).filter(({ solve }) => !named || named.has(solve.ownerId));
    const slice = pageSlice(matching.length, page, pageSize);
    return {
      rows: await Promise.all(matching.slice(slice.start, slice.end).map(async ({ solve, order }) => {
        const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", solve.ownerId)).unique();
        return { order, name: profile?.fullName ?? "Member", inactive: Boolean(profile?.deactivatedAt), solvedAt: solve.solvedAt, points: solve.points, wrong: wrong.get(solve.ownerId) ?? 0 };
      })),
      total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
      solved: all.length, wrong: attempts.reduce((sum, row) => sum + row.wrong, 0), wrongMembers: attempts.length,
    };
  },
});

/** Account deletion: the member's solves and wrong-try counts. Others keep their points; first blood passes to the next solver. */
export async function deleteFlagRows(ctx: MutationCtx, ownerId: string) {
  const counts = { flagSolves: 0, flagAttempts: 0 };
  for (const row of await ctx.db.query("flagSolves").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect()) { await ctx.db.delete(row._id); counts.flagSolves++; }
  for (const row of await ctx.db.query("flagAttempts").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect()) { await ctx.db.delete(row._id); counts.flagAttempts++; }
  if (counts.flagSolves > 0) await requestBoardRebuild(ctx);
  return counts;
}
