// The staff overview's member counts, stored instead of counted on every read (#471). `dashboard.stats` is a live
// query: counting every onboarded profile in it meant each profile write re-read about 4,500 profiles for every open
// staff page, which filled the backend's query slots on the last night of member oprec (30 Nov 2026).
//
// Every write to `memberProfiles` goes through `insertProfile`, `patchProfile` or `deleteProfile` below, which compare
// the profile's counted facts before and after and adjust the one `memberStats` row only when one of them changed, so a
// name or photo edit writes nothing extra. `rebuild` counts from the profiles themselves: once after the deploy that
// adds the table, and daily from crons.ts to put right any write that went around these helpers.

import type { WithoutSystemFields } from "convex/server";
import { internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { reviewsByTag } from "./auth";
import { divisions } from "../src/lib/onboarding";
import { audienceGroups, type AudienceGroup } from "../src/lib/assignment";

type Profile = Doc<"memberProfiles">;
type NewProfile = WithoutSystemFields<Profile>;

/**
 * The counts one profile adds to: none before onboarding is complete. Owners come from the server's allowlist, not the
 * profile, so `countedStats` corrects their admin and deactivated counts when it reads.
 */
export function countKeys(profile: NewProfile | null): string[] {
  if (!profile?.completedAt) return [];
  const tagged = profile.memberType === "core" || profile.memberType === "bod";
  return [
    "members",
    ...(profile.role === "admin" ? ["admins"] : []),
    ...(profile.appreciationReviewer || reviewsByTag(profile) ? ["reviewers"] : []),
    ...(tagged ? [profile.memberType!] : []),
    ...(profile.deactivatedAt ? ["deactivated"] : []),
    ...(tagged && !profile.tagConfirmedAt ? ["unconfirmed"] : []),
    ...(profile.joinedVia === "league" ? ["league"] : []),
    ...(profile.division ? [`division:${profile.division}`] : []),
    // The active members a gathering's audience counts, by community tag (gatherings.ts, #685).
    ...(profile.memberType && !profile.deactivatedAt ? [`audience:${profile.memberType}`] : []),
  ];
}

const toRows = (counts: Map<string, number>) => [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([key, count]) => ({ key, count }));

async function adjust(ctx: MutationCtx, before: NewProfile | null, after: NewProfile | null) {
  const delta = new Map<string, number>();
  for (const key of countKeys(before)) delta.set(key, (delta.get(key) ?? 0) - 1);
  for (const key of countKeys(after)) delta.set(key, (delta.get(key) ?? 0) + 1);
  const changed = [...delta].filter(([, by]) => by !== 0);
  if (!changed.length) return;
  // Before the first rebuild there is nothing to adjust: the rebuild counts this profile as it then stands.
  const row = await ctx.db.query("memberStats").first();
  if (!row) return;
  // A row from before the audience counts gets them whole from the next rebuild; until then readers count profiles.
  const audiences = row.counts.some(({ key }) => key.startsWith("audience:"));
  const apply = changed.filter(([key]) => audiences || !key.startsWith("audience:"));
  if (!apply.length) return;
  const counts = new Map(row.counts.map(({ key, count }) => [key, count]));
  for (const [key, by] of apply) counts.set(key, (counts.get(key) ?? 0) + by);
  await ctx.db.patch(row._id, { counts: toRows(counts) });
}

export async function insertProfile(ctx: MutationCtx, profile: NewProfile) {
  const id = await ctx.db.insert("memberProfiles", profile);
  await adjust(ctx, null, profile);
  return id;
}

export async function patchProfile(ctx: MutationCtx, id: Id<"memberProfiles">, patch: Partial<NewProfile>) {
  const before = await ctx.db.get(id);
  await ctx.db.patch(id, patch);
  await adjust(ctx, before, await ctx.db.get(id));
}

export async function deleteProfile(ctx: MutationCtx, id: Id<"memberProfiles">) {
  const before = await ctx.db.get(id);
  await ctx.db.delete(id);
  await adjust(ctx, before, null);
}

/** How many members have finished onboarding, from the stored row; null until the first rebuild. */
export async function memberTotal(ctx: QueryCtx) {
  const row = await ctx.db.query("memberStats").first();
  return row ? row.counts.find(({ key }) => key === "members")?.count ?? 0 : null;
}

/**
 * Active, onboarded members per community tag, which a gathering's audience counts. Null until a rebuild has stored
 * them: the keys came after the table (#685), so a row from before has none.
 */
export async function audienceCounts(ctx: QueryCtx): Promise<Record<AudienceGroup, number> | null> {
  const row = await ctx.db.query("memberStats").first();
  if (!row?.counts.some(({ key }) => key.startsWith("audience:"))) return null;
  const counts = new Map(row.counts.map(({ key, count }) => [key, count]));
  return Object.fromEntries(audienceGroups.map((group) => [group, counts.get(`audience:${group}`) ?? 0])) as Record<AudienceGroup, number>;
}

export type MemberStats = {
  members: number; admins: number; reviewers: number; core: number; bod: number; deactivated: number; owners: number;
  unconfirmed: number; league: number; divisions: Record<string, number>;
};

/**
 * The stored counts, with the owners' profiles (one or two) read to correct for access the allowlist gives: an owner is
 * never counted as admin or deactivated. Null until the first rebuild.
 */
export async function countedStats(ctx: QueryCtx, owners: Set<string>): Promise<MemberStats | null> {
  const row = await ctx.db.query("memberStats").first();
  if (!row) return null;
  const counts = new Map(row.counts.map(({ key, count }) => [key, count]));
  const count = (key: string) => counts.get(key) ?? 0;
  const ownerProfiles = (await Promise.all([...owners].map((ownerId) => ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique())))
    .filter((profile): profile is Profile => Boolean(profile?.completedAt));
  return {
    members: count("members"),
    admins: count("admins") - ownerProfiles.filter((profile) => profile.role === "admin").length,
    reviewers: count("reviewers"), core: count("core"), bod: count("bod"),
    deactivated: count("deactivated") - ownerProfiles.filter((profile) => profile.deactivatedAt).length,
    owners: ownerProfiles.length,
    unconfirmed: count("unconfirmed"), league: count("league"),
    divisions: Object.fromEntries(divisions.map((division) => [division, count(`division:${division}`)])),
  };
}

/**
 * Counts every onboarded profile into the `memberStats` row, in one transaction (about 4,500 reads in Dec 2026, well
 * under the per-transaction limit). Run it once after the deploy that adds the table; the daily cron repeats it, and
 * logs any count it had to correct so a write that skipped the helpers shows up.
 */
export const rebuild = internalMutation({
  args: {},
  handler: async (ctx) => {
    const counts = new Map<string, number>();
    for await (const profile of ctx.db.query("memberProfiles").withIndex("by_completed", (q) => q.gt("completedAt", 0))) {
      for (const key of countKeys(profile)) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const row = await ctx.db.query("memberStats").first();
    const rows = toRows(counts);
    const stored = new Map(row?.counts.map(({ key, count }) => [key, count]));
    const drift = row ? [...new Set([...counts.keys(), ...stored.keys()])].filter((key) => (counts.get(key) ?? 0) !== (stored.get(key) ?? 0)) : [];
    if (drift.length) console.warn(`memberCounts.rebuild corrected ${drift.join(", ")}`);
    if (!row) await ctx.db.insert("memberStats", { counts: rows, rebuiltAt: Date.now() });
    else if (drift.length) await ctx.db.patch(row._id, { counts: rows, rebuiltAt: Date.now() });
    return { members: counts.get("members") ?? 0, drift };
  },
});
