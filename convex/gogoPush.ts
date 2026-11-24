import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { audit, deleteFact, factView, gogoState, insertFact, liveFacts, nextVersion, patchState, updateFact, type FactView, type GogoVia } from "./gogoStore";
import { checkFact, FACT_LIMIT, type FactRefusal } from "../src/lib/gogo";
import type { ActivityDay, By, ChannelReport, FactChange, FactName, ImportBody, TeacherChange } from "../src/lib/gogo-sync";

// What the bot pushes to Gogo's sync API (#401, docs/GOGO.md), applied in order in one transaction per request. The
// bodies were parsed by src/lib/gogo-sync.ts, so the arguments are typed here rather than validated again.

/** Where a change came from, for the audit trail: a learned fact names no one. */
function source(by: By): { via: GogoVia; discordId?: string } {
  if (by.kind === "chat" || by.kind === "gogo") return { via: by.kind };
  return { via: "discord", discordId: by.discordId! };
}

type Named = { id?: string; ref?: string };
export type FactResult =
  | { status: "created"; ref: string; id: string; version: number }
  | ({ status: "updated" | "deleted"; id: string; version: number } & Named)
  | ({ status: "touched"; id: string } & Named)
  | ({ status: "conflict"; id: string; fact: FactView } & Named)
  | ({ status: "gone" } & Named)
  | ({ status: "rejected"; reason: FactRefusal | "full" | "not_allowed"; fact?: FactView } & Named);

/** What one request has done so far: how many facts live, which it wrote (its own versions), and who teaches. */
type Batch = { live: number; written: Set<string>; teachers: Map<string, boolean> };

/** The fact a change names, by site id or by the bot's ref, deleted or not. */
async function named(ctx: MutationCtx, name: FactName) {
  if (name.ref !== undefined) return ctx.db.query("gogoFacts").withIndex("by_ref", (q) => q.eq("ref", name.ref)).first();
  const id = ctx.db.normalizeId("gogoFacts", name.id);
  return id && await ctx.db.get(id);
}

async function isTeacher(ctx: MutationCtx, batch: Batch, discordId: string) {
  if (!batch.teachers.has(discordId)) {
    const row = await ctx.db.query("gogoTeachers").withIndex("by_discord", (q) => q.eq("discordId", discordId)).first();
    batch.teachers.set(discordId, Boolean(row && row.removedAt === undefined));
  }
  return batch.teachers.get(discordId)!;
}

type Shape = { kind: string; source: string; teacherId?: string | null; triggers: readonly string[]; pinned: boolean };
const memberFact = (fact: Shape) => fact.kind === "fact" && fact.source === "member" && !fact.pinned && !fact.teacherId && !fact.triggers.length;

/**
 * Whether `by` may make this change, whatever the bot says of itself: the chat only learns, changes and forgets unpinned
 * members' facts; Gogo only deletes, an expired unpinned fact or, to make room, an unpinned member's fact; a teacher only
 * their own trusted rules, while allowed; staff anything.
 */
async function permitted(ctx: MutationCtx, batch: Batch, by: By, before: Shape | null, after: Shape | null, reason?: string) {
  if (by.kind === "staff") return true;
  if (by.kind === "chat") return (!before || memberFact(before)) && (!after || memberFact(after));
  if (by.kind === "gogo") return !after && before !== null && !before.pinned && (reason === "expired" || (reason === "full" && memberFact(before)));
  const own = (fact: Shape) => fact.kind === "rule" && fact.source === "trusted" && fact.teacherId === by.discordId;
  return (await isTeacher(ctx, batch, by.discordId!)) && (!before || own(before)) && (!after || own(after));
}

/**
 * Creates a fact the bot kept, unless its ref was seen: a retry gets the same id. Shared with the import, whose facts the
 * bot already had, so they're only checked, and logged as Gogo's.
 */
