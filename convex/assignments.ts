import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internalMutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { mutation, requireUploadsOpen } from "./functions";
import { scheduled } from "./cronTasks";
import type { Doc, Id } from "./_generated/dataModel";
import { authComponent, emailsOf, isOwner } from "./auth";
import { can, forbidden, holdersOf, holdsByRole, ownerIds, requireMember, requireMemberPermissions, requirePermission } from "./access";
import type { Permission } from "../src/lib/permissions";
import { memberType } from "./schema";
import { logAccess } from "./accessLog";
import { enrolledRoles, mentoredRoles, mentors } from "./cohorts";
import { storedFileInUse } from "./photos";
import { memberOptions } from "./memberOptions";
import { inCohortRoles } from "../src/lib/cohort";
import { parseRichDoc, richField, richLength, richText } from "../src/lib/rich-text";
import { assignmentAudience, assignmentListFilters, assignmentLimits, assignmentMaxScore, cleanFileName, fileProblem, fromJakartaInput, inAudience, isLate, isStaleReview, matchesAssignment, maxSlugLength, memberTaskTabs, maxSubmissionFiles, normalizeAssignment, parseRubric, pendingFileLifetime, reservedSlugs, slugify, submissionFilters, submissionState, validateAssignment, type RubricScore, type AssignmentListFilter, type SubmissionFilter } from "../src/lib/assignment";
import { pageSlice } from "../src/lib/member-table";
import { flagPointsOf, normalizeFlag, parseFlagPoints, validateFlag, type FlagInput } from "../src/lib/flag-task";
import { checkFlag, flagOf, flagSummary, removeFlagRows, setFlag, solveOf, solvesOf, type FlagResult } from "./flags";

// `slug`, `maxScore`, `rubric` and `audience` are optional so a tab loaded before they existed can still save; they are then derived (title), defaulted (100, Member) or empty.
// An update without `audience` keeps the current one, and one without `cohortId` keeps the current target; null targets community tags.
// `flag` makes a flag task on create (#240); an update of a flag task without it keeps the flag and points, and the kind never changes.
// `noDue` saves no deadline (#276) and an update with it removes the deadline; `dueAt` is then ignored. A tab without it needs a date.
// `descriptionDoc` is the instructions' rich-text JSON (#288), which the stored plain `description` is rebuilt from. A tab from
// before it sends plain text only, which clears the stored document, as with a submission's `answerDoc`.
const assignmentInput = v.object({
  title: v.string(), slug: v.optional(v.string()), description: v.string(), descriptionDoc: v.optional(v.string()), dueAt: v.string(), noDue: v.optional(v.boolean()), maxScore: v.optional(v.string()),
  rubric: v.optional(v.array(v.object({ name: v.string(), max: v.string() }))), audience: v.optional(v.array(memberType)),
  cohortId: v.optional(v.union(v.id("cohorts"), v.null())), cohortRoles: v.optional(v.array(v.string())),
  flag: v.optional(v.object({ flag: v.string(), maxPoints: v.string(), minPoints: v.string(), decrement: v.string() })),
});

function notFound(): never { throw new ConvexError({ code: "NOT_FOUND", message: "Tugas tidak ditemukan." }); }
function closed(): never { throw new ConvexError({ code: "CLOSED", message: "Pengumpulan tugas ini sudah ditutup." }); }
function conflict(): never {
  throw new ConvexError({ code: "CONFLICT", message: "Data ini berubah di tab atau perangkat lain. Muat ulang untuk memakai versi terbaru." });
}

function cleanAssignment(values: { title: string; slug?: string; description: string; descriptionDoc?: string; dueAt: string; noDue?: boolean; maxScore?: string; rubric?: { name: string; max: string }[]; audience?: Doc<"assignments">["audience"]; cohortId?: Id<"cohorts"> | null; cohortRoles?: string[] }) {
  const input = { ...values, slug: values.slug ?? "", maxScore: values.maxScore ?? "", rubric: values.rubric ?? [] };
  const errors = validateAssignment(input);
  if (Object.keys(errors).length) throw new ConvexError({ code: "VALIDATION", message: "Lengkapi isian yang ditandai.", fields: errors });
  const clean = normalizeAssignment(input);
  const rubric = clean.rubric!.length ? parseRubric(clean.rubric!) : undefined;
  return {
    // Without a deadline `dueAt` is undefined: insert leaves the field out, and patch removes it.
    // Without a document (an older tab, or instructions with no text) `descriptionDoc` is undefined, so patch removes it.
    values: { title: clean.title, slug: clean.slug, description: clean.description, descriptionDoc: clean.descriptionDoc, dueAt: clean.noDue ? undefined : fromJakartaInput(clean.dueAt), maxScore: Number(clean.maxScore), rubric, audience: clean.audience! },
    cohortRoles: clean.cohortRoles ?? [],
  };
}

/** A flag task's flag and points, checked like the other fields. Flag tasks carry no score or rubric. */
function cleanFlag(input: FlagInput) {
  const errors = validateFlag(input);
  if (Object.keys(errors).length) throw new ConvexError({ code: "VALIDATION", message: "Lengkapi isian flag yang ditandai.", fields: errors });
  return { flag: normalizeFlag(input).flag, fields: { kind: "flag" as const, ...parseFlagPoints(input), maxScore: undefined, rubric: undefined } };
}

/**
 * The cohort and roles a task is for, checked against the cohort. Choosing every role is stored as no roles, which means
 * all of them, including a role added later. Without a cohort the task goes to its community tags.
 */
async function cohortTarget(ctx: MutationCtx, cohortId: Id<"cohorts"> | null | undefined, roles: string[]) {
  if (!cohortId) return { cohortId: undefined, cohortRoles: undefined };
  const cohort = await ctx.db.get(cohortId);
  if (!cohort) throw new ConvexError({ code: "VALIDATION", message: "Program tidak ditemukan.", fields: { cohortId: "Program tidak ditemukan." } });
  const keys = cohort.roles.map((role) => role.key);
  const unknown = roles.find((role) => !keys.includes(role));
  if (unknown) throw new ConvexError({ code: "VALIDATION", message: `Peran “${unknown}” tidak ada di ${cohort.name}.`, fields: { cohortRoles: "Muat ulang untuk memakai peran terbaru." } });
  return { cohortId, cohortRoles: keys.every((key) => roles.includes(key)) ? undefined : keys.filter((key) => roles.includes(key)) };
}

/** The cohort a task is for, with its roles, so its badge can say "Untuk GDGoC Catalyst 2026/27 · Hacker"; null for a community task. */
async function cohortOf(ctx: QueryCtx, assignment: Doc<"assignments">) {
  const cohort = assignment.cohortId ? await ctx.db.get(assignment.cohortId) : null;
  return cohort && { name: cohort.name, slug: cohort.slug, roles: cohort.roles };
}

type Held = { permissions: ReadonlySet<Permission> };
type Reach = Held & { profile: Doc<"memberProfiles"> | null; enrolled: Map<Id<"cohorts">, string> };

