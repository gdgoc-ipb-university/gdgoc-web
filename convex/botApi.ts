import { v } from "convex/values";
import { httpAction, internalMutation, internalQuery, type ActionCtx, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { byStatusDue } from "./assignments";
import { readOprec } from "./memberOprec";
import { roleFactsOf } from "./discordRoles";
import { enrolledRoles } from "./cohorts";
import { solveOf } from "./flags";
import type { Doc, Id } from "./_generated/dataModel";
import { assignmentPath, inAudience, isLate, isStaleReview } from "../src/lib/assignment";
import { inCohortRoles } from "../src/lib/cohort";
import { trackName } from "../src/lib/league-team";
import {
  bearerKey, botRateLimit, changesOverlapMs, eventContent, eventView, keyMatches, parseSince, programEvents, programViews, requestsAvailable, siteLinks,
  type SiteLinks,
} from "../src/lib/bot-api";
import { leagueCache, leagueCategoryGuide, leagueGuide } from "../src/lib/bot-league";

// The chapter bot's read-only API (#259, docs/BOT_API.md): GET /bot/v1/<endpoint> with `Authorization: Bearer
// <BOT_READ_KEY>`. Responses are built field by field; nothing here returns a submission or a flag, and a member only
// to a look-up by their own linked Discord ID, never in a list.

export const prefix = "/bot/v1/";

type EventView = ReturnType<typeof eventView>;
type TaskView = ReturnType<typeof taskView>;

const links = () => siteLinks({ SITE_URL: process.env.SITE_URL, LEAGUE_URL: process.env.LEAGUE_URL });

/**
 * Records when each program event was first served as it is now. On an empty table the events count as old (0), so
 * the first request after this ships announces nothing; later releases that add or move an event get the time.
 */
async function recordEventVersions(ctx: MutationCtx, now: number) {
  const rows = await ctx.db.query("botEventVersions").collect();
  const stored = new Map(rows.map((row) => [row.eventId, row]));
  for (const event of programEvents()) {
    const content = eventContent(event), row = stored.get(event.id);
    if (!row) await ctx.db.insert("botEventVersions", { eventId: event.id, content, updatedAt: rows.length ? now : 0 });
    else if (row.content !== content) await ctx.db.patch(row._id, { content, updatedAt: now });
  }
}

/**
 * Takes one request from the key's bucket, or says how long until the next one when it is empty. An admitted request
 * also records the program events, before any endpoint reads them.
 */
export const admit = internalMutation({
  args: {},
  handler: async (ctx): Promise<{ retryAfterMs: number | null }> => {
    const now = Date.now();
    const bucket = await ctx.db.query("botRequests").first();
    const available = requestsAvailable(bucket, now);
    if (available < 1) return { retryAfterMs: Math.ceil((1 - available) * botRateLimit.refillMs) };
    if (bucket) await ctx.db.patch(bucket._id, { tokens: available - 1, tokensAt: now });
    else await ctx.db.insert("botRequests", { tokens: available - 1, tokensAt: now });
    await recordEventVersions(ctx, now);
    return { retryAfterMs: null };
  },
});

async function eventViews(ctx: QueryCtx, site: SiteLinks): Promise<EventView[]> {
  const updated = new Map((await ctx.db.query("botEventVersions").collect()).map((row) => [row.eventId, row.updatedAt || null]));
  return programEvents().map((event) => eventView(event, site, updated.get(event.id) ?? null));
}

/** The program events, each with when it was first served as it is now. */
export const events = internalQuery({
  args: {},
  handler: async (ctx): Promise<EventView[]> => eventViews(ctx, links()),
});

function cohortView(cohort: Doc<"cohorts">) {
  return {
    id: cohort._id, slug: cohort.slug, name: cohort.name, status: cohort.status,
    roles: cohort.roles.map((role) => ({ key: role.key, name: role.name })),
    // The cohort's Discord channel, once the site creates one (#244).
    discordChannelId: null,
  };
}

/** Every cohort, newest first. */
export const cohorts = internalQuery({
  args: {},
  handler: async (ctx): Promise<ReturnType<typeof cohortView>[]> => (await ctx.db.query("cohorts").order("desc").collect()).map(cohortView),
});

/**
 * Whether members can see the task on the site: published (late work is accepted until staff close it), and either for
 * a cohort, whose participants see it, or for community tags that include Member. Drafts, closed tasks, Core Team or
 * BoD only tasks, and tasks from before audiences (Core Team) are left out.
 */
function shownToMembers(task: Doc<"assignments">) {
  return task.status === "published" && (task.cohortId !== undefined || inAudience(task, "member"));
}

function taskView(task: Doc<"assignments">, cohort: Doc<"cohorts"> | null, site: SiteLinks) {
  return {
    id: task._id, title: task.title, kind: task.kind === "flag" ? "flag" as const : "regular" as const,
    // `roles` are the cohort role keys the task is for; empty means every role.
    cohort: cohort && { id: cohort._id, name: cohort.name, roles: [...(task.cohortRoles ?? [])] },
    // Both null for a task without a deadline (#276).
    dueAt: task.dueAt ?? null, dueAtIso: task.dueAt === undefined ? null : new Date(task.dueAt).toISOString(), url: site.page(assignmentPath(task)),
    publishedAt: task.publishedAt ?? null, updatedAt: task.updatedAt,
  };
}

/**
 * Open tasks members can see, soonest deadline first, then those without one (#276). A task whose cohort is gone reaches
 * no one and is left out.
 */
async function openTasks(ctx: QueryCtx, site: SiteLinks) {
  const rows = await byStatusDue(ctx, "published", "asc", 200);
  const cohorts = new Map<Id<"cohorts">, Doc<"cohorts"> | null>();
  const views: TaskView[] = [];
  for (const task of rows.filter(shownToMembers)) {
    let cohort: Doc<"cohorts"> | null = null;
    if (task.cohortId) {
      if (!cohorts.has(task.cohortId)) cohorts.set(task.cohortId, await ctx.db.get(task.cohortId));
      cohort = cohorts.get(task.cohortId)!;
      if (!cohort) continue;
    }
    views.push(taskView(task, cohort, site));
  }
  return views;
}

export const tasks = internalQuery({
  args: {},
  handler: async (ctx): Promise<TaskView[]> => openTasks(ctx, links()),
});

/**
 * Open tasks and program events created or changed after `since`. Only tasks that are open now come, so a task closed
 * since then is simply absent; `/tasks` is the whole list.
 */
export const changes = internalQuery({
  args: { since: v.number() },
  handler: async (ctx, { since }): Promise<{ since: number; next: number; tasks: TaskView[]; events: EventView[]; serverTime: number }> => {
    const site = links(), now = Date.now();
    return {
      since, next: Math.max(since, now - changesOverlapMs),
      tasks: (await openTasks(ctx, site)).filter((task) => task.updatedAt > since),
      events: (await eventViews(ctx, site)).filter((event) => event.updatedAt !== null && event.updatedAt > since),
      serverTime: now,
    };
  },
});

/**
 * The member oprec (#464): whether new members can sign up, the owners' message beside it ("" for none), when it last
 * changed (null before the first change: closed since the release), and the page that explains how to join.
 */
export const memberOprec = internalQuery({
  args: {},
  handler: async (ctx): Promise<{ open: boolean; message: string; updatedAt: number | null; url: string }> => {
    const oprec = await readOprec(ctx);
    return { open: oprec.open, message: oprec.message ?? "", updatedAt: oprec.updatedAt, url: links().page("/bergabung") };
  },
});

/** A Discord user ID (a snowflake), as Gogo sends it in a look-up. */
const discordIdPattern = /^\d{17,20}$/;
const notLinked = { linked: false, member: false, league: null } as const;

/**
 * Gogo's "Cek status" in #verifikasi (#630, gdgoc-bot#203): for the account linked to this Discord ID, whether it is a
 * chapter member (active and onboarded, the accounts that get Verified) and its team's category this season, or null.
 * An ID nobody linked, a deactivated account and one that is gone all get the same `notLinked`, so the answer never
 * tells them apart.
 */
export const discordStatus = internalQuery({
  args: { discordId: v.string() },
  handler: async (ctx, { discordId }) => {
    const link = await ctx.db.query("discordLinks").withIndex("by_discord", (q) => q.eq("discordId", discordId)).unique();
    const facts = link && await roleFactsOf(ctx, link.ownerId);
    if (!facts?.active) return notLinked;
    return {
      linked: true, member: facts.onboarded,
      league: facts.leagueTrack ? { category: facts.leagueTrack, categoryName: trackName(facts.leagueTrack) } : null,
    };
  },
});

/**
 * Whether a member sees the published task on the site as a member, as `assignments.reaches` decides for the role
 * "member": a cohort task for one of their active roles in it, or a task for their community tag, so a Core Team
 * member's own list includes Core Team tasks. Staff see every task on the site, but this is the member's own list.
 */
function reachesMember(task: Doc<"assignments">, memberType: string | undefined, enrolled: Map<Id<"cohorts">, string>) {
  if (task.status !== "published") return false;
  if (task.cohortId) { const role = enrolled.get(task.cohortId); return role !== undefined && inCohortRoles(task, role); }
  return inAudience(task, memberType);
}

/**
 * A linked member's own data for Gogo (#450, gdgoc-bot#149): their name and active cohorts, which Gogo may use in
 * channels, and the open tasks they can see with their own progress, which it may use only in a DM with them. Never a
 * score or feedback. Null, the same for each, for an ID nobody linked, a deactivated or deleted account, and a linked
 * account that hasn't finished onboarding.
 */
export const discordMember = internalQuery({
  args: { discordId: v.string() },
  handler: async (ctx, { discordId }) => {
    const link = await ctx.db.query("discordLinks").withIndex("by_discord", (q) => q.eq("discordId", discordId)).unique();
    const facts = link && await roleFactsOf(ctx, link.ownerId);
    const profile = link && facts?.active && facts.onboarded ? await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", link.ownerId)).unique() : null;
    if (!link || !profile) return null;
    const ownerId = link.ownerId, site = links();
    const enrolled = await enrolledRoles(ctx, ownerId);
    const cohortDocs = new Map<Id<"cohorts">, Doc<"cohorts"> | null>();
    const cohortOf = async (id: Id<"cohorts">) => {
      if (!cohortDocs.has(id)) cohortDocs.set(id, await ctx.db.get(id));
      return cohortDocs.get(id)!;
    };
    const cohorts = [];
    for (const [cohortId, key] of enrolled) {
      const cohort = await cohortOf(cohortId);
      if (cohort) cohorts.push({ id: cohort._id, name: cohort.name, role: { key, name: cohort.roles.find((role) => role.key === key)?.name ?? key } });
    }
    const tasks = [];
    for (const task of (await byStatusDue(ctx, "published", "asc", 200)).filter((item) => reachesMember(item, profile.memberType, enrolled))) {
      const cohort = task.cohortId ? await cohortOf(task.cohortId) : null;
      if (task.cohortId && !cohort) continue;
      const mine = await ctx.db.query("assignmentSubmissions").withIndex("by_assignment_owner", (q) => q.eq("assignmentId", task._id).eq("ownerId", ownerId)).unique();
      // A solved flag task counts as handed in and graded, at its solve time.
      const solve = task.kind === "flag" ? await solveOf(ctx, task._id, ownerId) : null;
      const submittedAt = mine?.submittedAt ?? solve?.solvedAt ?? null;
      tasks.push({
        ...taskView(task, cohort, site),
        progress: {
          submittedAt, late: submittedAt !== null && isLate(submittedAt, task.dueAt),
          reviewed: solve ? true : Boolean(mine?.reviewedAt) && !isStaleReview(mine!), revisionRequested: Boolean(mine?.revisionRequestedAt),
        },
      });
    }
    return { name: profile.fullName, cohorts, tasks };
  },
});

/** Lists change rarely; a minute's caching spares the bucket. Errors and changes are not cached. */
const listCache = "private, max-age=60";

export function reply(status: number, body: object, cache = "no-store", headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache, ...headers } });
}

