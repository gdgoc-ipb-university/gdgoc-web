import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { components } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { authComponent, isOwner } from "./auth";
import { logAccess, tagValue } from "./accessLog";
import {
  combinePermissions, dashboardAccess, grantPermissions, isActive, mirrorGrant, ownerIds, requireHolds, requireNotProtected, requirePermission,
  roleBook, rolesOf, tagDivisionOf, tagRolesOf,
} from "./access";
import { permissions as everyPermission, protectedPermissions } from "../src/lib/permissions";

export { ownerIds };
import { memberType } from "./schema";
import { syncBoardVisibility } from "./bogorRun";
import { clearPhoto, photoUrl } from "./photos";
import { removeRow } from "./league";
import { deleteFlagRows } from "./flags";
import { linkOf, removeLink } from "./discordLinks";
import { roleSetup, syncRolesOf } from "./discordRoles";
import { editProfile, profileValues } from "./members";
import { countedStats, deleteProfile, memberTotal, patchProfile, type MemberStats } from "./memberCounts";
import { divisions, validateStaffRole } from "../src/lib/onboarding";
import { normalizeEmail } from "../src/lib/cohort";
import { assignmentMaxScore, isLate, isStaleReview } from "../src/lib/assignment";
import { activeFilterCount, compareMembers, DEFAULT_SORT, matchesFilters, noFilters, pageSlice, type MemberFilters } from "../src/lib/member-table";

export const viewer = query({
  args: {},
  handler: async (ctx) => {
    const access = await dashboardAccess(ctx);
    if (!access) return null;
    // The roles behind the account's keys (#700): owners hold every key without one, and inactive accounts hold none.
    const held = access.role === "owner" || !access.active || !access.profile?.completedAt ? [] : await rolesOf(ctx, access.user._id, access.profile);
    const keys = combinePermissions(access, held);
    return {
      id: access.user._id, name: access.profile?.fullName || access.user.name, email: access.user.email,
      role: access.role, active: access.active, onboarded: Boolean(access.profile?.completedAt),
      // What the sidebar and each page offer; the server checks the same keys (`requirePermission`).
      permissions: everyPermission.filter((key) => keys.has(key)), roles: held.map((role) => role.name).sort((a, b) => a.localeCompare(b, "id")),
      memberType: access.profile?.memberType ?? null, division: access.profile?.division ?? null,
      tagConfirmed: Boolean(access.profile?.tagConfirmedAt),
      campus: access.profile?.campus ?? "", studyProgram: access.profile?.studyProgram ?? "", instagram: access.profile?.instagram ?? "",
      // The uploaded photo, else the Google one (photos.photoUrl); `photoUploaded` offers "Hapus foto".
      photo: await photoUrl(ctx, access.profile, access.user.image), photoUploaded: Boolean(access.profile?.photoStorageId),
      // Runs the door of a gathering that is not over yet, so the sidebar offers Kehadiran (gatherings.ts).
      doorHelper: (await Promise.all((["draft", "open"] as const).map((status) => ctx.db.query("gatherings").withIndex("by_status", (q) => q.eq("status", status)).collect())))
        .flat().some((gathering) => gathering.helpers.includes(access.user._id)),
    };
  },
});

type RoleBook = Awaited<ReturnType<typeof roleBook>>;

async function memberRow(ctx: QueryCtx | MutationCtx, profile: Doc<"memberProfiles">, book: RoleBook) {
  const [user, card, discord, held] = await Promise.all([
    authComponent.getAnyUserById(ctx, profile.ownerId),
    ctx.db.query("memberCards").withIndex("by_owner", (q) => q.eq("ownerId", profile.ownerId)).unique(),
    linkOf(ctx, profile.ownerId), book(profile.ownerId, profile),
  ]);
  // Owners come from the server's allowlist; everyone else's access is their roles (#702).
  const role = isOwner(user?.email ?? "", Boolean(user?.emailVerified)) ? "owner" as const : "member" as const;
  const active = isActive(role, profile), roles = [...held.byHand, ...held.byTag], keys = combinePermissions({ role, active, profile }, roles);
  return {
    ownerId: profile.ownerId, fullName: profile.fullName, campus: profile.campus, studyProgram: profile.studyProgram,
    // For core team to check the intake's follow and twibbon (#212); empty for members who onboarded before it was asked.
    instagram: profile.instagram ?? "",
    // When the username last changed after onboarding (#235), so staff know to check the follow and twibbon again.
    instagramChangedAt: profile.instagramChangedAt ?? null,
    email: user?.email ?? "", role, active, joinedAt: profile.completedAt ?? profile._creationTime,
    memberType: profile.memberType ?? null, division: profile.division ?? null,
    // The roles given by hand, by name; tag roles follow from the community tag beside them.
    roles: held.byHand.map((held) => held.name).sort((a, b) => a.localeCompare(b, "id")),
    // The keys held now, from every role: none while deactivated, all for an owner. Pickers leave out who holds one already.
    permissions: everyPermission.filter((key) => keys.has(key)),
    // Roles carrying a key that changes other people's access, active or not: only owners manage the account (requireNotProtected).
    protected: role !== "owner" && roles.some((held) => held.permissions.some((key) => (protectedPermissions as readonly string[]).includes(key))),
    // "league" for a member who finished the kenalan through Tech League's path (#464), which the closed member oprec lets in.
    joinedVia: profile.joinedVia ?? null,
    // Staff set or confirmed the community tag; a confirmed Core Team or BoD tag brings its division's tag roles.
    tagConfirmed: Boolean(profile.tagConfirmedAt),
    // The member card, once they have opened it, and whether staff blocked it (cards.setRevoked).
    card: card ? { number: card.number, revoked: Boolean(card.revokedAt) } : null,
    // Their photo, and whether they uploaded it, which staff can remove (photos.removeFor).
    photo: await photoUrl(ctx, profile, user?.image), photoUploaded: Boolean(profile.photoStorageId),
    // Their linked Discord account (#242), so staff know who is behind a Discord name; null until they link one. With the
    // managed roles after the last role sync (null before the first), when it finished, and its error (#243).
    discord: discord ? {
      username: discord.username ?? null, linkedAt: discord.linkedAt, joinStatus: discord.joinStatus, lastError: discord.lastError ?? null,
      roles: discord.roles ?? null, rolesSyncedAt: discord.rolesSyncedAt ?? null, roleError: discord.roleError ?? null,
    } : null,
  };
}