/** The keys that put an account above the tasks: it sets or reviews every one, so it sees all of them and solves none. */
const everyTask: readonly Permission[] = ["assignments.manage", "assignments.review"];
const seesEveryTask = (access: Held) => everyTask.some((key) => can(access, key));

/** An account's access plus its active enrolments (cohort → role), loaded once for every `reaches` check. */
async function reachOf<A extends Held & { profile: Doc<"memberProfiles"> | null; user: { _id: string } }>(ctx: QueryCtx | MutationCtx, access: A): Promise<A & Reach> {
  return { ...access, enrolled: await enrolledRoles(ctx, access.user._id) };
}

/**
 * Whether this account may see and submit to the assignment: holders of `assignments.manage` or `assignments.review` see every assignment. A cohort assignment goes to that
 * cohort's active participants with one of its roles; any other goes to the members of its community tags.
 */
function reaches(assignment: Doc<"assignments">, access: Reach) {
  if (seesEveryTask(access)) return true;
  if (assignment.cohortId) {
    const role = access.enrolled.get(assignment.cohortId);
    return role !== undefined && inCohortRoles(assignment, role);
  }
  return inAudience(assignment, access.profile?.memberType);
}

/**
 * Holders of `assignments.review`, a reviewer staff added to this assignment, or a mentor of one of its cohort roles. Flag
 * tasks grade themselves, so only `assignments.review`.
 */
async function canReview(ctx: QueryCtx | MutationCtx, assignment: Doc<"assignments">, access: Held & { user: { _id: string } }) {
  if (can(access, "assignments.review")) return true;
  if (assignment.kind === "flag") return false;
  if ((assignment.reviewers ?? []).includes(access.user._id)) return true;
  return Boolean(assignment.cohortId) && mentors(assignment, await mentoredRoles(ctx, access.user._id));
}

/** Display name for an account: the onboarding name, else the Google name. */
async function nameOf(ctx: QueryCtx | MutationCtx, ownerId: string) {
  const [profile, user] = await Promise.all([
    ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique(),
    authComponent.getAnyUserById(ctx, ownerId),
  ]);
  return { name: profile?.fullName || user?.name || "Member", email: user?.email ?? "", campus: profile?.campus ?? "" };
}

/** The review fields a member or reviewer sees on a submission. */
async function reviewView(ctx: QueryCtx | MutationCtx, submission: Doc<"assignmentSubmissions">) {
  return {
    score: submission.score ?? null, breakdown: submission.breakdown ?? null, feedback: submission.feedback ?? null, feedbackDoc: submission.feedbackDoc ?? null, reviewedAt: submission.reviewedAt ?? null,
    reviewerName: submission.reviewedBy ? (await nameOf(ctx, submission.reviewedBy)).name : null,
    stale: isStaleReview(submission), revisionRequestedAt: submission.revisionRequestedAt ?? null,
  };
}

export const maxReviewers = 10;

/**
 * A holder of `assignments.review`, or an active, onboarded member who reviews this assignment: added as its reviewer, or
 * a mentor of one of its cohort roles. `staff` (the key) decides what the others do not get: emails.
 */
async function requireReviewer(ctx: QueryCtx | MutationCtx, id: Id<"assignments">) {
  const access = await requireMemberPermissions(ctx);
  const assignment = await ctx.db.get(id);
  if (!assignment) notFound();
  const staff = can(access, "assignments.review");
  if (!(await canReview(ctx, assignment, access))) {
    throw new ConvexError({ code: "FORBIDDEN", message: "Akses ini hanya untuk pemegang izin “Nilai semua tugas” dan penilai tugas ini." });
  }
  return { ...access, assignment, staff };
}

async function submissionFor(ctx: QueryCtx | MutationCtx, id: Id<"assignmentSubmissions">) {
  const submission = await ctx.db.get(id);
  if (!submission) throw new ConvexError({ code: "NOT_FOUND", message: "Kiriman tidak ditemukan." });
  return submission;
}

async function slugOwner(ctx: QueryCtx | MutationCtx, slug: string) {
  return ctx.db.query("assignmentSlugs").withIndex("by_slug", (q) => q.eq("slug", slug)).unique();
}

/** The requested slug, or the first free `-2`, `-3`… variant. A slug this assignment used before stays its own. */
async function availableSlug(ctx: QueryCtx | MutationCtx, requested: string, id?: Id<"assignments">) {
  const base = slugify(requested) || "tugas";
  for (let n = 1; n <= 500; n++) {
    const suffix = n === 1 ? "" : `-${n}`;
    const candidate = base.slice(0, maxSlugLength - suffix.length).replace(/-+$/, "") + suffix;
    if (reservedSlugs.includes(candidate)) continue;
    const owner = await slugOwner(ctx, candidate);
    if (!owner || owner.assignmentId === id) return candidate;
  }
  throw new ConvexError("Slug ini sudah terlalu sering dipakai. Pilih slug lain.");
}

async function claimSlug(ctx: MutationCtx, id: Id<"assignments">, slug: string) {
  if (!(await slugOwner(ctx, slug))) await ctx.db.insert("assignmentSlugs", { slug, assignmentId: id });
}

async function findAssignment(ctx: QueryCtx, slugOrId: string) {
  const bySlug = await slugOwner(ctx, slugOrId);
  const id = bySlug?.assignmentId ?? ctx.db.normalizeId("assignments", slugOrId);
  return id ? ctx.db.get(id) : null;
}

/**
 * Up to `limit` tasks of one status by deadline in `order`, then up to `limit` without a deadline (#276), oldest first
 * for "asc". The index puts a missing deadline before every date, so the two are read as separate ranges.
 */
export async function byStatusDue(ctx: QueryCtx, status: Doc<"assignments">["status"], order: "asc" | "desc", limit?: number) {
  const dated = ctx.db.query("assignments").withIndex("by_status_due", (q) => q.eq("status", status).gt("dueAt", undefined)).order(order);
  const undated = ctx.db.query("assignments").withIndex("by_status_due", (q) => q.eq("status", status).eq("dueAt", undefined)).order(order);
  const [withDue, withoutDue] = await Promise.all(limit === undefined ? [dated.collect(), undated.collect()] : [dated.take(limit), undated.take(limit)]);
  return [...withDue, ...withoutDue];
}

async function submissionsOf(ctx: QueryCtx | MutationCtx, id: Id<"assignments">) {
  return ctx.db.query("assignmentSubmissions").withIndex("by_assignment_submitted", (q) => q.eq("assignmentId", id)).collect();
}

async function fileView(ctx: QueryCtx, file: Doc<"submissionFiles">) {
  return { _id: file._id, name: file.name, size: file.size, contentType: file.contentType, attached: Boolean(file.submissionId), url: await ctx.storage.getUrl(file.storageId) };
}

async function attachedFiles(ctx: QueryCtx | MutationCtx, submissionId: Id<"assignmentSubmissions">) {
  return ctx.db.query("submissionFiles").withIndex("by_submission", (q) => q.eq("submissionId", submissionId)).collect();
}

