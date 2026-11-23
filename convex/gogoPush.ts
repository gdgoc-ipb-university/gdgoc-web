import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { audit, deleteFact, factView, gogoState, insertFact, liveFacts, nextVersion, patchState, updateFact, type FactView, type GogoVia } from "./gogoStore";
import { checkFact, FACT_LIMIT, type FactRefusal } from "../src/lib/gogo";
import type { ActivityDay, By, ChannelReport, FactChange, ImportBody, TeacherChange } from "../src/lib/gogo-sync";

// What the bot pushes to Gogo's sync API (#401, docs/GOGO.md), applied in order in one transaction per request. The
// bodies were parsed by src/lib/gogo-sync.ts, so the arguments are typed here rather than validated again.

/** Where a change came from, for the audit trail: a learned fact names no one. */
function source(by: By): { via: GogoVia; discordId?: string } {
  if (by.kind === "chat" || by.kind === "gogo") return { via: by.kind };
  return { via: "discord", discordId: by.discordId! };
}

export type FactResult =
  | { status: "created"; ref: string; id: string; version: number }
  | { status: "updated" | "deleted"; id: string; version: number }
  | { status: "touched"; id: string }
  | { status: "conflict"; id: string; fact: FactView }
  | { status: "gone"; id: string; ref?: string }
  | { status: "rejected"; ref?: string; id?: string; reason: FactRefusal | "full" };

async function live(ctx: MutationCtx, id: string) {
  const factId = ctx.db.normalizeId("gogoFacts", id);
  const row = factId && await ctx.db.get(factId);
  return row && row.deletedAt === undefined ? row : null;
}

/** Creates a fact the bot kept, unless its ref was seen: a retry gets the same id. Shared with the import. */
export async function createFromBot(ctx: MutationCtx, change: Extract<FactChange, { op: "create" }>, count: { live: number }): Promise<FactResult> {
  const seen = await ctx.db.query("gogoFacts").withIndex("by_ref", (q) => q.eq("ref", change.ref)).first();
  if (seen) return seen.deletedAt === undefined ? { status: "created", ref: change.ref, id: seen._id, version: seen.version } : { status: "gone", ref: change.ref, id: seen._id };
  const checked = checkFact(change.fact);
  if (!checked.ok) return { status: "rejected", ref: change.ref, reason: checked.why };
  if (count.live >= FACT_LIMIT) return { status: "rejected", ref: change.ref, reason: "full" };
  const { pinned, createdAt, lastUsedAt } = change.fact;
  const { id, version } = await insertFact(ctx, checked.fact, { pinned, createdAt, lastUsedAt: Math.max(createdAt, lastUsedAt), ref: change.ref });
  count.live++;
  await audit(ctx, { ...source(change.by), action: "factAdded", target: id, detail: checked.fact.triggers.length ? "rule" : "fact" });
  return { status: "created", ref: change.ref, id, version };
}

/** A change the bot made to a fact it had at `baseVersion`; staff's change on the site since then wins. */
async function changeFromBot(ctx: MutationCtx, change: Exclude<FactChange, { op: "create" | "touch" }>, row: Doc<"gogoFacts">, count: { live: number }): Promise<FactResult> {
  if (row.version > change.baseVersion) return { status: "conflict", id: row._id, fact: factView(row) };
  if (change.op === "delete") {
    const version = await deleteFact(ctx, row, Date.now());
    count.live--;
    await audit(ctx, { ...source(change.by), action: "factDeleted", target: row._id, detail: change.reason });
    return { status: "deleted", id: row._id, version };
  }
  const checked = checkFact(change.fact);
  if (!checked.ok) return { status: "rejected", id: row._id, reason: checked.why };
  const result = await updateFact(ctx, row, checked.fact, change.fact.pinned);
  if (!result) return { status: "updated", id: row._id, version: row.version };
  const action = result.changed === "pinned" ? (change.fact.pinned ? "factPinned" : "factUnpinned") : "factEdited";
  await audit(ctx, { ...source(change.by), action, target: row._id, ...(action === "factEdited" ? { detail: result.changed } : {}) });
  return { status: "updated", id: row._id, version: result.version };
}

