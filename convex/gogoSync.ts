import { v } from "convex/values";
import { httpAction, internalMutation, internalQuery, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { reply } from "./botApi";
import { parseActivityPush, parseChannelPush, parseFactPush, parseImport, parseTeacherPush, type Parsed } from "../src/lib/gogo-sync";
import { factView, gogoState, liveFacts, type FactView } from "./gogoStore";
import { bearerKey, botRateLimit, keyMatches, parseSince, requestsAvailable } from "../src/lib/bot-api";

// Gogo's sync API (#401, docs/GOGO.md): /bot/v1/gogo/<endpoint> with `Authorization: Bearer <BOT_SYNC_KEY>`, a key apart
// from the read API's. Responses are built field by field; nothing here carries a member's note or a message.

export const prefix = "/bot/v1/gogo/";
/** The largest body a push may send. */
export const maxBody = 256 * 1024;
/** Changes one pull returns at most. */
export const pageSize = 500;

/** The shortest sync key the site accepts. */
export const minKeyLength = 32;

/**
 * Takes one request from the sync key's bucket, or says how long to wait. An admitted request gets the store's id, made
 * on the first call: a random name, so a bot pointed at another deployment or a restored backup can tell.
 */
export const admit = internalMutation({
  args: {},
  handler: async (ctx): Promise<{ retryAfterMs: number; storeId: null } | { retryAfterMs: null; storeId: string }> => {
    const now = Date.now();
    const bucket = await ctx.db.query("gogoRequests").first();
    const available = requestsAvailable(bucket, now);
    if (available < 1) return { retryAfterMs: Math.ceil((1 - available) * botRateLimit.refillMs), storeId: null };
    if (bucket) await ctx.db.patch(bucket._id, { tokens: available - 1, tokensAt: now });
    else await ctx.db.insert("gogoRequests", { tokens: available - 1, tokensAt: now });
    const state = await ctx.db.query("gogoState").first();
    if (state?.storeId) return { retryAfterMs: null, storeId: state.storeId };
    const storeId = crypto.randomUUID();
    if (state) await ctx.db.patch(state._id, { storeId });
    else await ctx.db.insert("gogoState", { version: 0, floor: 0, channelsConfigured: false, storeId });
    return { retryAfterMs: null, storeId };
  },
});

/** Records a call the site answered with a 2xx, for "Gogo terakhir tersambung": failing pushes leave it stale. */
export const seen = internalMutation({
  args: {},
  handler: async (ctx) => {
    const bucket = await ctx.db.query("gogoRequests").first();
    if (bucket) await ctx.db.patch(bucket._id, { lastSeenAt: Date.now() });
  },
});

const teacherView = (row: Doc<"gogoTeachers">) => ({ discordId: row.discordId, name: row.name ?? null, allowedAt: row.allowedAt, version: row.version });
const channelView = (row: Doc<"gogoChannels">) => ({
  id: row.channelId, reads: row.reads, chimes: row.chimes, liveliness: row.liveliness, paused: row.paused, pausedUntil: row.pausedUntil ?? null, version: row.version,
});

type Changes = {
  since: number; version: number; more: boolean; reset: boolean;
  facts: FactView[]; deletedFacts: { id: string; ref: string | null; version: number }[];
  teachers: ReturnType<typeof teacherView>[]; removedTeachers: { discordId: string; version: number }[];
  channels: ReturnType<typeof channelView>[]; channelsConfigured: boolean;
};

/**
 * What changed after version `since`, at most `pageSize` changes in version order. A `since` below the floor (a tombstone
 * newer than it was purged), or ahead of the counter (a restored backup, another deployment), gets the whole live set
 * instead, so the bot starts over rather than missing changes.
 */
export const changes = internalQuery({
  args: { since: v.number() },
  handler: async (ctx, { since }): Promise<Changes> => {
    const state = await gogoState(ctx);
    if (since < state.floor || since > state.version) {
      return {
        since, version: state.version, more: false, reset: true,
        facts: (await liveFacts(ctx)).map(factView), deletedFacts: [],
        teachers: (await ctx.db.query("gogoTeachers").withIndex("by_removed", (q) => q.eq("removedAt", undefined)).collect()).map(teacherView), removedTeachers: [],
        channels: (await ctx.db.query("gogoChannels").collect()).map(channelView), channelsConfigured: state.channelsConfigured,
      };
    }
    const [facts, teachers, channels] = await Promise.all([
      ctx.db.query("gogoFacts").withIndex("by_version", (q) => q.gt("version", since)).take(pageSize + 1),
      ctx.db.query("gogoTeachers").withIndex("by_version", (q) => q.gt("version", since)).take(pageSize + 1),
      ctx.db.query("gogoChannels").withIndex("by_version", (q) => q.gt("version", since)).take(pageSize + 1),
    ]);
    // Versions are unique across the three tables. Each fetched its lowest pageSize + 1, so every row up to the page's
    // last version is among them.
    const versions = [...facts, ...teachers, ...channels].map((row) => row.version).sort((a, b) => a - b);
    const more = versions.length > pageSize;
    const version = more ? versions[pageSize - 1] : state.version;
    const within = <R extends { version: number }>(rows: R[]) => rows.filter((row) => row.version <= version);
    return {
      since, version, more, reset: false,
      facts: within(facts).filter((row) => row.deletedAt === undefined).map(factView),
      deletedFacts: within(facts).filter((row) => row.deletedAt !== undefined).map((row) => ({ id: row._id as string, ref: row.ref ?? null, version: row.version })),
      teachers: within(teachers).filter((row) => row.removedAt === undefined).map(teacherView),
      removedTeachers: within(teachers).filter((row) => row.removedAt !== undefined).map((row) => ({ discordId: row.discordId, version: row.version })),
      channels: within(channels).map(channelView), channelsConfigured: state.channelsConfigured,
    };
  },
});

/** A push endpoint: checks the parsed body, then applies it in one mutation, and says what to answer. */
type Answer = { status: number; body: object };
type Push = (ctx: ActionCtx, body: unknown) => Promise<Answer>;
/** A push that parses its body into a whole request or a 400, and answers with what the mutation returns. */
function push<T>(parse: (body: unknown) => Parsed<T>, apply: (ctx: ActionCtx, value: T) => Promise<object>): Push {
  return async (ctx, body) => {
    const parsed = parse(body);
    if (!parsed.ok) return { status: 400, body: { error: "bad_request", message: parsed.message } };
    return { status: 200, body: await apply(ctx, parsed.value) };
  };
}

/** The push endpoints, by path. */
const pushes: Record<string, Push> = {
  facts: push(parseFactPush, (ctx, changes) => ctx.runMutation(internal.gogoPush.facts, { changes })),
  teachers: push(parseTeacherPush, (ctx, changes) => ctx.runMutation(internal.gogoPush.teachers, { changes })),
  channels: push(parseChannelPush, (ctx, channels) => ctx.runMutation(internal.gogoPush.channels, { channels })),
  activity: push((body) => parseActivityPush(body, Date.now()), (ctx, { days, skipped }) => ctx.runMutation(internal.gogoPush.activity, { days, skipped })),
  import: async (ctx, body) => {
    const parsed = parseImport(body);
    if (!parsed.ok) return bad(parsed.message);
    const result = await ctx.runMutation(internal.gogoPush.importAll, { body: parsed.value });
    if (!result.imported) return { status: 409, body: { error: "already_imported", facts: result.facts } };
    return { status: 200, body: { facts: result.facts, teachers: result.teachers } };
  },
};

/**
 * Every sync route. Without a usable BOT_SYNC_KEY (set, at least 32 characters, not the read key) every route answers
 * 503; a missing or wrong key gets 401, the same either way; an empty bucket 429. Only then is the path looked at, then
 * the body's size and shape. Every 200 carries the store's id and the server's clock, and a 2xx counts as Gogo seen.
 */
export const sync = httpAction(async (ctx, request) => {
  const expected = process.env.BOT_SYNC_KEY?.trim();
  if (!expected || expected.length < minKeyLength || expected === process.env.BOT_READ_KEY?.trim()) return reply(503, { error: "unavailable" });
  if (!(await keyMatches(bearerKey(request.headers.get("Authorization")), expected))) {
    return reply(401, { error: "unauthorized" }, "no-store", { "WWW-Authenticate": "Bearer" });
  }
  const admitted = await ctx.runMutation(internal.gogoSync.admit, {});
  if (admitted.retryAfterMs !== null) return reply(429, { error: "rate_limited" }, "no-store", { "Retry-After": String(Math.ceil(admitted.retryAfterMs / 1000)) });
  const { status, body } = await route(ctx, request);
  if (status >= 200 && status < 300) await ctx.runMutation(internal.gogoSync.seen, {});
  return reply(status, status === 200 ? { ...body, storeId: admitted.storeId, serverTime: Date.now() } : body);
});

const bad = (message: string): Answer => ({ status: 400, body: { error: "bad_request", message } });

/** The answer for an admitted request: the pull, or a push whose body is checked for size and JSON first. */
async function route(ctx: ActionCtx, request: Request): Promise<Answer> {
  const url = new URL(request.url), path = url.pathname.slice(prefix.length);
  if (request.method === "GET" && path === "changes") {
    const since = parseSince(url.searchParams.get("since"));
    if (since === null) return bad("since must be a version, a whole number from 0");
    return { status: 200, body: await ctx.runQuery(internal.gogoSync.changes, { since }) };
  }
  const push = request.method === "POST" ? pushes[path] : undefined;
  if (!push) return { status: 404, body: { error: "not_found" } };
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > maxBody) return { status: 413, body: { error: "too_large" } };
  let body: unknown;
  try { body = JSON.parse(new TextDecoder().decode(bytes)); } catch { return bad("the body must be JSON"); }
  return push(ctx, body);
}
