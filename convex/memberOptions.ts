import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { can, holdersOf, ownerIds } from "./access";
import type { Permission } from "../src/lib/permissions";

/** One member a picker offers. `campus` only for viewers holding `members.view`, who see it on the members list. */
export type MemberOption = { ownerId: string; name: string; campus: string | null };

/** Names read from the search index per search, and options returned at most. */
const scanned = 25, shown = 10;

/**
 * The members a per-object picker (penilai, penjaga pintu, mentor; #683) can add, whose name matches `search`: the ones
 * its mutation would accept. That is onboarded and active, not an owner, not holding `holds` by any role, and not
 * refused by `skip` (already picked, or a participant of the cohort). Reads up to 25 names from `search_name` and
 * returns at most 10, best match first. Under two characters it returns none.
 */
export async function memberOptions(
  ctx: QueryCtx, viewer: { permissions: ReadonlySet<Permission> }, search: string,
  { holds, skip }: { holds: Permission; skip: (profile: Doc<"memberProfiles">) => boolean | Promise<boolean> },
): Promise<MemberOption[]> {
  const term = search.trim().slice(0, 80);
  if (term.length < 2) return [];
  const found = await ctx.db.query("memberProfiles").withSearchIndex("search_name", (q) => q.search("fullName", term)).take(scanned);
  if (!found.length) return [];
  const [owners, holder] = await Promise.all([ownerIds(ctx), holdersOf(ctx, [holds])]);
  const campus = can(viewer, "members.view");
  const options: MemberOption[] = [];
  for (const profile of found) {
    if (!profile.completedAt || profile.deactivatedAt || owners.has(profile.ownerId) || holder(profile.ownerId, profile)) continue;
    if (await skip(profile)) continue;
    options.push({ ownerId: profile.ownerId, name: profile.fullName, campus: campus ? profile.campus : null });
    if (options.length === shown) break;
  }
  return options;
}