type FilterContext = { owners: Set<string>; assigned: Map<string, string[]> };

/**
 * What the filter needs beside the profiles, read only while the Peran facet is in use (#702): the owners, and the roles
 * given by hand to whom, from every assignment (one row per member and role, a small table).
 */
export async function filterContext(ctx: QueryCtx, filters: Pick<MemberFilters, "roles">): Promise<FilterContext> {
  if (!filters.roles.length) return { owners: new Set(), assigned: new Map() };
  const [owners, rows] = await Promise.all([ownerIds(ctx), ctx.db.query("roleAssignments").collect()]);
  const assigned = new Map<string, string[]>();
  for (const row of rows) assigned.set(row.ownerId, [...assigned.get(row.ownerId) ?? [], row.roleId]);
  return { owners, assigned };
}

/** The filter facts of one onboarded profile; an owner's profile counts as an owner's whatever roles it holds. */
export function filterFacts(profile: Doc<"memberProfiles">, { owners, assigned }: FilterContext) {
  const owner = owners.has(profile.ownerId);
  return {
    owner, roles: assigned.get(profile.ownerId) ?? [], memberType: profile.memberType, division: profile.division,
    active: owner || !profile.deactivatedAt, tagConfirmed: Boolean(profile.tagConfirmedAt), league: profile.joinedVia === "league",
  };
}

export const filtersValidator = v.object({
  // `owner`, `none` or a role's ID (#702).
  roles: v.optional(v.array(v.string())),
  // From pages loaded before #702, which still send the Akses and Peninjau apresiasi facets: accepted and ignored.
  access: v.optional(v.array(v.string())), reviewer: v.optional(v.boolean()),
  community: v.optional(v.array(v.union(v.literal("member"), v.literal("core"), v.literal("bod")))),
  divisions: v.optional(v.array(v.string())),
  status: v.optional(v.union(v.literal("all"), v.literal("active"), v.literal("deactivated"))),
  tag: v.optional(v.union(v.literal("all"), v.literal("confirmed"), v.literal("unconfirmed"))),
  league: v.optional(v.boolean()),
});

/**
 * One numbered page of onboarded members, with the total so the page can show "1–25 dari 312". The plain list sorted by
 * join date reads only its page from the `by_completed` index, with the total from the stored counts (#471). A name
 * search uses the search index (best match first unless `sort` is given). Filters and name sorting read every onboarded
 * profile, so the members page loads those views once rather than subscribing (`readsEveryMember`). Only the rows on
 * the page are joined with their sign-in account.
 */