export async function createFromBot(ctx: MutationCtx, change: Extract<FactChange, { op: "create" }>, batch: Batch, imported = false): Promise<FactResult> {
  const seen = await ctx.db.query("gogoFacts").withIndex("by_ref", (q) => q.eq("ref", change.ref)).first();
  if (seen && seen.deletedAt !== undefined) return { status: "gone", ref: change.ref, id: seen._id };
  if (seen) {
    // A retry of a create the site already applied: the fact is the bot's own for the rest of this push.
    batch.written.add(seen._id);
    return { status: "created", ref: change.ref, id: seen._id, version: seen.version };
  }
  if (!imported && !(await permitted(ctx, batch, change.by, null, change.fact))) return { status: "rejected", ref: change.ref, reason: "not_allowed" };
  const checked = checkFact(change.fact);
  if (!checked.ok) return { status: "rejected", ref: change.ref, reason: checked.why };
  if (batch.live >= FACT_LIMIT) return { status: "rejected", ref: change.ref, reason: "full" };
  const { pinned, createdAt, lastUsedAt } = change.fact;
  const { id, version } = await insertFact(ctx, checked.fact, { pinned, createdAt, lastUsedAt: Math.max(createdAt, lastUsedAt), ref: change.ref });
  batch.live++;
  batch.written.add(id);
  await audit(ctx, { ...source(change.by), action: "factAdded", target: id, detail: pinned ? `${checked.fact.kind},pinned` : checked.fact.kind });
  return { status: "created", ref: change.ref, id, version };
}

/**
 * A change the bot made to a fact it had at `baseVersion`. Staff's change on the site since then wins, but a version this
 * same request wrote is the bot's own. A refused change gets the site's copy back.
 */
async function changeFromBot(ctx: MutationCtx, change: Extract<FactChange, { op: "update" | "delete" }>, row: Doc<"gogoFacts">, batch: Batch): Promise<FactResult> {
  const name = change.ref !== undefined ? { ref: change.ref } : {};
  if (row.version > change.baseVersion && !batch.written.has(row._id)) return { status: "conflict", id: row._id, ...name, fact: factView(row) };
  const after = change.op === "update" ? change.fact : null;
  if (!(await permitted(ctx, batch, change.by, row, after, change.op === "delete" ? change.reason : undefined))) {
    return { status: "rejected", id: row._id, ...name, reason: "not_allowed", fact: factView(row) };
  }
  batch.written.add(row._id);
  if (change.op === "delete") {
    const version = await deleteFact(ctx, row, Date.now());
    batch.live--;
    await audit(ctx, { ...source(change.by), action: "factDeleted", target: row._id, detail: change.reason });
    return { status: "deleted", id: row._id, ...name, version };
  }
  const checked = checkFact(change.fact);
  if (!checked.ok) return { status: "rejected", id: row._id, ...name, reason: checked.why, fact: factView(row) };
  const result = await updateFact(ctx, row, checked.fact, change.fact.pinned);
  if (!result) return { status: "updated", id: row._id, ...name, version: row.version };
  const action = result.changed === "pinned" ? (change.fact.pinned ? "factPinned" : "factUnpinned") : "factEdited";
  await audit(ctx, { ...source(change.by), action, target: row._id, ...(action === "factEdited" ? { detail: result.changed } : {}) });
  return { status: "updated", id: row._id, ...name, version: result.version };
}

export const newBatch = async (ctx: MutationCtx): Promise<Batch> => ({ live: (await liveFacts(ctx)).length, written: new Set(), teachers: new Map() });

