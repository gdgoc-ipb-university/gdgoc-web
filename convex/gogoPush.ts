import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { audit, deleteFact, factView, gogoState, insertFact, liveFacts, nextVersion, updateFact, type FactView, type GogoVia } from "./gogoStore";
import { checkFact, FACT_LIMIT, type FactRefusal } from "../src/lib/gogo";
import type { By, FactChange, TeacherChange } from "../src/lib/gogo-sync";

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