export const members = query({
  args: {
    search: v.string(), filters: filtersValidator,
    sort: v.optional(v.union(v.literal("joined-desc"), v.literal("joined-asc"), v.literal("name-asc"), v.literal("name-desc"))),
    page: v.number(), pageSize: v.number(),
  },
  handler: async (ctx, { search, filters: given, sort, page, pageSize }) => {
    await requirePermission(ctx, "members.view");
    const filters = { ...noFilters, ...given };
    const term = search.trim().slice(0, 80);
    const order = sort ?? (term ? null : DEFAULT_SORT);
    if (!term && !activeFilterCount(filters) && (order === "joined-desc" || order === "joined-asc")) {
      const total = await memberTotal(ctx);
      if (total !== null) {
        const slice = pageSlice(total, page, pageSize);
        const book = await roleBook(ctx);
        const rows = await Promise.all((await joinedPage(ctx, order, total, slice)).map((profile) => memberRow(ctx, profile, book)));
        return { rows, total, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount };
      }
    }
    const [profiles, context] = await Promise.all([
      term
        ? ctx.db.query("memberProfiles").withSearchIndex("search_name", (q) => q.search("fullName", term)).take(1024)
        : ctx.db.query("memberProfiles").withIndex("by_completed", (q) => q.gt("completedAt", 0)).collect(),
      filterContext(ctx, filters),
    ]);
    const matching = profiles.filter((profile) => profile.completedAt && matchesFilters(filterFacts(profile, context), filters));
    if (order) {
      const compare = compareMembers(order);
      matching.sort((a, b) => compare({ fullName: a.fullName, joinedAt: a.completedAt! }, { fullName: b.fullName, joinedAt: b.completedAt! }));
    }
    const slice = pageSlice(matching.length, page, pageSize);
    const book = await roleBook(ctx);
    return {
      rows: await Promise.all(matching.slice(slice.start, slice.end).map((profile) => memberRow(ctx, profile, book))),
      total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
    };
  },
});

/**
 * Rows `start` to `end` of the onboarded members in join order, read from whichever end of `by_completed` is nearer, so
 * page 1 reads one page of profiles and the last page no more than half the list.
 */
async function joinedPage(ctx: QueryCtx, order: "joined-desc" | "joined-asc", total: number, { start, end }: { start: number; end: number }) {
  const joined = (direction: "asc" | "desc") => ctx.db.query("memberProfiles").withIndex("by_completed", (q) => q.gt("completedAt", 0)).order(direction);
  const forward = order === "joined-desc" ? "desc" : "asc";
  if (end <= total - start) return (await joined(forward).take(end)).slice(start);
  return (await joined(forward === "desc" ? "asc" : "desc").take(total - start)).slice(total - end).reverse();
}

/** One page of the members CSV, for `members.export`: it carries every member's email and leaves the dashboard. */
export const exportMembers = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    await requirePermission(ctx, "members.export");
    const [result, book] = await Promise.all([
      ctx.db.query("memberProfiles").withIndex("by_completed", (q) => q.gt("completedAt", 0)).paginate(paginationOpts), roleBook(ctx),
    ]);
    return { ...result, page: await Promise.all(result.page.map((profile) => memberRow(ctx, profile, book))) };
  },
});

/** Everything staff need about one member: the profile, their assignment submissions and Apresiasi submissions (not drafts), the assignments they review, and who last changed their access. */
export const member = query({
  args: { ownerId: v.string() },
  handler: async (ctx, { ownerId }) => {
    await requirePermission(ctx, "members.view");
    const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique();
    if (!profile?.completedAt) return null;
    const [row, submissions, appreciations, recent] = await Promise.all([
      roleBook(ctx).then((book) => memberRow(ctx, profile, book)),
      ctx.db.query("assignmentSubmissions").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect(),
      ctx.db.query("appreciations").withIndex("by_owner_updated", (q) => q.eq("ownerId", ownerId)).order("desc").collect(),
      ctx.db.query("assignments").withIndex("by_updated").order("desc").take(200),
    ]);
    const tasks = await Promise.all(submissions.map(async (submission) => {
      const assignment = await ctx.db.get(submission.assignmentId);
      if (!assignment) return null;
      return {
        _id: submission._id, assignmentId: assignment._id, slug: assignment.slug, title: assignment.title, status: assignment.status,
        submittedAt: submission.submittedAt, late: isLate(submission.submittedAt, assignment.dueAt),
        score: submission.score ?? null, maxScore: assignmentMaxScore(assignment), reviewedAt: submission.reviewedAt ?? null,
        stale: isStaleReview(submission), revisionRequestedAt: submission.revisionRequestedAt ?? null,
      };
    }));
    const updater = profile.accessUpdatedBy ? await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", profile.accessUpdatedBy!)).unique() : null;
    const updaterAccount = profile.accessUpdatedBy && !updater ? await authComponent.getAnyUserById(ctx, profile.accessUpdatedBy) : null;
    return {
      ...row,
      // For the correction form (#235): the kind as stored, and the revision a correction must match.
      institutionKind: profile.institutionKind ?? null, revision: profile.revision,
      // Whether the Discord role sync is on, for the Discord fact (#243).
      discordRoleSync: roleSetup(process.env),
      accessUpdatedBy: profile.accessUpdatedBy ? updater?.fullName || updaterAccount?.name || "Pengurus" : null,
      submissions: tasks.filter((task) => task !== null).sort((a, b) => b.submittedAt - a.submittedAt),
      appreciations: appreciations.filter((doc) => doc.status !== "draft").map((doc) => ({
        _id: doc._id, achievement: doc.values.achievement, level: doc.values.level, status: doc.status, submittedAt: doc.submittedAt ?? doc.updatedAt, postUrl: doc.postUrl ?? null,
      })),
      drafts: appreciations.filter((doc) => doc.status === "draft").length,
      reviewing: recent.filter((assignment) => assignment.reviewers?.includes(ownerId)).map((assignment) => ({ _id: assignment._id, slug: assignment.slug, title: assignment.title, status: assignment.status })),
    };
  },
});

