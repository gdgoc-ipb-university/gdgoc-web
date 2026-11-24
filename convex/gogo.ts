import { ConvexError, v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireStaff } from "./access";
import { gogoKind } from "./schema";
import { accountNames, audit, deleteFact, discordNames, gogoState, insertFact, knownNames, liveFacts, updateFact } from "./gogoStore";
import { checkFact, FACT_LIMIT, refusalLabels, type FactInput } from "../src/lib/gogo";

// Gogo's staff page (#401, docs/GOGO.md): staff (owners and active admins) manage the memory and the channels and see the
// activity; only owners change the trusted teachers. Members' /memori notes are never here.

/** When Gogo last synced, the size of its memory, and what the viewer may change. */
export const overview = query({
  args: {},
  handler: async (ctx) => {
    const access = await requireStaff(ctx);
    const [state, requests, facts] = await Promise.all([gogoState(ctx), ctx.db.query("gogoRequests").first(), liveFacts(ctx)]);
    return {
      lastSeenAt: requests?.lastSeenAt ?? null, importedAt: state.importedAt ?? null, channelsConfigured: state.channelsConfigured,
      facts: facts.filter((fact) => fact.kind === "fact").length, rules: facts.filter((fact) => fact.kind === "rule").length, limit: FACT_LIMIT,
      canManageTeachers: access.role === "owner",
    };
  },
});

/** Every live fact and rule, pinned first, then the most recently used, with who taught or added it. */
export const facts = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const discordName = discordNames(ctx), accountName = accountNames(ctx);
    const rows = (await liveFacts(ctx)).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.lastUsedAt - a.lastUsedAt);
    return Promise.all(rows.map(async (fact) => ({
      id: fact._id, kind: fact.kind, text: fact.text, topic: fact.topic, source: fact.source, triggers: fact.triggers, pinned: fact.pinned,
      createdAt: fact.createdAt, lastUsedAt: fact.lastUsedAt, version: fact.version,
      teacher: fact.teacherId ? { discordId: fact.teacherId, name: await discordName(fact.teacherId) } : null,
      addedBy: fact.addedBy ? await accountName(fact.addedBy) : null,
    })));
  },
});

const invalid = (message: string) => new ConvexError({ code: "INVALID", message });

/** Checks a fact typed on the page; a rule's triggers are also checked against the names the site knows. */
async function checked(ctx: MutationCtx, input: FactInput) {
  const result = checkFact(input, { names: input.kind === "rule" ? await knownNames(ctx) : [] });
  if (!result.ok) throw invalid(refusalLabels[result.why]);
  return result.fact;
}

async function liveFact(ctx: MutationCtx, id: Id<"gogoFacts">) {
  const row = await ctx.db.get(id);
  if (!row || row.deletedAt !== undefined) throw new ConvexError({ code: "NOT_FOUND", message: "Ingatan ini sudah tidak ada." });
  return row;
}

const factFields = { kind: gogoKind, text: v.string(), topic: v.string(), triggers: v.array(v.string()) };

/** Adds a fact or a rule as staff's word. */
export const addFact = mutation({
  args: { ...factFields, pinned: v.boolean() },
  handler: async (ctx, { kind, text, topic, triggers, pinned }) => {
    const actor = await requireStaff(ctx);
    const fact = await checked(ctx, { kind, text, topic, triggers, source: "staff", teacherId: null });
    if ((await liveFacts(ctx)).length >= FACT_LIMIT) throw invalid(refusalLabels.full);
    const now = Date.now();
    const { id } = await insertFact(ctx, fact, { pinned, createdAt: now, lastUsedAt: now, addedBy: actor.user._id });
    await audit(ctx, { via: "dashboard", actorId: actor.user._id, action: "factAdded", target: id, detail: pinned ? `${kind},pinned` : kind });
    return id;
  },
});

/**
 * Edits a fact's kind, text, topic and triggers, from the `version` the form opened with: a change made since, here or by
 * Gogo, is refused rather than overwritten. Staff vouch for what they edit, so it becomes staff's word; a taught rule
 * keeps its teacher while it stays a rule. Nothing is logged when nothing changed.
 */
export const editFact = mutation({
  args: { id: v.id("gogoFacts"), version: v.number(), ...factFields },
  handler: async (ctx, { id, version, kind, text, topic, triggers }) => {
    const actor = await requireStaff(ctx);
    const row = await liveFact(ctx, id);
    if (row.version !== version) throw new ConvexError({ code: "CHANGED", message: "Ingatan ini berubah sejak dibuka. Tutup, lalu buka lagi untuk melihat isinya sekarang." });
    // A rule keeps who taught it; one edited into a plain fact has no teacher, as the bot keeps it.
    const fact = await checked(ctx, { kind, text, topic, triggers, source: "staff", teacherId: kind === "rule" ? row.teacherId ?? null : null });
    const result = await updateFact(ctx, row, fact, row.pinned);
    if (result) await audit(ctx, { via: "dashboard", actorId: actor.user._id, action: "factEdited", target: id, detail: result.changed });
  },
});

/** Pins a fact, so it never expires, or unpins it. */
export const pinFact = mutation({
  args: { id: v.id("gogoFacts"), pinned: v.boolean() },
  handler: async (ctx, { id, pinned }) => {
    const actor = await requireStaff(ctx);
    const row = await liveFact(ctx, id);
    const { kind, text, topic, source, triggers } = row;
    if (!(await updateFact(ctx, row, { kind, text, topic, source, triggers, teacherId: row.teacherId ?? null }, pinned))) return;
    await audit(ctx, { via: "dashboard", actorId: actor.user._id, action: pinned ? "factPinned" : "factUnpinned", target: id });
  },
});

/** Deletes a fact; Gogo forgets it on its next pull. */
export const removeFact = mutation({
  args: { id: v.id("gogoFacts") },
  handler: async (ctx, { id }) => {
    const actor = await requireStaff(ctx);
    await deleteFact(ctx, await liveFact(ctx, id), Date.now());
    await audit(ctx, { via: "dashboard", actorId: actor.user._id, action: "factDeleted", target: id });
  },
});

/**
 * The audit trail, newest first, with names looked up as it is read. A fact's current text is shown while it exists;
 * the log itself never kept it.
 */
export const auditLog = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    await requireStaff(ctx);
    const discordName = discordNames(ctx), accountName = accountNames(ctx);
    const result = await ctx.db.query("gogoAudit").withIndex("by_at").order("desc").paginate(paginationOpts);
    return {
      ...result,
      page: await Promise.all(result.page.map(async (row) => {
        let subject: string | null = null;
        if (row.action.startsWith("fact")) {
          const factId = ctx.db.normalizeId("gogoFacts", row.target);
          const fact = factId && await ctx.db.get(factId);
          subject = fact && fact.deletedAt === undefined ? fact.text : null;
        } else if (row.action.startsWith("teacher")) subject = await discordName(row.target);
        else if (row.action === "channelChanged") subject = (await ctx.db.query("gogoChannels").withIndex("by_channel", (q) => q.eq("channelId", row.target)).first())?.name ?? null;
        return {
          _id: row._id, at: row.at, via: row.via, action: row.action, target: row.target, detail: row.detail ?? null, subject,
          actor: row.actorId ? await accountName(row.actorId) : null,
          discord: row.discordId ? { id: row.discordId, name: await discordName(row.discordId) } : null,
        };
      })),
    };
  },
});