/** The answer has no cursor: a bot that took one would skip staff changes made meanwhile. */
export const facts = internalMutation({
  args: { changes: v.any() },
  handler: async (ctx, args): Promise<{ results: FactResult[] }> => {
    const batch = await newBatch(ctx);
    const results: FactResult[] = [];
    for (const change of args.changes as FactChange[]) {
      if (change.op === "create") { results.push(await createFromBot(ctx, change, batch)); continue; }
      const asNamed: Named = change.ref !== undefined ? { ref: change.ref } : { id: change.id };
      const row = await named(ctx, change);
      if (!row || row.deletedAt !== undefined) results.push({ status: "gone", ...asNamed, ...(row ? { id: row._id } : {}) });
      else if (change.op === "touch") {
        // Only forward, and without a version: the bot needn't pull its own touches back.
        if (change.lastUsedAt > row.lastUsedAt) await ctx.db.patch(row._id, { lastUsedAt: change.lastUsedAt });
        results.push({ status: "touched", ...asNamed, id: row._id });
      } else results.push(await changeFromBot(ctx, change, row, batch));
    }
    return { results };
  },
});

export type TeacherResult = { discordId: string; status: "allowed" | "removed" | "unchanged"; version: number } | { discordId: string; status: "conflict"; allowed: boolean; version: number };

/** Allows a teacher an Administrator allowed in Discord, refreshing the name the bot sent; shared with the import. */
export async function allowFromBot(ctx: MutationCtx, discordId: string, name: string | null, admin: string | null, allowedAt = Date.now()): Promise<TeacherResult> {
  const row = await ctx.db.query("gogoTeachers").withIndex("by_discord", (q) => q.eq("discordId", discordId)).first();
  if (row && row.removedAt === undefined) {
    if (name && name !== row.name) await ctx.db.patch(row._id, { name });
    return { discordId, status: "unchanged", version: row.version };
  }
  const version = await nextVersion(ctx), fields = { allowedAt, allowedBy: `discord:${admin ?? ""}`, version, ...(name ? { name } : {}) };
  if (row) await ctx.db.patch(row._id, { ...fields, removedAt: undefined });
  else await ctx.db.insert("gogoTeachers", { discordId, ...fields });
  await audit(ctx, { via: "discord", ...(admin ? { discordId: admin } : {}), action: "teacherAllowed", target: discordId });
  return { discordId, status: "allowed", version };
}

/**
 * Teachers allowed and removed in Discord, from the version the bot last had: an owner's newer change on the page wins and
 * comes back as a conflict. A remove without an Administrator is the bot's sweep of a teacher who left the server.
 */
export const teachers = internalMutation({
  args: { changes: v.any() },
  handler: async (ctx, args): Promise<{ results: TeacherResult[] }> => {
    const results: TeacherResult[] = [];
    for (const change of args.changes as TeacherChange[]) {
      const row = await ctx.db.query("gogoTeachers").withIndex("by_discord", (q) => q.eq("discordId", change.discordId)).first();
      if (row && row.version > change.baseVersion) { results.push({ discordId: change.discordId, status: "conflict", allowed: row.removedAt === undefined, version: row.version }); continue; }
      if (change.op === "allow") { results.push(await allowFromBot(ctx, change.discordId, change.name, change.by)); continue; }
      if (!row || row.removedAt !== undefined) { results.push({ discordId: change.discordId, status: "unchanged", version: row?.version ?? 0 }); continue; }
      const version = await nextVersion(ctx);
      await ctx.db.patch(row._id, { removedAt: Date.now(), version });
      await audit(ctx, change.by ? { via: "discord", discordId: change.by, action: "teacherRemoved", target: change.discordId } : { via: "gogo", action: "teacherRemoved", target: change.discordId, detail: "left" });
      results.push({ discordId: change.discordId, status: "removed", version });
    }
    return { results };
  },
});

/**
 * The server's public channels as Gogo sees them now. New ones read where the environment says while it decides, and
 * not at all once staff's settings do; a channel missing from the list is hidden and keeps its settings. Names and
 * order take no version: the bot sent them.
 */