/**
 * The access log for `accessLog.view`, newest first: everyone's, or one member's. Names come from the profile, then the sign-in
 * account; a deleted account has neither and comes back as null.
 */
export const accessLog = query({
  args: { ownerId: v.optional(v.string()), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { ownerId, paginationOpts }) => {
    await requirePermission(ctx, "accessLog.view");
    const rows = ownerId
      ? ctx.db.query("accessLog").withIndex("by_target", (q) => q.eq("targetId", ownerId))
      : ctx.db.query("accessLog").withIndex("by_at");
    const result = await rows.order("desc").paginate(paginationOpts);
    const names = new Map<string, Promise<string | null>>();
    const nameOf = (id: string) => {
      if (!names.has(id)) names.set(id, (async () => {
        const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", id)).unique();
        return profile?.fullName || (await authComponent.getAnyUserById(ctx, id))?.name || null;
      })());
      return names.get(id)!;
    };
    return {
      ...result,
      page: await Promise.all(result.page.map(async (row) => {
        const assignment = row.assignmentId ? await ctx.db.get(row.assignmentId) : null;
        const cohort = row.cohortId ? await ctx.db.get(row.cohortId) : null;
        const gathering = row.gatheringId ? await ctx.db.get(row.gatheringId) : null;
        // An enrolment change for someone who has not signed in yet has no account: the oprec name stands in while the row exists.
        const enrolment = !row.targetId && row.enrolmentId ? await ctx.db.get(row.enrolmentId) : null;
        return {
          _id: row._id, at: row.at, change: row.change, from: row.from, to: row.to, detail: row.detail ?? null, actorId: row.actorId, targetId: row.targetId,
          actor: await nameOf(row.actorId), target: row.targetId ? await nameOf(row.targetId) : enrolment?.name ?? null,
          cohort: row.cohortId ? { name: cohort?.name ?? null, slug: cohort?.slug ?? null, roles: cohort?.roles ?? [] } : null,
          gathering: row.gatheringId ? { _id: row.gatheringId, title: gathering?.title ?? null } : null,
          assignment: row.assignmentId ? (assignment ? { _id: assignment._id, slug: assignment.slug, title: assignment.title } : { _id: row.assignmentId, slug: undefined, title: null }) : null,
        };
      })),
    };
  },
});

/** Deletes every auth-component row of one model that belongs to a user, page by page. */
async function deleteAuthRows(ctx: MutationCtx, model: "session" | "account", userId: string) {
  let count = 0;
  let cursor: string | null = null;
  for (;;) {
    const result: { count?: number; isDone: boolean; continueCursor: string } = await ctx.runMutation(components.betterAuth.adapter.deleteMany, {
      input: { model, where: [{ field: "userId", operator: "eq", value: userId }] },
      paginationOpts: { numItems: 200, cursor },
    });
    count += result.count ?? 0;
    if (result.isDone) return count;
    cursor = result.continueCursor;
  }
}

/**
 * Holders of `members.delete` (owners) delete a member's account on request (`/privasi`): profile, Apresiasi, assignment submissions with their files
 * and review rows, pending uploads, Bogor Run rows, reviewer grants, role assignments, the member card, check-ins and door helper grants,
 * Tech Support requests, Tech League teams and participant profiles (#458), the uploaded photo and its file, flag task
 * solves and wrong-try counts, the Discord link (#242), and the sign-in accounts (Google's and Discord's) and sessions.
 * Other people's records keep the bare account ID they referenced (who reviewed, who changed access), which then
 * resolves to no name.
 * `confirmName` must match the profile name, so a stray call cannot delete anyone. One accountDeletions row records the counts.
 */