async function removeFiles(ctx: MutationCtx, files: Doc<"submissionFiles">[]) {
  for (const file of files) {
    await ctx.storage.delete(file.storageId);
    await ctx.db.delete(file._id);
  }
}

// ——— Administrators ———

/** A task as staff list it: its cohort, and how many submitted, came late, were reviewed, or solved a flag task. */
async function withCounts(ctx: QueryCtx, assignment: Doc<"assignments">) {
  const submissions = await submissionsOf(ctx, assignment._id);
  return {
    ...assignment, cohort: await cohortOf(ctx, assignment), submissionCount: submissions.length,
    solveCount: assignment.kind === "flag" ? (await solvesOf(ctx, assignment._id)).length : 0, lateCount: submissions.filter((item) => isLate(item.submittedAt, assignment.dueAt)).length,
    reviewedCount: submissions.filter((item) => submissionState(item) === "reviewed").length,
  };
}

/** The most recently changed tasks, a cursor page at a time, for the overview's recent tasks. */
export const adminList = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    // A role that only reviews lists every task too, to open the ones to review (#700); changing them needs assignments.manage.
    const access = await requireMemberPermissions(ctx);
    if (!seesEveryTask(access)) throw forbidden("assignments.manage");
    const result = await ctx.db.query("assignments").withIndex("by_updated").order("desc").paginate(paginationOpts);
    return { ...result, page: await Promise.all(result.page.map((assignment) => withCounts(ctx, assignment))) };
  },
});

/**
 * Kelola tugas (#685): one page of every task, most recently changed first, by status with each tab's count after the
 * search, which matches the title or slug. Tasks number in the hundreds at most, so they are read in one range and
 * filtered here; counts are read for the page's tasks only, and each row carries the start of its instructions, not
 * the whole document. The same keys as `adminList`.
 */
export const staffList = query({
  args: { search: v.string(), status: v.union(...assignmentListFilters.map((value) => v.literal(value))), page: v.number(), pageSize: v.number() },
  handler: async (ctx, { search, status, page, pageSize }) => {
    const access = await requireMemberPermissions(ctx);
    if (!seesEveryTask(access)) throw forbidden("assignments.manage");
    const all = await ctx.db.query("assignments").withIndex("by_updated").order("desc").collect();
    const found = all.filter((assignment) => matchesAssignment(assignment, search.slice(0, 80)));
    const counts = Object.fromEntries(assignmentListFilters.map((value) => [value, found.filter((assignment) => value === "all" || assignment.status === value).length])) as Record<AssignmentListFilter, number>;
    const matching = found.filter((assignment) => status === "all" || assignment.status === status);
    const slice = pageSlice(matching.length, page, pageSize);
    const rows = await Promise.all(matching.slice(slice.start, slice.end).map(async (assignment) => {
      const row = await withCounts(ctx, assignment);
      return {
        _id: row._id, slug: row.slug, title: row.title, summary: row.description.slice(0, 220), status: row.status, kind: row.kind, audience: row.audience,
        cohort: row.cohort, cohortRoles: row.cohortRoles, dueAt: row.dueAt, submissionCount: row.submissionCount, solveCount: row.solveCount,
        lateCount: row.lateCount, reviewedCount: row.reviewedCount,
      };
    }));
    return { rows, total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount, counts };
  },
});

/** The slug a create or update would receive, for live feedback in the form. */
export const slugPreview = query({
  args: { slug: v.string(), id: v.optional(v.id("assignments")) },
  handler: async (ctx, { slug, id }) => {
    await requirePermission(ctx, "assignments.manage");
    return availableSlug(ctx, slug.slice(0, 200), id);
  },
});

export const create = mutation({
  args: { values: assignmentInput, publish: v.boolean() },
  handler: async (ctx, { values, publish }) => {
    const { user } = await requirePermission(ctx, "assignments.manage");
    const now = Date.now();
    const { values: clean, cohortRoles } = cleanAssignment(values);
    const flag = values.flag && cleanFlag(values.flag);
    const slug = await availableSlug(ctx, clean.slug);
    const id = await ctx.db.insert("assignments", {
      ...clean, ...flag?.fields, ...(await cohortTarget(ctx, values.cohortId, cohortRoles)), slug, status: publish ? "published" : "draft", revision: 0,
      createdBy: user._id, createdAt: now, updatedAt: now, ...(publish ? { publishedAt: now } : {}),
    });
    await claimSlug(ctx, id, slug);
    if (flag) await setFlag(ctx, id, flag.flag, user._id);
    return id;
  },
});

export const update = mutation({
  args: { id: v.id("assignments"), revision: v.number(), values: assignmentInput },
  handler: async (ctx, args) => {
    const { user } = await requirePermission(ctx, "assignments.manage");
    const doc = await ctx.db.get(args.id);
    if (!doc) notFound();
    const { values: clean, cohortRoles } = cleanAssignment(args.values);
    if (args.values.flag && doc.kind !== "flag") throw new ConvexError({ code: "VALIDATION", message: "Jenis tugas tidak bisa diubah setelah dibuat." });
    // A flag task keeps its flag and points when the tab sends none; new points apply to later solves only.
    const stored = doc.kind === "flag" ? await flagOf(ctx, doc._id) : null;
    const flag = doc.kind !== "flag" ? null : args.values.flag ? cleanFlag(args.values.flag)
      : { flag: stored?.flag ?? "", fields: { kind: "flag" as const, ...flagPointsOf(doc), maxScore: undefined, rubric: undefined } };
    // Keep the current slug unless a different one was requested.
    const slug = args.values.slug === undefined && doc.slug ? doc.slug : await availableSlug(ctx, clean.slug, doc._id);
    // A tab from before audiences or cohorts sends none; it must not move the assignment to the default.
    const target = args.values.cohortId === undefined ? { cohortId: doc.cohortId, cohortRoles: doc.cohortRoles } : await cohortTarget(ctx, args.values.cohortId, cohortRoles);
    const values = { ...clean, ...flag?.fields, slug, audience: args.values.audience === undefined ? assignmentAudience(doc) : clean.audience, ...target };
    if (doc.revision !== args.revision) {
      // A retried request after an acknowledged write is not a conflict.
      if (doc.title === values.title && doc.slug === values.slug && doc.description === values.description && doc.descriptionDoc === values.descriptionDoc && doc.dueAt === values.dueAt && (flag || assignmentMaxScore(doc) === values.maxScore) && JSON.stringify(doc.rubric ?? null) === JSON.stringify(values.rubric ?? null) && JSON.stringify(assignmentAudience(doc)) === JSON.stringify(values.audience)
        && doc.cohortId === values.cohortId && JSON.stringify(doc.cohortRoles ?? null) === JSON.stringify(values.cohortRoles ?? null)
        && (!flag || (JSON.stringify(flagPointsOf(doc)) === JSON.stringify(flagPointsOf({ ...doc, ...flag.fields })) && stored?.flag === flag.flag))) return doc.slug;
      conflict();
    }
    await ctx.db.patch(doc._id, { ...values, revision: doc.revision + 1, updatedAt: Date.now() });
    await claimSlug(ctx, doc._id, slug);
    if (flag) await setFlag(ctx, doc._id, flag.flag, user._id);
    return slug;
  },
});