/**
 * The read key's checks, for every read route and the memory search (gogoMemory.ts). With no BOT_READ_KEY on the
 * deployment the answer is 503; a missing or wrong key gets 401, the same either way; an empty bucket 429. Null lets the
 * request through, so unknown paths say nothing without the key.
 */
export async function admitRead(ctx: ActionCtx, request: Request): Promise<Response | null> {
  const expected = process.env.BOT_READ_KEY?.trim();
  if (!expected) return reply(503, { error: "unavailable" });
  if (!(await keyMatches(bearerKey(request.headers.get("Authorization")), expected))) {
    return reply(401, { error: "unauthorized" }, "no-store", { "WWW-Authenticate": "Bearer" });
  }
  const { retryAfterMs } = await ctx.runMutation(internal.botApi.admit, {});
  if (retryAfterMs !== null) return reply(429, { error: "rate_limited" }, "no-store", { "Retry-After": String(Math.ceil(retryAfterMs / 1000)) });
  return null;
}

/** Every read route, behind `admitRead`. */
export const read = httpAction(async (ctx, request) => {
  const refused = await admitRead(ctx, request);
  if (refused) return refused;

  const url = new URL(request.url);
  const serverTime = Date.now();
  const path = url.pathname.slice(prefix.length);
  // Look-ups by Discord ID: /discord/<id>/status (#630) and /discord/<id>/member (#450).
  const lookUp = /^discord\/([^/]+)\/(status|member)$/.exec(path);
  if (lookUp) {
    const [, discordId, kind] = lookUp;
    if (!discordIdPattern.test(discordId)) return reply(400, { error: "bad_request", message: "discordId must be a Discord user ID" });
    if (kind === "member") return reply(200, { member: await ctx.runQuery(internal.botApi.discordMember, { discordId }), serverTime });
    return reply(200, { status: await ctx.runQuery(internal.botApi.discordStatus, { discordId }), serverTime });
  }
  // Tech League's guidebooks, fees and FAQ (#674), from the site's own files: no database.
  const category = /^league\/categories\/([^/]+)$/.exec(path);
  if (category) {
    const guide = leagueCategoryGuide(category[1], links());
    return guide ? reply(200, { category: guide, serverTime }, leagueCache) : reply(404, { error: "not_found" });
  }
  switch (path) {
    case "programs": return reply(200, { programs: programViews(links()), serverTime }, listCache);
    case "events": return reply(200, { events: await ctx.runQuery(internal.botApi.events, {}), serverTime }, listCache);
    case "tasks": return reply(200, { tasks: await ctx.runQuery(internal.botApi.tasks, {}), serverTime }, listCache);
    case "cohorts": return reply(200, { cohorts: await ctx.runQuery(internal.botApi.cohorts, {}), serverTime }, listCache);
    case "league": return reply(200, { league: leagueGuide(links()), serverTime }, leagueCache);
    case "member-oprec": return reply(200, { memberOprec: await ctx.runQuery(internal.botApi.memberOprec, {}), serverTime }, listCache);
    case "changes": {
      const since = parseSince(url.searchParams.get("since"));
      if (since === null) return reply(400, { error: "bad_request", message: "since must be epoch milliseconds" });
      return reply(200, await ctx.runQuery(internal.botApi.changes, { since }));
    }
    default: return reply(404, { error: "not_found" });
  }
});