export const deleteAccount = mutation({
  args: { ownerId: v.string(), confirmName: v.string() },
  handler: async (ctx, { ownerId, confirmName }) => {
    const actor = await requirePermission(ctx, "members.delete");
    if (ownerId === actor.user._id) throw new ConvexError("Kamu tidak bisa menghapus akunmu sendiri dari sini.");
    const { profile, row } = await target(ctx, ownerId);
    if (row.role === "owner") throw new ConvexError("Akun pemilik diatur lewat konfigurasi server dan tidak bisa dihapus dari sini.");
    await requireNotProtected(ctx, actor, ownerId, profile);
    if (confirmName.trim() !== profile.fullName.trim()) throw new ConvexError({ code: "VALIDATION", message: "Ketik nama anggota persis seperti tertulis untuk konfirmasi." });

    const counts = { appreciations: 0, appreciationReviews: 0, submissions: 0, submissionReviews: 0, files: 0, gameRuns: 0, gameBests: 0, reviewerGrants: 0, sessions: 0, accounts: 0, enrolments: 0, mentorGrants: 0, cards: 0, checkIns: 0, helperGrants: 0, techSupportRequests: 0, photos: 0, leagueTeams: 0, flagSolves: 0, flagAttempts: 0, discordLinks: 0, leagueParticipants: 0, roleAssignments: 0 };
    for (const doc of await ctx.db.query("appreciations").withIndex("by_owner_updated", (q) => q.eq("ownerId", ownerId)).collect()) {
      for (const review of await ctx.db.query("appreciationReviews").withIndex("by_appreciation", (q) => q.eq("appreciationId", doc._id)).collect()) { await ctx.db.delete(review._id); counts.appreciationReviews++; }
      await ctx.db.delete(doc._id); counts.appreciations++;
    }
    for (const submission of await ctx.db.query("assignmentSubmissions").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect()) {
      for (const review of await ctx.db.query("submissionReviews").withIndex("by_submission", (q) => q.eq("submissionId", submission._id)).collect()) { await ctx.db.delete(review._id); counts.submissionReviews++; }
      await ctx.db.delete(submission._id); counts.submissions++;
    }
    // Attached and pending uploads alike are indexed by owner.
    for (const file of await ctx.db.query("submissionFiles").withIndex("by_owner_assignment", (q) => q.eq("ownerId", ownerId)).collect()) {
      await ctx.storage.delete(file.storageId); await ctx.db.delete(file._id); counts.files++;
    }
    for (const run of await ctx.db.query("gameRuns").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect()) { await ctx.db.delete(run._id); counts.gameRuns++; }
    for (const best of await ctx.db.query("gameBests").withIndex("by_owner_period", (q) => q.eq("ownerId", ownerId)).collect()) { await ctx.db.delete(best._id); counts.gameBests++; }
    for (const player of await ctx.db.query("gamePlayers").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect()) await ctx.db.delete(player._id);
    for (const assignment of await ctx.db.query("assignments").collect()) {
      if (!assignment.reviewers?.includes(ownerId)) continue;
      await ctx.db.patch(assignment._id, { reviewers: assignment.reviewers.filter((id) => id !== ownerId) }); counts.reviewerGrants++;
    }
    // Cohort enrolments: claimed ones by account, and any still unclaimed for the account's email, which would otherwise wait for it.
    const enrolments = new Map((await ctx.db.query("enrolments").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect()).map((row) => [row._id, row]));
    if (row.email) for (const enrolment of await ctx.db.query("enrolments").withIndex("by_email", (q) => q.eq("email", normalizeEmail(row.email))).collect()) {
      if (enrolment.ownerId === undefined) enrolments.set(enrolment._id, enrolment);
    }
    for (const id of enrolments.keys()) { await ctx.db.delete(id); counts.enrolments++; }
    for (const grant of await ctx.db.query("cohortMentors").withIndex("by_owner_cohort", (q) => q.eq("ownerId", ownerId)).collect()) { await ctx.db.delete(grant._id); counts.mentorGrants++; }
    // The card goes; its chapter year's counter does not, so its number is never given out again.
    for (const card of await ctx.db.query("memberCards").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect()) { await ctx.db.delete(card._id); counts.cards++; }
    for (const checkIn of await ctx.db.query("checkIns").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect()) { await ctx.db.delete(checkIn._id); counts.checkIns++; }
    for (const gathering of await ctx.db.query("gatherings").collect()) {
      if (!gathering.helpers.includes(ownerId)) continue;
      await ctx.db.patch(gathering._id, { helpers: gathering.helpers.filter((id) => id !== ownerId) }); counts.helperGrants++;
    }
    for (const request of await ctx.db.query("techSupportRequests").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect()) { await ctx.db.delete(request._id); counts.techSupportRequests++; }
    // Tech League: out of every team, as if leaving, so a captain's team gets a new captain or is flagged (league.removeRow).
    for (const row of await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect()) {
      const team = await ctx.db.get(row.teamId);
      if (team) await removeRow(ctx, team, row); else await ctx.db.delete(row._id);
      counts.leagueTeams++;
    }
    for (const participant of await ctx.db.query("leagueParticipants").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect()) { await ctx.db.delete(participant._id); counts.leagueParticipants++; }
    if (await clearPhoto(ctx, profile)) counts.photos++;
    for (const assignment of await ctx.db.query("roleAssignments").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect()) { await ctx.db.delete(assignment._id); counts.roleAssignments++; }
    Object.assign(counts, await deleteFlagRows(ctx, ownerId));
    // The member stays in the Discord server without the roles the site manages; the site's link goes, and the Discord
    // account row with the others below.
    counts.discordLinks = await removeLink(ctx, ownerId);
    for (const tries of await ctx.db.query("discordLinkTries").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).collect()) await ctx.db.delete(tries._id);
    await deleteProfile(ctx, profile._id);
    counts.sessions = await deleteAuthRows(ctx, "session", ownerId);
    counts.accounts = await deleteAuthRows(ctx, "account", ownerId);
    await ctx.runMutation(components.betterAuth.adapter.deleteOne, { input: { model: "user", where: [{ field: "_id", operator: "eq", value: ownerId }] } });
    await ctx.db.insert("accountDeletions", { deletedAt: Date.now(), deletedBy: actor.user._id, counts });
    await logAccess(ctx, { actorId: actor.user._id, targetId: ownerId, change: "deleted", from: row.protected ? "admin" : "member", to: "deleted" });
    return counts;
  },
});