export const setStatus = mutation({
  args: { id: v.id("assignments"), revision: v.number(), status: v.union(v.literal("draft"), v.literal("published"), v.literal("closed")) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "assignments.manage");
    const doc = await ctx.db.get(args.id);
    if (!doc) notFound();
    if (doc.status === args.status) return;
    if (doc.revision !== args.revision) conflict();
    if (args.status === "draft" && (await submissionsOf(ctx, doc._id)).length) {
      throw new ConvexError("Tugas yang sudah menerima kiriman tidak bisa dikembalikan ke draft. Tutup tugas untuk menghentikan pengumpulan.");
    }
    if (args.status === "draft" && (await solvesOf(ctx, doc._id)).length) {
      throw new ConvexError("Tugas yang sudah dipecahkan tidak bisa dikembalikan ke draft. Tutup tugas untuk menghentikan pengumpulan flag.");
    }
    const now = Date.now();
    await ctx.db.patch(doc._id, { status: args.status, revision: doc.revision + 1, updatedAt: now, publishedAt: doc.publishedAt ?? (args.status === "published" ? now : undefined) });
  },
});

export const remove = mutation({
  args: { id: v.id("assignments"), revision: v.number() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "assignments.manage");
    const doc = await ctx.db.get(args.id);
    if (!doc) return;
    if (doc.revision !== args.revision) conflict();
    if ((await submissionsOf(ctx, doc._id)).length) throw new ConvexError("Tugas yang sudah menerima kiriman tidak bisa dihapus. Tutup tugas sebagai gantinya.");
    if ((await solvesOf(ctx, doc._id)).length) throw new ConvexError("Tugas yang sudah dipecahkan tidak bisa dihapus. Tutup tugas sebagai gantinya.");
    await removeFiles(ctx, await ctx.db.query("submissionFiles").withIndex("by_assignment", (q) => q.eq("assignmentId", doc._id)).collect());
    await removeFlagRows(ctx, doc._id);
    for (const slug of await ctx.db.query("assignmentSlugs").withIndex("by_assignment", (q) => q.eq("assignmentId", doc._id)).collect()) await ctx.db.delete(slug._id);
    await ctx.db.delete(doc._id);
  },
});

/**
 * A task's submissions (#685), newest first, a page at a time: by review state, with each tab's count after the search,
 * which matches the member's name. They are read in one range, as the task's counts already are; names, files and the
 * reviewer are read for the page only. Emails are for `assignments.review` only.
 */
export const submissions = query({
  args: { id: v.id("assignments"), search: v.string(), review: v.union(...submissionFilters.map((value) => v.literal(value))), page: v.number(), pageSize: v.number() },
  handler: async (ctx, { id, search, review, page, pageSize }) => {
    const { assignment, staff } = await requireReviewer(ctx, id);
    const all = await ctx.db.query("assignmentSubmissions").withIndex("by_assignment_submitted", (q) => q.eq("assignmentId", id)).order("desc").collect();
    const term = search.trim().slice(0, 80);
    const named = term ? new Set((await ctx.db.query("memberProfiles").withSearchIndex("search_name", (q) => q.search("fullName", term)).take(256)).map((profile) => profile.ownerId)) : null;
    const found = named ? all.filter((submission) => named.has(submission.ownerId)) : all;
    const counts: Record<SubmissionFilter, number> = { all: found.length, waiting: 0, reviewed: 0, revision: 0 };
    for (const submission of found) counts[submissionState(submission)]++;
    const matching = review === "all" ? found : found.filter((submission) => submissionState(submission) === review);
    const slice = pageSlice(matching.length, page, pageSize);
    return {
      rows: await Promise.all(matching.slice(slice.start, slice.end).map(async (submission) => {
        const [who, files, reviewed] = await Promise.all([nameOf(ctx, submission.ownerId), attachedFiles(ctx, submission._id), reviewView(ctx, submission)]);
        return {
          _id: submission._id, revision: submission.revision, answer: submission.answer, answerDoc: submission.answerDoc ?? null, submittedAt: submission.submittedAt, late: isLate(submission.submittedAt, assignment.dueAt),
          ...who, email: staff ? who.email : "", ...reviewed,
          files: await Promise.all(files.map((file) => fileView(ctx, file))),
        };
      })),
      total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount, counts,
      submitted: all.length, late: all.filter((submission) => isLate(submission.submittedAt, assignment.dueAt)).length,
    };
  },
});