export const facts = internalMutation({
  args: { changes: v.any() },
  handler: async (ctx, args): Promise<{ results: FactResult[]; version: number }> => {
    const changes = args.changes as FactChange[];
    const count = { live: (await liveFacts(ctx)).length };
    const results: FactResult[] = [];
    for (const change of changes) {
      if (change.op === "create") { results.push(await createFromBot(ctx, change, count)); continue; }
      const row = await live(ctx, change.id);
      if (!row) results.push({ status: "gone", id: change.id });
      else if (change.op === "touch") {
        // Only forward, and without a version: the bot needn't pull its own touches back.
        if (change.lastUsedAt > row.lastUsedAt) await ctx.db.patch(row._id, { lastUsedAt: change.lastUsedAt });
        results.push({ status: "touched", id: row._id });
      } else results.push(await changeFromBot(ctx, change, row, count));
    }
    return { results, version: (await gogoState(ctx)).version };
  },
});

export type TeacherResult = { discordId: string; status: "allowed" | "removed" | "unchanged"; version: number };

/** Allows a teacher an Administrator allowed in Discord, refreshing the name Gogo saw; shared with the import. */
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

export const teachers = internalMutation({
  args: { changes: v.any() },
  handler: async (ctx, args): Promise<{ results: TeacherResult[] }> => {
    const results: TeacherResult[] = [];
    for (const change of args.changes as TeacherChange[]) {
      if (change.op === "allow") { results.push(await allowFromBot(ctx, change.discordId, change.name, change.by)); continue; }
      const row = await ctx.db.query("gogoTeachers").withIndex("by_discord", (q) => q.eq("discordId", change.discordId)).first();
      if (!row || row.removedAt !== undefined) { results.push({ discordId: change.discordId, status: "unchanged", version: row?.version ?? 0 }); continue; }
      const version = await nextVersion(ctx);
      await ctx.db.patch(row._id, { removedAt: Date.now(), version });
      await audit(ctx, { via: "discord", discordId: change.by, action: "teacherRemoved", target: change.discordId });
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
      const row = rows.get(id), details = { name, category: category ?? undefined, position, envChat, gone: false };
      if (!row) {
        await ctx.db.insert("gogoChannels", { channelId: id, ...details, reads: !configured && envChat, chimes: true, liveliness: "normal", paused: false, version: await nextVersion(ctx), updatedAt: now });
      } else await ctx.db.patch(row._id, { ...details, ...(configured ? {} : { reads: envChat }) });
    }
    const listed = new Set(reported.map((channel) => channel.id));
    for (const row of rows.values()) if (!listed.has(row.channelId) && !row.gone) await ctx.db.patch(row._id, { gone: true });
    return { known: reported.length };
  },
});

/** Each day's totals replace what the site had for that day, so a resend is safe. */
export const activity = internalMutation({
  args: { days: v.any() },
  handler: async (ctx, args): Promise<{ days: number }> => {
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
      const limitRow = await ctx.db.query("gogoDays").withIndex("by_day", (q) => q.eq("day", day)).first();
      if (limitRow) await ctx.db.patch(limitRow._id, { limits, updatedAt: now });
      else await ctx.db.insert("gogoDays", { day, limits, updatedAt: now });
    }
    return { days: days.length };
  },
});

/** Once: the facts and teachers the bot already had, keeping their dates. Null when an import was done. */
export const importAll = internalMutation({
  args: { body: v.any() },
  handler: async (ctx, args): Promise<{ facts: FactResult[]; teachers: number; version: number } | null> => {
    const body = args.body as ImportBody;
    if ((await gogoState(ctx)).importedAt !== undefined) return null;
    const count = { live: (await liveFacts(ctx)).length };
    const facts: FactResult[] = [];
    for (const { ref, fact } of body.facts) facts.push(await createFromBot(ctx, { op: "create", ref, fact, by: { kind: "gogo", discordId: null } }, count));
    let teachers = 0;
    for (const teacher of body.teachers) if ((await allowFromBot(ctx, teacher.discordId, teacher.name, teacher.by, teacher.allowedAt)).status === "allowed") teachers++;
    await patchState(ctx, { importedAt: Date.now() });
    await audit(ctx, { via: "gogo", action: "imported", target: "all", detail: `facts=${facts.filter((result) => result.status === "created").length},teachers=${teachers}` });
    return { facts, teachers, version: (await gogoState(ctx)).version };
  },
});