/**
 * Member counts for the overview and for every option of the members filter, from the stored counts (#471): a profile
 * write costs each open staff page one document, not every profile. Counts every profile only until the first
 * `memberCounts:rebuild`.
 */
export const stats = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "members.view");
    const owners = await ownerIds(ctx);
    const [counted, roles] = await Promise.all([countedStats(ctx, owners), roleStats(ctx, owners)]);
    return { ...counted ?? await scanStats(ctx, owners), ...roles };
  },
});

/**
 * The Peran facet's counts (#702): each role that is given by hand (tag roles are not), by name, with how many members
 * hold it, and how many hold any. Owners hold every key without a role, so their rows don't count. Reads the roles (at
 * most 50) and every assignment.
 */
async function roleStats(ctx: QueryCtx, owners: Set<string>) {
  const [roles, rows] = await Promise.all([ctx.db.query("roles").collect(), ctx.db.query("roleAssignments").collect()]);
  const held = rows.filter((row) => !owners.has(row.ownerId));
  return {
    roles: roles.filter((role) => !role.tagDivision).map((role) => ({ id: role._id, name: role.name, members: new Set(held.filter((row) => row.roleId === role._id).map((row) => row.ownerId)).size }))
      .sort((a, b) => a.name.localeCompare(b.name, "id")),
    withRoles: new Set(held.map((row) => row.ownerId)).size,
  };
}

/** The counts from every onboarded profile: what `stats` did before #471, and the reference `memberCounts` is tested against. */
export async function scanStats(ctx: QueryCtx, owners: Set<string>): Promise<MemberStats> {
  const profiles = await ctx.db.query("memberProfiles").withIndex("by_completed", (q) => q.gt("completedAt", 0)).collect();
  const facts = profiles.map((profile) => filterFacts(profile, { owners, assigned: new Map() }));
  const count = (test: (fact: (typeof facts)[number]) => boolean) => facts.filter(test).length;
  return {
    members: profiles.length,
    core: count((fact) => fact.memberType === "core"),
    bod: count((fact) => fact.memberType === "bod"),
    deactivated: count((fact) => !fact.active),
    owners: count((fact) => fact.owner),
    unconfirmed: count((fact) => (fact.memberType === "core" || fact.memberType === "bod") && !fact.tagConfirmed),
    league: count((fact) => fact.league),
    divisions: Object.fromEntries(divisions.map((division) => [division, count((fact) => fact.division === division)])),
  };
}

async function target(ctx: MutationCtx, ownerId: string) {
  const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique();
  if (!profile?.completedAt) throw new ConvexError({ code: "NOT_FOUND", message: "Member tidak ditemukan." });
  return { profile, row: await memberRow(ctx, profile, await roleBook(ctx)) };
}

/** The old grants as the setters below read them, until #702 removes both. */
async function grantTarget(ctx: MutationCtx, ownerId: string) {
  const { profile, row } = await target(ctx, ownerId);
  return {
    profile, row: {
      ...row, role: row.role === "owner" ? "owner" as const : profile.role === "admin" ? "admin" as const : "member" as const,
      reviewer: Boolean(profile.appreciationReviewer), techSupportHandler: Boolean(profile.techSupportHandler),
      leagueDocumentReviewer: Boolean(profile.leagueDocumentReviewer), gogoModerator: Boolean(profile.gogoModerator),
    },
  };
}

export const setRole = mutation({
  args: { ownerId: v.string(), role: v.union(v.literal("admin"), v.literal("member")) },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "roles.manage");
    requireHolds(actor, await grantPermissions(ctx, "admin"));
    const { profile, row } = await grantTarget(ctx, args.ownerId);
    if (row.role === "owner") throw new ConvexError("Peran pemilik diatur lewat konfigurasi server.");
    if (row.role === args.role) return;
    if (args.role === "admin" && !row.active) throw new ConvexError("Aktifkan kembali akun ini sebelum menjadikannya admin.");
    await patchProfile(ctx, profile._id, { role: args.role === "admin" ? "admin" : undefined, accessUpdatedBy: actor.user._id });
    await mirrorGrant(ctx, args.ownerId, "admin", args.role === "admin", actor.user._id);
    await logAccess(ctx, { actorId: actor.user._id, targetId: args.ownerId, change: "role", from: row.role, to: args.role });
  },
});

