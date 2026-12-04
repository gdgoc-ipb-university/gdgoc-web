import type { Infer } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import type { gogoAction, gogoVia } from "./schema";
import { authComponent } from "./auth";
import type { Fact } from "../src/lib/gogo";
import { embedText } from "../src/lib/gogo-memory";

/**
 * What the staff functions (gogo.ts) and the bot's sync API (gogoSync.ts) share, so a change made on the page and one
 * pushed by the bot take a version, write a tombstone and log the same way (#401, docs/GOGO.md).
 */

export type GogoAction = Infer<typeof gogoAction>;
export type GogoVia = Infer<typeof gogoVia>;

/** The one state row, or its defaults before anything was written. */
export async function gogoState(ctx: QueryCtx) {
  return (await ctx.db.query("gogoState").first()) ?? { version: 0, floor: 0, channelsConfigured: false, importedAt: undefined };
}

/**
 * The next version, taken in this transaction. Every writer reads and writes the one state row, so Convex serializes
 * them and versions follow commit order: a pull that sees version N sees every change up to N.
 */
export async function nextVersion(ctx: MutationCtx) {
  const row = await ctx.db.query("gogoState").first();
  if (!row) return (await ctx.db.insert("gogoState", { version: 1, floor: 0, channelsConfigured: false }), 1);
  await ctx.db.patch(row._id, { version: row.version + 1 });
  return row.version + 1;
}

export async function patchState(ctx: MutationCtx, patch: Partial<Pick<Doc<"gogoState">, "floor" | "channelsConfigured" | "importedAt">>) {
  const row = await ctx.db.query("gogoState").first();
  if (row) await ctx.db.patch(row._id, patch);
  else await ctx.db.insert("gogoState", { version: 0, floor: 0, channelsConfigured: false, ...patch });
}

/** Logs one change. `detail` names what changed, never a fact's text. */
export async function audit(ctx: MutationCtx, entry: { via: GogoVia; action: GogoAction; target: string; actorId?: string; discordId?: string; detail?: string }) {
  await ctx.db.insert("gogoAudit", { at: Date.now(), ...entry });
}

export async function liveFacts(ctx: QueryCtx) {
  return ctx.db.query("gogoFacts").withIndex("by_deleted", (q) => q.eq("deletedAt", undefined)).collect();
}

/** A fact as the bot gets it, field by field. `ref` is the bot's own name for a fact it made, so it can match a pull. */
export function factView(fact: Doc<"gogoFacts">) {
  return {
    id: fact._id as string, ref: fact.ref ?? null, kind: fact.kind, text: fact.text, topic: fact.topic, source: fact.source, teacherId: fact.teacherId ?? null, triggers: [...fact.triggers],
    pinned: fact.pinned, createdAt: fact.createdAt, lastUsedAt: fact.lastUsedAt, version: fact.version,
  };
}
export type FactView = ReturnType<typeof factView>;

/** The transactions that already scheduled an embedding run, so a batch of facts schedules one. */
const embedQueued = new WeakSet<object>();

/** Schedules the embedding of every live fact without a vector (gogoMemory.ts), once per transaction. */
async function queueEmbed(ctx: MutationCtx) {
  if (embedQueued.has(ctx.db)) return;
  embedQueued.add(ctx.db);
  await ctx.scheduler.runAfter(0, internal.gogoMemory.embedMissing, {});
}

/** Removes a fact's vector in the same transaction as the change that made it stale, so search never finds old text. */
export async function forgetVector(ctx: MutationCtx, factId: Id<"gogoFacts">) {
  for (const row of await ctx.db.query("gogoFactVectors").withIndex("by_fact", (q) => q.eq("factId", factId)).collect()) await ctx.db.delete(row._id);
}

export async function insertFact(ctx: MutationCtx, fact: Fact, extra: { pinned: boolean; createdAt: number; lastUsedAt: number; ref?: string; addedBy?: string }) {
  const version = await nextVersion(ctx);
  const { teacherId, ...rest } = fact;
  const id = await ctx.db.insert("gogoFacts", { ...rest, ...(teacherId ? { teacherId } : {}), ...extra, version });
  await queueEmbed(ctx);
  return { id, version };
}

/** Replaces a live fact's content and pin; says which fields changed, or null when none did (no version is taken). */
export async function updateFact(ctx: MutationCtx, row: Doc<"gogoFacts">, fact: Fact, pinned: boolean) {
  const before = { kind: row.kind, text: row.text, topic: row.topic, source: row.source, teacherId: row.teacherId ?? null, triggers: row.triggers, pinned: row.pinned };
  const after = { ...fact, pinned };
  const changed = (Object.keys(before) as (keyof typeof before)[]).filter((field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]));
  if (!changed.length) return null;
  const version = await nextVersion(ctx);
  await ctx.db.patch(row._id, { kind: fact.kind, text: fact.text, topic: fact.topic, source: fact.source, teacherId: fact.teacherId ?? undefined, triggers: fact.triggers, pinned, version });
  if (embedText(row) !== embedText(fact)) {
    await forgetVector(ctx, row._id);
    await queueEmbed(ctx);
  }
  return { changed: changed.join(","), version };
}

/** Deletes a fact and its vector, keeping a tombstone without its text so the bot learns of it. */
export async function deleteFact(ctx: MutationCtx, row: Doc<"gogoFacts">, now: number) {
  const version = await nextVersion(ctx);
  await forgetVector(ctx, row._id);
  await ctx.db.patch(row._id, { text: "", topic: "", triggers: [], teacherId: undefined, pinned: false, deletedAt: now, version });
  return version;
}

/** Names for Discord ids: the linked member's name, else the name the bot last saw for a teacher, else null. */
export function discordNames(ctx: QueryCtx) {
  const names = new Map<string, Promise<string | null>>();
  return (discordId: string) => {
    if (!names.has(discordId)) names.set(discordId, (async () => {
      const link = await ctx.db.query("discordLinks").withIndex("by_discord", (q) => q.eq("discordId", discordId)).first();
      const profile = link && await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", link.ownerId)).unique();
      if (profile?.fullName) return profile.fullName;
      return (await ctx.db.query("gogoTeachers").withIndex("by_discord", (q) => q.eq("discordId", discordId)).first())?.name ?? null;
    })());
    return names.get(discordId)!;
  };
}

/** Names for site accounts, from the profile or the sign-in account; null for a deleted account. */
export function accountNames(ctx: QueryCtx) {
  const names = new Map<string, Promise<string | null>>();
  return (ownerId: string) => {
    if (!names.has(ownerId)) names.set(ownerId, (async () => {
      const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique();
      return profile?.fullName || (await authComponent.getAnyUserById(ctx, ownerId))?.name || null;
    })());
    return names.get(ownerId)!;
  };
}


/**
 * Names a trigger on the page may not be: the members who linked Discord (their Discord username and the words of their
 * name) and the teachers' names the bot sent. The bot checks against the display names it saw; this is the site's
 * nearest match.
 */
export async function knownNames(ctx: QueryCtx) {
  const names = new Set<string>();
  for (const link of await ctx.db.query("discordLinks").collect()) {
    if (link.username) names.add(link.username);
    const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", link.ownerId)).unique();
    for (const word of profile?.fullName.split(/\s+/) ?? []) names.add(word);
  }
  for (const teacher of await ctx.db.query("gogoTeachers").collect()) if (teacher.name) names.add(teacher.name);
  return [...names];
}