export const channels = internalMutation({
  args: { channels: v.any() },
  handler: async (ctx, args): Promise<{ known: number }> => {
    const reported = args.channels as ChannelReport[];
    const configured = (await gogoState(ctx)).channelsConfigured, now = Date.now();
    const rows = new Map((await ctx.db.query("gogoChannels").collect()).map((row) => [row.channelId, row]));
    for (const { id, name, category, position, envChat } of reported) {
      const row = rows.get(id), details = { name, category: category ?? undefined, position, envChat, gone: false, goneAt: undefined };
      if (!row) {
        await ctx.db.insert("gogoChannels", { channelId: id, ...details, reads: !configured && envChat, chimes: true, liveliness: "normal", paused: false, version: await nextVersion(ctx), updatedAt: now });
      } else await ctx.db.patch(row._id, { ...details, ...(configured ? {} : { reads: envChat }) });
    }
    const listed = new Set(reported.map((channel) => channel.id));
    for (const row of rows.values()) if (!listed.has(row.channelId) && !row.gone) await ctx.db.patch(row._id, { gone: true, goneAt: now });
    return { known: reported.length };
  },
});

/** Each day's totals replace what the site had for that day, so a resend is safe; a day without limits keeps the old. */
export const activity = internalMutation({
  args: { days: v.any(), skipped: v.array(v.string()) },
  handler: async (ctx, args): Promise<{ days: number; skipped: string[] }> => {
    const days = args.days as ActivityDay[], now = Date.now();
    for (const { day, channels, limits } of days) {
      const kept = new Map((await ctx.db.query("gogoActivity").withIndex("by_day", (q) => q.eq("day", day)).collect()).map((row) => [row.channelId, row]));
      for (const counts of channels) {
        const row = kept.get(counts.channelId);
        if (row) await ctx.db.patch(row._id, { ...counts, updatedAt: now });
        else await ctx.db.insert("gogoActivity", { day, ...counts, updatedAt: now });
        kept.delete(counts.channelId);
      }
      for (const row of kept.values()) await ctx.db.delete(row._id);
      if (!limits) continue;
      const limitRow = await ctx.db.query("gogoDays").withIndex("by_day", (q) => q.eq("day", day)).first();
      if (limitRow) await ctx.db.patch(limitRow._id, { limits, updatedAt: now });
      else await ctx.db.insert("gogoDays", { day, limits, updatedAt: now });
    }
    return { days: days.length, skipped: args.skipped };
  },
});

/**
 * Once: the facts and teachers the bot already had, keeping their dates. After the first, it says so with the ids of the
 * request's facts the site has, by ref, so a bot whose answer was lost can link them.
 */
export const importAll = internalMutation({
  args: { body: v.any() },
  handler: async (ctx, args): Promise<{ imported: true; facts: FactResult[]; teachers: number } | { imported: false; facts: { ref: string; id: string }[] }> => {
    const body = args.body as ImportBody;
    if ((await gogoState(ctx)).importedAt !== undefined) {
      const known: { ref: string; id: string }[] = [];
      for (const { ref } of body.facts) {
        const row = await ctx.db.query("gogoFacts").withIndex("by_ref", (q) => q.eq("ref", ref)).first();
        if (row && row.deletedAt === undefined) known.push({ ref, id: row._id });
      }
      return { imported: false, facts: known };
    }
    const batch = await newBatch(ctx);
    const facts: FactResult[] = [];
    for (const { ref, fact } of body.facts) facts.push(await createFromBot(ctx, { op: "create", ref, fact, by: { kind: "gogo", discordId: null } }, batch, true));
    let teachers = 0;
    for (const teacher of body.teachers) if ((await allowFromBot(ctx, teacher.discordId, teacher.name, teacher.by, teacher.allowedAt)).status === "allowed") teachers++;
    await patchState(ctx, { importedAt: Date.now() });
    await audit(ctx, { via: "gogo", action: "imported", target: "all", detail: `facts=${facts.filter((result) => result.status === "created").length},teachers=${teachers}` });
    return { imported: true, facts, teachers };
  },
});