/** Owners grant or revoke Apresiasi review for an active member. Owners and admins review by role. */
export const setReviewer = mutation({
  args: { ownerId: v.string(), reviewer: v.boolean() },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "roles.manage");
    requireHolds(actor, await grantPermissions(ctx, "appreciationReviewer"));
    const { profile, row } = await grantTarget(ctx, args.ownerId);
    if (row.role === "owner") throw new ConvexError("Pemilik sudah menjadi peninjau lewat konfigurasi server.");
    if (args.reviewer && row.role === "admin") throw new ConvexError("Admin sudah bisa meninjau apresiasi.");
    if (row.reviewer === args.reviewer) return;
    if (args.reviewer && !row.active) throw new ConvexError("Aktifkan kembali akun ini sebelum menjadikannya peninjau.");
    await patchProfile(ctx, profile._id, { appreciationReviewer: args.reviewer ? true : undefined, accessUpdatedBy: actor.user._id });
    await mirrorGrant(ctx, args.ownerId, "appreciationReviewer", args.reviewer, actor.user._id);
    await logAccess(ctx, { actorId: actor.user._id, targetId: args.ownerId, change: "reviewer", from: args.reviewer ? "off" : "on", to: args.reviewer ? "on" : "off" });
  },
});

/**
 * Owners grant or revoke the Tech Support queue for an active member, like Apresiasi review. Owners and admins handle it
 * by role, and confirmed Technical Core Team and BoD by tag; a grant to one of them still counts once they leave Technical.
 */
export const setTechSupportHandler = mutation({
  args: { ownerId: v.string(), handler: v.boolean() },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "roles.manage");
    requireHolds(actor, await grantPermissions(ctx, "techSupportHandler"));
    const { profile, row } = await grantTarget(ctx, args.ownerId);
    if (args.handler && row.role !== "member") throw new ConvexError("Admin dan pemilik sudah bisa mengelola antrean Tech Support.");
    if (row.techSupportHandler === args.handler) return;
    if (args.handler && !row.active) throw new ConvexError("Aktifkan kembali akun ini sebelum menjadikannya pengelola Tech Support.");
    await patchProfile(ctx, profile._id, { techSupportHandler: args.handler ? true : undefined, accessUpdatedBy: actor.user._id });
    await mirrorGrant(ctx, args.ownerId, "techSupportHandler", args.handler, actor.user._id);
    await logAccess(ctx, { actorId: actor.user._id, targetId: args.ownerId, change: "techSupportHandler", from: args.handler ? "off" : "on", to: args.handler ? "on" : "off" });
  },
});

/**
 * Owners grant or revoke the review of Tech League registration documents (#520) for an active member, like Apresiasi
 * review. Owners and admins review by role. The documents are personal data, so the grant and its end are logged.
 */
export const setLeagueDocumentReviewer = mutation({
  args: { ownerId: v.string(), reviewer: v.boolean() },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "roles.manage");
    requireHolds(actor, await grantPermissions(ctx, "leagueDocumentReviewer"));
    const { profile, row } = await grantTarget(ctx, args.ownerId);
    if (args.reviewer && row.role !== "member") throw new ConvexError("Admin dan pemilik sudah bisa memeriksa dokumen Tech League.");
    if (row.leagueDocumentReviewer === args.reviewer) return;
    if (args.reviewer && !row.active) throw new ConvexError("Aktifkan kembali akun ini sebelum menjadikannya pemeriksa dokumen.");
    await patchProfile(ctx, profile._id, { leagueDocumentReviewer: args.reviewer ? true : undefined, accessUpdatedBy: actor.user._id });
    await mirrorGrant(ctx, args.ownerId, "leagueDocumentReviewer", args.reviewer, actor.user._id);
    await logAccess(ctx, { actorId: actor.user._id, targetId: args.ownerId, change: "leagueDocumentReviewer", from: args.reviewer ? "off" : "on", to: args.reviewer ? "on" : "off" });
  },
});

/**
 * Owners grant or revoke Moderator Discord (#673): the Gogo page, its teachers included, for an active member or admin
 * (admins manage the rest of Gogo by role, but not the teachers). It opens nothing else. Logged like the other grants.
 */