/** One page of the CSV export: what the staff list shows, without answers or file URLs. Emails are included for `members.export` only, since the file leaves the dashboard. */
export const exportPage = query({
  args: { id: v.id("assignments"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { id, paginationOpts }) => {
    const { assignment, ...access } = await requireReviewer(ctx, id);
    const includesEmail = can(access, "members.export");
    const result = await ctx.db.query("assignmentSubmissions").withIndex("by_assignment_submitted", (q) => q.eq("assignmentId", id)).paginate(paginationOpts);
    return {
      ...result, includesEmail,
      page: await Promise.all(result.page.map(async (submission) => {
        const [who, files, review] = await Promise.all([nameOf(ctx, submission.ownerId), attachedFiles(ctx, submission._id), reviewView(ctx, submission)]);
        return {
          name: who.name, email: includesEmail ? who.email : "", campus: who.campus,
          submittedAt: submission.submittedAt, late: isLate(submission.submittedAt, assignment.dueAt), ...review, fileNames: files.map((file) => file.name),
        };
      })),
    };
  },
});

type Missing = { key: string; ownerId: string | null; name: string; email: string; campus: string; unclaimed: boolean };

/**
 * Who is expected to submit and has not, by name. A community task expects active, onboarded members of its audience. A
 * cohort task counts from the roster: its roles' active participants, including those who have not signed in yet
 * (`unclaimed`, shown as "Belum masuk"), with the roster's email. Owners, accounts whose roles set or review every task, and
 * this assignment's reviewers are not expected to submit, so they are left out of both counts. Owners come from the
 * allowlist (`ownerIds`), so no member's sign-in account is read here; a community member's email is left for the caller.
 */
async function missingOf(ctx: QueryCtx, assignment: Doc<"assignments">) {
  // A flag task is solved, not submitted; staff see its solves instead (#240).
  if (assignment.kind === "flag") return { active: 0, missing: [] as Missing[] };
  // Those who set or review every task are not expected to hand one in.
  const [aboveTasks, owners, submissions] = await Promise.all([holdersOf(ctx, everyTask), ownerIds(ctx), submissionsOf(ctx, assignment._id)]);
  // This assignment's reviewers judge it rather than submit to it.
  const reviewers = new Set(assignment.reviewers ?? []);
  const submitted = new Set(submissions.map((item) => item.ownerId));
  const missing: Missing[] = [];
  let active = 0;
  const cohortId = assignment.cohortId;
  if (cohortId) {
    const rows = (await ctx.db.query("enrolments").withIndex("by_cohort_email", (q) => q.eq("cohortId", cohortId)).collect())
      .filter((row) => row.status === "active" && inCohortRoles(assignment, row.role) && !(row.ownerId && reviewers.has(row.ownerId)));
    for (const row of rows) {
      const profile = row.ownerId ? await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", row.ownerId!)).unique() : null;
      if (profile?.deactivatedAt) continue;
      active++;
      if (row.ownerId && submitted.has(row.ownerId)) continue;
      missing.push({ key: row._id, ownerId: row.ownerId ?? null, name: profile?.fullName || row.name, email: row.email, campus: profile?.campus ?? "", unclaimed: !row.ownerId });
    }
  } else {
    const profiles = await ctx.db.query("memberProfiles").withIndex("by_completed", (q) => q.gt("completedAt", 0)).collect();
    for (const profile of profiles) {
      if (profile.deactivatedAt || owners.has(profile.ownerId) || aboveTasks(profile.ownerId, profile) || reviewers.has(profile.ownerId) || !inAudience(assignment, profile.memberType)) continue;
      active++;
      if (!submitted.has(profile.ownerId)) missing.push({ key: profile.ownerId, ownerId: profile.ownerId, name: profile.fullName, email: "", campus: profile.campus, unclaimed: false });
    }
  }
  missing.sort((a, b) => a.name.localeCompare(b.name, "id"));
  return { active, missing };
}

/** These rows' emails for `assignments.review`, from the roster or in one call to the auth component; none for others. */
async function withEmails(ctx: QueryCtx, rows: Missing[], staff: boolean) {
  const emails = staff ? await emailsOf(ctx, rows.flatMap((row) => !row.email && row.ownerId ? [row.ownerId] : [])) : new Map<string, string>();
  return rows.map(({ ownerId, ...row }) => ({ ...row, email: staff ? row.email || emails.get(ownerId ?? "") || "" : "" }));
}

/**
 * Who has not submitted (`missingOf`), a page at a time (#685), with each row's email for `assignments.review` only, read
 * for the page's rows.
 */
export const missing = query({
  args: { id: v.id("assignments"), page: v.number(), pageSize: v.number() },
  handler: async (ctx, { id, page, pageSize }) => {
    const { staff, assignment } = await requireReviewer(ctx, id);
    const { active, missing } = await missingOf(ctx, assignment);
    const slice = pageSlice(missing.length, page, pageSize);
    return {
      active, submitted: active - missing.length, total: missing.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
      rows: await withEmails(ctx, missing.slice(slice.start, slice.end), staff),
    };
  },
});

/** Everyone who has not submitted, by name, as "Salin daftar" copies them: with emails for `assignments.review` only. */
export const missingContacts = query({
  args: { id: v.id("assignments") },
  handler: async (ctx, { id }) => {
    const { staff, assignment } = await requireReviewer(ctx, id);
    return (await withEmails(ctx, (await missingOf(ctx, assignment)).missing, staff)).map(({ name, email }) => ({ name, email }));
  },
});

/**
 * Feedback or a revision note as the review form sends it: the editor's document (#288), whose plain text is rebuilt from
 * it, or plain text alone from a tab loaded before the editor, which clears a stored document.
 */
function feedbackOf(text: string, json: string | undefined) {
  const rich = json === undefined ? undefined : richField(json);
  if (rich === null) throw new ConvexError("Format umpan balik tidak dikenali. Muat ulang halaman, lalu coba lagi.");
  const feedback = rich ? rich.text : text.trim();
  if ((rich?.length ?? feedback.length) > assignmentLimits.feedback) throw new ConvexError(`Umpan balik maksimal ${assignmentLimits.feedback} karakter.`);
  return { feedback, feedbackDoc: rich?.json };
}

/** Score and/or feedback for one submission. The latest review is kept on the submission; every review is kept in submissionReviews. */
export const review = mutation({
  // With a rubric, `points` (one per criterion, in order) is the way to score: they are stored with their criteria as `breakdown` and `score` becomes their sum. Without one, `score` is given directly.
  args: { submissionId: v.id("assignmentSubmissions"), submissionRevision: v.number(), score: v.optional(v.number()), points: v.optional(v.array(v.number())), feedback: v.string(), feedbackDoc: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const submission = await submissionFor(ctx, args.submissionId);
    const { user, assignment } = await requireReviewer(ctx, submission.assignmentId);
    // The reviewer graded what they saw; a resubmission since then needs a fresh look, not a silent overwrite.
    if (submission.revision !== args.submissionRevision) throw new ConvexError({ code: "CONFLICT", message: "Member memperbarui kirimannya setelah halaman ini dimuat. Muat ulang untuk menilai versi terbaru." });
    const { feedback, feedbackDoc } = feedbackOf(args.feedback, args.feedbackDoc);
    const maxScore = assignmentMaxScore(assignment);
    let score = args.score;
    let breakdown: RubricScore[] | undefined;
    const rubric = assignment.rubric ?? [];
    if (rubric.length) {
      if (args.points !== undefined) {
        if (args.points.length !== rubric.length) throw new ConvexError({ code: "CONFLICT", message: `Rubrik tugas ini punya ${rubric.length} kriteria. Muat ulang halaman untuk memakai rubrik terbaru.` });
        breakdown = args.points.map((points, index) => {
          const criterion = rubric[index];
          if (!Number.isInteger(points) || points < 0 || points > criterion.max) throw new ConvexError(`Poin "${criterion.name}" harus bilangan bulat 0 sampai ${criterion.max}.`);
          return { ...criterion, points };
        });
        score = breakdown.reduce((sum, entry) => sum + entry.points, 0);
      } else if (args.score !== undefined) {
        throw new ConvexError({ code: "VALIDATION", message: "Tugas ini memakai rubrik. Isi poin tiap kriteria, bukan satu nilai total." });
      }
    } else if (args.points !== undefined) {
      // The rubric was removed after the reviewer loaded the page.
      throw new ConvexError({ code: "CONFLICT", message: "Tugas ini tidak lagi memakai rubrik. Muat ulang halaman untuk memakai versi terbaru." });
    }
    if (score !== undefined && (!Number.isInteger(score) || score < 0 || score > maxScore)) throw new ConvexError(`Nilai harus bilangan bulat 0 sampai ${maxScore}.`);
    if (score === undefined && !feedback) throw new ConvexError({ code: "VALIDATION", message: "Isi nilai, umpan balik, atau keduanya." });
    const now = Date.now();
    await ctx.db.patch(submission._id, { score, breakdown, feedback: feedback || undefined, feedbackDoc, reviewedAt: now, reviewedBy: user._id });
    await ctx.db.insert("submissionReviews", { submissionId: submission._id, assignmentId: assignment._id, reviewerId: user._id, score, breakdown, feedback, feedbackDoc, createdAt: now });
  },
});

/** Asks one member to revise their submission, with a note. Their form reopens, even after the assignment is closed, until they resubmit. */
export const requestRevision = mutation({
  // `noteDoc` is the note's rich-text JSON (#288), as `feedbackDoc` on review.
  args: { submissionId: v.id("assignmentSubmissions"), submissionRevision: v.number(), note: v.string(), noteDoc: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const submission = await submissionFor(ctx, args.submissionId);
    const { user } = await requireReviewer(ctx, submission.assignmentId);
    if (submission.revision !== args.submissionRevision) throw new ConvexError({ code: "CONFLICT", message: "Member memperbarui kirimannya setelah halaman ini dimuat. Muat ulang untuk melihat versi terbaru." });
    const { feedback: note, feedbackDoc } = feedbackOf(args.note, args.noteDoc);
    if (!note) throw new ConvexError({ code: "VALIDATION", message: "Tulis apa yang perlu direvisi di kolom umpan balik." });
    const now = Date.now();
    // The score, if any, stays until the revision is reviewed.
    await ctx.db.patch(submission._id, { feedback: note, feedbackDoc, reviewedAt: now, reviewedBy: user._id, revisionRequestedAt: now });
    await ctx.db.insert("submissionReviews", { submissionId: submission._id, assignmentId: submission.assignmentId, reviewerId: user._id, score: submission.score, breakdown: submission.breakdown, feedback: note, feedbackDoc, revisionRequested: true, createdAt: now });
  },
});

/** Withdraws a revision request that the member has not answered yet. */
export const cancelRevision = mutation({
  args: { submissionId: v.id("assignmentSubmissions") },
  handler: async (ctx, { submissionId }) => {
    const submission = await submissionFor(ctx, submissionId);
    await requireReviewer(ctx, submission.assignmentId);
    if (submission.revisionRequestedAt) await ctx.db.patch(submission._id, { revisionRequestedAt: undefined });
  },
});

/** Holders of `assignments.manage` add or remove a reviewer of one assignment: an active, onboarded member who doesn't review every assignment by role already. */
export const setReviewer = mutation({
  args: { id: v.id("assignments"), ownerId: v.string(), reviewer: v.boolean() },
  handler: async (ctx, args) => {
    const actor = await requirePermission(ctx, "assignments.manage");
    const assignment = await ctx.db.get(args.id);
    if (!assignment) notFound();
    const current = assignment.reviewers ?? [];
    const log = (from: string, to: string) => logAccess(ctx, { actorId: actor.user._id, targetId: args.ownerId, change: "assignmentReviewer", from, to, assignmentId: assignment._id });
    if (!args.reviewer) {
      if (!current.includes(args.ownerId)) return;
      await ctx.db.patch(assignment._id, { reviewers: current.filter((id) => id !== args.ownerId), updatedAt: Date.now() });
      await log("on", "off");
      return;
    }
    if (current.includes(args.ownerId)) return;
    if (assignment.kind === "flag") throw new ConvexError("Tugas flag dinilai otomatis, jadi tidak memakai penilai.");
    const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", args.ownerId)).unique();
    if (!profile?.completedAt) throw new ConvexError({ code: "NOT_FOUND", message: "Member tidak ditemukan." });
    if (profile.deactivatedAt) throw new ConvexError("Aktifkan kembali akun ini sebelum menjadikannya penilai.");
    const account = await authComponent.getAnyUserById(ctx, args.ownerId);
    if (isOwner(account?.email ?? "", Boolean(account?.emailVerified)) || await holdsByRole(ctx, args.ownerId, profile, "assignments.review")) {
      throw new ConvexError("Anggota ini sudah bisa menilai semua tugas lewat perannya.");
    }
    if (current.length >= maxReviewers) throw new ConvexError(`Maksimal ${maxReviewers} penilai per tugas.`);
    await ctx.db.patch(assignment._id, { reviewers: [...current, args.ownerId], updatedAt: Date.now() });
    await log("off", "on");
  },
});

/**
 * The members whose name matches `search` that `setReviewer` would add to this task (#683): active, not an owner, not
 * holding `assignments.review` by a role, and not a reviewer of it already. None for a flag task.
 */
export const reviewerOptions = query({
  args: { id: v.id("assignments"), search: v.string() },
  handler: async (ctx, { id, search }) => {
    const viewer = await requirePermission(ctx, "assignments.manage");
    const assignment = await ctx.db.get(id);
    if (!assignment) notFound();
    if (assignment.kind === "flag") return [];
    const picked = new Set(assignment.reviewers ?? []);
    return memberOptions(ctx, viewer, search, { holds: "assignments.review", skip: (profile) => picked.has(profile.ownerId) });
  },
});

/** Assignments the signed-in member reviews, newest first, with how many submissions wait for a review. */
export const reviewing = query({
  args: {},
  handler: async (ctx) => {
    const access = await requireMemberPermissions(ctx);
    const { user } = access;
    // Those who review every assignment have the full list instead.
    if (can(access, "assignments.review")) return [];
    const recent = await ctx.db.query("assignments").withIndex("by_updated").order("desc").take(200);
    const mentored = await mentoredRoles(ctx, user._id);
    const mine = recent.filter((assignment) => assignment.kind !== "flag" && (assignment.reviewers?.includes(user._id) || mentors(assignment, mentored)));
    return Promise.all(mine.map(async (assignment) => {
      const submissions = await submissionsOf(ctx, assignment._id);
      const waiting = submissions.filter((item) => item.reviewedAt === undefined || isStaleReview(item)).length;
      return { _id: assignment._id, slug: assignment.slug, title: assignment.title, status: assignment.status, dueAt: assignment.dueAt ?? null, cohort: await cohortOf(ctx, assignment), cohortRoles: assignment.cohortRoles, submissionCount: submissions.length, waiting };
    }));
  },
});

// ——— Members ———

/** A task as a member's lists show it, with their own submission, or their solve of a flag task. */
function memberView(assignment: Doc<"assignments">, mine: Doc<"assignmentSubmissions"> | null, solve: Doc<"flagSolves"> | null) {
  return {
    _id: assignment._id, slug: assignment.slug, title: assignment.title, summary: assignment.description.slice(0, 220), dueAt: assignment.dueAt ?? null, status: assignment.status,
    // A solved flag task counts as handed in, at its solve time, with its locked points.
    kind: assignment.kind ?? null, points: solve?.points ?? null,
    submittedAt: mine?.submittedAt ?? solve?.solvedAt ?? null, late: mine ? isLate(mine.submittedAt, assignment.dueAt) : false,
    maxScore: assignmentMaxScore(assignment), score: mine?.score ?? null, reviewedAt: mine?.reviewedAt ?? null, stale: mine ? isStaleReview(mine) : false,
    revisionRequestedAt: mine?.revisionRequestedAt ?? null,
  };
}

/** The member's nearest tasks for the overview and the profile's counts: up to 100 open and 50 closed of each kind of deadline. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const access = await reachOf(ctx, await requireMemberPermissions(ctx));
    const { user } = access;
    // Open tasks soonest deadline first, closed ones latest first; those without a deadline after each.
    const [open, ended] = await Promise.all([byStatusDue(ctx, "published", "asc", 100), byStatusDue(ctx, "closed", "desc", 50)]);
    return Promise.all([...open, ...ended].filter((assignment) => reaches(assignment, access)).map(async (assignment) => {
      const mine = await ctx.db.query("assignmentSubmissions").withIndex("by_assignment_owner", (q) => q.eq("assignmentId", assignment._id).eq("ownerId", user._id)).unique();
      return memberView(assignment, mine, assignment.kind === "flag" ? await solveOf(ctx, assignment._id, user._id) : null);
    }));
  },
});

/**
 * One page of the member's Tugas tab (#787): the tasks open now, soonest deadline first, or those closed, latest first;
 * tasks without a deadline come after each. `counts` gives both tabs. It reads both statuses' tasks in their
 * `by_status_due` ranges and the member's own submissions and solves in one `by_owner` range each, so nothing is read
 * per task, and every closed task can be reached.
 */
export const mine = query({
  args: { status: v.union(...memberTaskTabs.map((value) => v.literal(value))), page: v.number(), pageSize: v.number() },
  handler: async (ctx, { status, page, pageSize }) => {
    const access = await reachOf(ctx, await requireMemberPermissions(ctx));
    const [open, ended, submissions, solves] = await Promise.all([
      byStatusDue(ctx, "published", "asc"), byStatusDue(ctx, "closed", "desc"),
      ctx.db.query("assignmentSubmissions").withIndex("by_owner", (q) => q.eq("ownerId", access.user._id)).collect(),
      ctx.db.query("flagSolves").withIndex("by_owner", (q) => q.eq("ownerId", access.user._id)).collect(),
    ]);
    const tabs = { published: open.filter((assignment) => reaches(assignment, access)), closed: ended.filter((assignment) => reaches(assignment, access)) };
    const submitted = new Map(submissions.map((row) => [row.assignmentId, row]));
    const solved = new Map(solves.map((row) => [row.assignmentId, row]));
    const shown = tabs[status];
    const slice = pageSlice(shown.length, page, pageSize);
    return {
      rows: shown.slice(slice.start, slice.end).map((assignment) => memberView(assignment, submitted.get(assignment._id) ?? null, assignment.kind === "flag" ? solved.get(assignment._id) ?? null : null)),
      counts: { published: tabs.published.length, closed: tabs.closed.length },
      total: shown.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
    };
  },
});

export const get = query({
  // A slug (current or previous) or, for older links, the assignment ID.
  args: { id: v.string() },
  handler: async (ctx, args) => {
    const access = await reachOf(ctx, await requireMemberPermissions(ctx));
    const { user } = access;
    const assignment = await findAssignment(ctx, args.id);
    const canManage = can(access, "assignments.manage");
    const reviews = Boolean(assignment) && await canReview(ctx, assignment!, access);
    // Outside the audience the assignment does not exist for this member, even if they submitted before it was narrowed.
    if (!assignment || (!reviews && (assignment.status === "draft" || !reaches(assignment, access)))) return null;
    const submission = await ctx.db.query("assignmentSubmissions").withIndex("by_assignment_owner", (q) => q.eq("assignmentId", assignment._id).eq("ownerId", user._id)).unique();
    const files = await ctx.db.query("submissionFiles").withIndex("by_owner_assignment", (q) => q.eq("ownerId", user._id).eq("assignmentId", assignment._id)).collect();
    return {
      assignment, canManage, canReview: reviews, cohort: reviews ? await cohortOf(ctx, assignment) : null,
      // Staff see who reviews this assignment; reviewers do not need the list.
      reviewers: canManage ? await Promise.all((assignment.reviewers ?? []).map(async (ownerId) => ({ ownerId, name: (await nameOf(ctx, ownerId)).name }))) : [],
      // A flag task's flag, for staff only (#240); members never get it from any query. Everyone gets its points and solves.
      flag: canManage && assignment.kind === "flag" ? (await flagOf(ctx, assignment._id))?.flag ?? "" : null,
      challenge: assignment.kind === "flag" ? await flagSummary(ctx, assignment, user._id) : null,
      submission: submission && { _id: submission._id, answer: submission.answer, answerDoc: submission.answerDoc ?? null, revision: submission.revision, submittedAt: submission.submittedAt, late: isLate(submission.submittedAt, assignment.dueAt), ...(await reviewView(ctx, submission)) },
      files: await Promise.all(files.map((file) => fileView(ctx, file))),
    };
  },
});

/** Whether this member may still submit: the assignment is open, or a reviewer asked them for a revision. */
async function acceptsFrom(ctx: MutationCtx, assignment: Doc<"assignments">, ownerId: string) {
  if (assignment.status === "published") return true;
  if (assignment.status !== "closed") return false;
  const mine = await ctx.db.query("assignmentSubmissions").withIndex("by_assignment_owner", (q) => q.eq("assignmentId", assignment._id).eq("ownerId", ownerId)).unique();
  return Boolean(mine?.revisionRequestedAt);
}

async function openAssignment(ctx: MutationCtx, id: Id<"assignments">, access: Awaited<ReturnType<typeof requireMemberPermissions>>) {
  const assignment = await ctx.db.get(id);
  if (!assignment || assignment.status === "draft" || !reaches(assignment, await reachOf(ctx, access))) notFound();
  if (assignment.kind === "flag") flagOnly();
  if (!(await acceptsFrom(ctx, assignment, access.user._id))) closed();
  return assignment;
}

function flagOnly(): never { throw new ConvexError({ code: "FLAG", message: "Tugas ini dijawab dengan flag, bukan kiriman." }); }

/**
 * A member's flag for a flag task (#240). Refusals that write nothing throw, as `submit` does; a wrong flag and the rate
 * limit are returned instead, so the wrong try is counted. Those who set or review tasks can see the flag, so they don't solve.
 */
export const submitFlag = mutation({
  args: { assignmentId: v.id("assignments"), flag: v.string() },
  handler: async (ctx, args): Promise<FlagResult> => {
    const access = await requireMemberPermissions(ctx);
    if (seesEveryTask(access)) throw new ConvexError({ code: "FORBIDDEN", message: "Tugas flag hanya untuk member; pengelola dan penilai tugas tidak ikut memecahkannya." });
    const assignment = await ctx.db.get(args.assignmentId);
    if (!assignment || assignment.kind !== "flag" || assignment.status === "draft" || !reaches(assignment, await reachOf(ctx, access))) notFound();
    if (await solveOf(ctx, assignment._id, access.user._id)) throw new ConvexError({ code: "SOLVED", message: "Kamu sudah memecahkan tugas ini." });
    if (assignment.status !== "published") closed();
    // Unlike a submission, a solve has no late mark, so the due date ends the task. Without one (#276), closing it does.
    if (assignment.dueAt !== undefined && Date.now() > assignment.dueAt) throw new ConvexError({ code: "CLOSED", message: "Tenggat tugas ini sudah lewat, jadi flag tidak diterima lagi." });
    return checkFlag(ctx, assignment, access.user._id, args.flag);
  },
});

export const generateUploadUrl = mutation({
  args: { assignmentId: v.id("assignments") },
  handler: async (ctx, { assignmentId }) => {
    requireUploadsOpen();
    await openAssignment(ctx, assignmentId, await requireMemberPermissions(ctx));
    return ctx.storage.generateUploadUrl();
  },
});

/** Registers an uploaded file as pending. Rejections delete the upload and return a message instead of throwing, so the deletion commits. */
export const attachFile = mutation({
  args: { assignmentId: v.id("assignments"), storageId: v.id("_storage"), name: v.string() },
  handler: async (ctx, args): Promise<{ fileId: Id<"submissionFiles"> } | { error: string }> => {
    const access = await reachOf(ctx, await requireMemberPermissions(ctx));
    const { user } = access;
    const claimed = await ctx.db.query("submissionFiles").withIndex("by_storage", (q) => q.eq("storageId", args.storageId)).unique();
    if (claimed) {
      if (claimed.ownerId === user._id && claimed.assignmentId === args.assignmentId) return { fileId: claimed._id };
      throw new ConvexError("File tidak ditemukan. Unggah ulang file tersebut.");
    }
    const metadata = await ctx.db.system.get("_storage", args.storageId);
    if (!metadata) throw new ConvexError("File tidak ditemukan. Unggah ulang file tersebut.");
    const reject = async (error: string) => { await ctx.storage.delete(args.storageId); return { error }; };
    const assignment = await ctx.db.get(args.assignmentId);
    if (!assignment || assignment.status === "draft" || !reaches(assignment, access)) return reject("Tugas tidak ditemukan.");
    if (assignment.kind === "flag") return reject("Tugas ini dijawab dengan flag, bukan kiriman.");
    if (!(await acceptsFrom(ctx, assignment, user._id))) return reject("Pengumpulan tugas ini sudah ditutup.");
    const name = cleanFileName(args.name);
    const problem = fileProblem(name, metadata.contentType, metadata.size);
    if (problem) return reject(problem);
    const existing = await ctx.db.query("submissionFiles").withIndex("by_owner_assignment", (q) => q.eq("ownerId", user._id).eq("assignmentId", assignment._id)).collect();
    if (existing.length >= maxSubmissionFiles * 2) return reject("Terlalu banyak file tersimpan untuk tugas ini. Hapus file yang tidak dipakai terlebih dahulu.");
    const fileId = await ctx.db.insert("submissionFiles", {
      assignmentId: assignment._id, ownerId: user._id, storageId: args.storageId, name,
      contentType: metadata.contentType ?? "application/octet-stream", size: metadata.size, createdAt: Date.now(),
    });
    return { fileId };
  },
});

export const removeFile = mutation({
  args: { fileId: v.id("submissionFiles") },
  handler: async (ctx, { fileId }) => {
    const { user } = await requireMember(ctx);
    const file = await ctx.db.get(fileId);
    if (!file || file.ownerId !== user._id) return;
    if (file.submissionId) throw new ConvexError("File ini bagian dari kiriman. Hapus dari daftar, lalu kirim ulang tugasmu.");
    await removeFiles(ctx, [file]);
  },
});

export const submit = mutation({
  // `answerDoc` is the rich-text JSON; older clients send only the plain `answer`.
  args: { assignmentId: v.id("assignments"), revision: v.number(), answer: v.string(), answerDoc: v.optional(v.string()), fileIds: v.array(v.id("submissionFiles")) },
  handler: async (ctx, args) => {
    const access = await requireMemberPermissions(ctx);
    const { user } = access;
    const assignment = await openAssignment(ctx, args.assignmentId, access);
    let answer = args.answer.trim();
    let answerDoc: string | undefined;
    if (args.answerDoc !== undefined) {
      const doc = parseRichDoc(args.answerDoc);
      if (!doc) throw new ConvexError({ code: "VALIDATION", message: "Format jawaban tidak dikenali. Muat ulang halaman, lalu coba lagi." });
      if (richLength(doc) > assignmentLimits.answer) throw new ConvexError(`Jawaban maksimal ${assignmentLimits.answer} karakter.`);
      answer = richText(doc);
      answerDoc = answer ? JSON.stringify(doc) : undefined;
    }
    const fileIds = [...new Set(args.fileIds)];
    if (answerDoc === undefined && answer.length > assignmentLimits.answer) throw new ConvexError(`Jawaban maksimal ${assignmentLimits.answer} karakter.`);
    if (fileIds.length > maxSubmissionFiles) throw new ConvexError(`Lampirkan maksimal ${maxSubmissionFiles} file.`);
    if (!answer && !fileIds.length) throw new ConvexError({ code: "VALIDATION", message: "Tulis jawaban atau lampirkan setidaknya satu file." });
    const existing = await ctx.db.query("assignmentSubmissions").withIndex("by_assignment_owner", (q) => q.eq("assignmentId", assignment._id).eq("ownerId", user._id)).unique();
    const previous = existing ? await attachedFiles(ctx, existing._id) : [];
    if ((existing?.revision ?? 0) !== args.revision) {
      const same = existing?.answer === answer && existing.answerDoc === answerDoc && previous.length === fileIds.length && previous.every((file) => fileIds.includes(file._id));
      if (existing && same) return existing._id;
      conflict();
    }
    const files = await Promise.all(fileIds.map((id) => ctx.db.get(id)));
    for (const file of files) {
      if (!file || file.ownerId !== user._id || file.assignmentId !== assignment._id || (file.submissionId && file.submissionId !== existing?._id)) {
        throw new ConvexError("Salah satu file tidak ditemukan. Unggah ulang file tersebut.");
      }
    }
    const submittedAt = Date.now();
    const submissionId = existing?._id ?? await ctx.db.insert("assignmentSubmissions", { assignmentId: assignment._id, ownerId: user._id, answer, answerDoc, revision: 1, submittedAt });
    // Resubmitting answers a revision request; the review then shows as stale until it is looked at again.
    if (existing) await ctx.db.patch(existing._id, { answer, answerDoc, revision: existing.revision + 1, submittedAt, revisionRequestedAt: undefined });
    for (const file of files) if (!file!.submissionId) await ctx.db.patch(file!._id, { submissionId });
    await removeFiles(ctx, previous.filter((file) => !fileIds.includes(file._id)));
    return submissionId;
  },
});

// ——— Maintenance ———

const cleanup = {
  args: {},
  handler: async (ctx: MutationCtx) => {
    const cutoff = Date.now() - pendingFileLifetime;
    await removeFiles(ctx, await ctx.db.query("submissionFiles").withIndex("by_submission", (q) => q.eq("submissionId", undefined).lt("createdAt", cutoff)).take(200));
    // Uploads that were never registered (closed tab, failed request): assignment files and profile photos are the
    // only features that store files (storedFileInUse); extend that check if another one does.
    const uploads = await ctx.db.system.query("_storage").withIndex("by_creation_time", (q) => q.gt("_creationTime", cutoff - 2 * pendingFileLifetime).lt("_creationTime", cutoff)).take(500);
    for (const upload of uploads) {
      if (!(await storedFileInUse(ctx, upload._id))) await ctx.storage.delete(upload._id);
    }
  },
};
export const cleanupUploads = internalMutation(cleanup);
export const scheduledCleanupUploads = internalMutation({ args: {}, handler: scheduled(cleanup.handler) });