export const setGogoModerator = mutation({
  args: { ownerId: v.string(), moderator: v.boolean() },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "roles.manage");
    requireHolds(actor, await grantPermissions(ctx, "gogoModerator"));
    const { profile, row } = await grantTarget(ctx, args.ownerId);
    if (args.moderator && row.role === "owner") throw new ConvexError("Pemilik sudah bisa mengelola Gogo.");
    if (row.gogoModerator === args.moderator) return;
    if (args.moderator && !row.active) throw new ConvexError("Aktifkan kembali akun ini sebelum menjadikannya moderator Discord.");
    await patchProfile(ctx, profile._id, { gogoModerator: args.moderator ? true : undefined, accessUpdatedBy: actor.user._id });
    await mirrorGrant(ctx, args.ownerId, "gogoModerator", args.moderator, actor.user._id);
    await logAccess(ctx, { actorId: actor.user._id, targetId: args.ownerId, change: "gogoModerator", from: args.moderator ? "off" : "on", to: args.moderator ? "on" : "off" });
  },
});

export const setActive = mutation({
  args: { ownerId: v.string(), active: v.boolean() },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "members.manage");
    if (args.ownerId === actor.user._id) throw new ConvexError("Kamu tidak bisa mengubah status akunmu sendiri.");
    const { profile, row } = await target(ctx, args.ownerId);
    if (row.role === "owner") throw new ConvexError("Akun pemilik tidak bisa dinonaktifkan dari dashboard.");
    // Deactivating keeps the account's roles but suspends every key they carry; reactivating brings them back.
    await requireNotProtected(ctx, actor, args.ownerId, profile);
    if (row.active === args.active) return;
    await patchProfile(ctx, profile._id, { deactivatedAt: args.active ? undefined : Date.now(), accessUpdatedBy: actor.user._id });
    await logAccess(ctx, { actorId: actor.user._id, targetId: args.ownerId, change: "active", from: args.active ? "deactivated" : "active", to: args.active ? "active" : "deactivated" });
    // Deactivation also takes the member off the Bogor Run boards; reactivation brings them back unless staff hid them.
    await syncBoardVisibility(ctx, args.ownerId, !args.active);
    // And takes every Discord role the site manages away, or gives them back (#243).
    await syncRolesOf(ctx, args.ownerId);
  },
});

/** Staff set a member's community tag (Member, Core Team or BoD, with a division), the only way to set one other than Member. */
export const setMemberType = mutation({
  args: { ownerId: v.string(), memberType, division: v.string() },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "members.manage");
    const { profile } = await target(ctx, args.ownerId);
    const division = args.memberType === "member" ? "" : args.division.trim();
    const errors = validateStaffRole({ memberType: args.memberType, division });
    if (Object.keys(errors).length) throw new ConvexError(Object.values(errors)[0]!);
    // A confirmed Core Team or BoD tag brings its division's tag roles, so changing which one counts as giving and taking them.
    const [was, will] = [tagDivisionOf(profile), tagDivisionOf({ ...profile, memberType: args.memberType, division: division || undefined, tagConfirmedAt: 1 })];
    if (was !== will) requireHolds(actor, [...await tagRolesOf(ctx, was), ...await tagRolesOf(ctx, will)].flatMap((role) => role.permissions));
    const from = tagValue(profile.memberType, profile.division), to = tagValue(args.memberType, division || undefined);
    // Saving from the dashboard also confirms the tag, so saving it unchanged is how staff confirm a self-declared one.
    await patchProfile(ctx, profile._id, { memberType: args.memberType, division: division || undefined, tagConfirmedAt: Date.now(), tagConfirmedBy: actor.user._id });
    if (from !== to) await logAccess(ctx, { actorId: actor.user._id, targetId: args.ownerId, change: "memberType", from, to });
    else if (!profile.tagConfirmedAt) await logAccess(ctx, { actorId: actor.user._id, targetId: args.ownerId, change: "tagConfirmed", from: "unconfirmed", to });
    // A confirmed tag brings its Discord roles (#243).
    await syncRolesOf(ctx, args.ownerId);
  },
});

/**
 * Holders of `members.manage` correct a member's profile answers from the member page (#235), under the rule of the
 * other tools there: only owners correct accounts that change other people's access, and no one an owner or themselves
 * (members edit their own on Profil).
 * Onboarding's rules and the revision check apply, as in the member's own edit. Each correction is logged with the
 * fields it changed, not their values; a correction that changes nothing is not logged.
 */
export const correctProfile = mutation({
  args: { ownerId: v.string(), revision: v.number(), values: profileValues },
  handler: async (ctx, { ownerId, revision, values }) => {
    const actor = await requirePermission(ctx, "members.manage");
    if (ownerId === actor.user._id) throw new ConvexError("Ubah profilmu sendiri dari halaman Profil.");
    const { profile, row } = await target(ctx, ownerId);
    if (row.role === "owner") throw new ConvexError("Profil pemilik tidak bisa dikoreksi dari dashboard.");
    await requireNotProtected(ctx, actor, ownerId, profile);
    const edit = await editProfile(ctx, profile, revision, values);
    const fields = edit.changed.join(",");
    if (fields) await logAccess(ctx, { actorId: actor.user._id, targetId: ownerId, change: "profile", from: fields, to: fields });
    return { revision: edit.profile.revision };
  },
});
