import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const appreciationValues = v.object({
  fullName: v.string(), memberType: v.string(), campus: v.string(), studyProgram: v.string(),
  instagram: v.string(), achievement: v.string(), eventName: v.string(), organizer: v.string(),
  level: v.string(), participation: v.string(), teamName: v.string(), teamMembers: v.string(),
  eventDate: v.string(), story: v.string(), documentationLinks: v.string(), publicationConsent: v.boolean(),
  // The story's sanitized rich-text JSON (#288); `story` is then its plain-text copy. Drafts from before it have none.
  storyDoc: v.optional(v.string()),
});
export const memberType = v.union(v.literal("member"), v.literal("core"), v.literal("bod"));
export const assignmentStatus = v.union(v.literal("draft"), v.literal("published"), v.literal("closed"));
export const appreciationStatus = v.union(v.literal("draft"), v.literal("submitted"), v.literal("reviewing"), v.literal("revision"), v.literal("published"));
export const accessChange = v.union(
  v.literal("role"), v.literal("reviewer"), v.literal("active"), v.literal("memberType"), v.literal("assignmentReviewer"), v.literal("deleted"),
  v.literal("tagConfirmed"), v.literal("tagSelfChanged"),
  // A participant's enrolment in a cohort: their role, withdrawn or back, or a corrected email (the values are not kept).
  v.literal("enrolmentRole"), v.literal("enrolmentStatus"), v.literal("enrolmentEmail"),
  // Staff blocked a member card or lifted the block ("active"/"revoked").
  v.literal("card"),
  // Staff added or removed a door helper of one gathering ("on"/"off").
  v.literal("gatheringHelper"),
  // An owner granted or revoked the Tech Support queue ("on"/"off").
  v.literal("techSupportHandler"),
  // Staff removed a member's uploaded profile photo ("uploaded"/"removed").
  v.literal("photo"),
  // Staff made a member a mentor of one cohort role or removed them ("off" → role key, role key → "off").
  v.literal("cohortMentor"),
  // Staff issued a member's card for the chapter year from the print page (the old number or "none" → the new one).
  v.literal("cardIssued"),
  // Staff corrected a member's profile answers (#235): the fields that changed, comma-separated, in both `from` and `to`;
  // the values are not kept, like a corrected enrolment email.
  v.literal("profile"),
  // An owner opened or closed the member oprec (#464, "open"/"closed"), or changed its public message (the old and new
  // text, "" for none). Not about one member, so `targetId` is empty.
  v.literal("memberOprec"), v.literal("memberOprecMessage"),
  // Staff marked a Tech League team paid by a backup bank transfer (#461): the team's name in `from`, the reason in `to`,
  // and its captain as the target. Or downloaded the payments CSV: the row count in `to`, about no one.
  v.literal("leaguePaid"), v.literal("leaguePaymentsExport"),
  // Staff extended a Tech League team's deadline to pay (#835): the team's name in `from`, the reason in `to`, the old
  // and new deadline in `detail` ("<ms>,<ms>"), and its captain as the target.
  v.literal("leaguePayBy"),
  // Staff fetched a file a Tech League team handed in (#180): the team's name in `from`, the stored file name in `to`,
  // and its captain as the target.
  v.literal("leagueFileDownload"),
  // Tech League registration documents (#520). An owner granted or revoked the review ("on"/"off"). A reviewer decided on
  // one document: what it is and whose in `from` ("Bukti … · Nama, tim “…”"), "accepted" or "again: <reason>" in `to`. Or
  // opened one: the same `from`, the file name in `to`. The member the document is about is the target.
  v.literal("leagueDocumentReviewer"), v.literal("leagueDocumentReview"), v.literal("leagueDocumentDownload"),
  // Tech League withdrawals (#589). Staff decided on a request: what it is and whose in `from` ("Pengunduran diri anggota
  // · Nama, tim “…”"), "confirmed" or "refused: <reason>" in `to`. Or opened its statement: the same `from`, the file
  // name in `to`. The one who asked is the target.
  v.literal("leagueWithdrawalDecision"), v.literal("leagueWithdrawalDownload"),
  // An owner granted or revoked Moderator Discord, which manages the Gogo page (#673, "on"/"off").
  v.literal("gogoModerator"),
  // Roles (#696, ADR 0023), each with its `roleId`. Created: its name in `to`. Updated: its name before and after, and
  // what else changed in `detail` ("+members.view,-league.view,description,tag:Technical"). Deleted: its name in `from`,
  // how many members held it in `to`. None of these is about one member, so `targetId` is empty. Given to or taken from
  // a member (the target): the role's name in `to` or `from`, the other side empty.
  v.literal("roleCreated"), v.literal("roleUpdated"), v.literal("roleDeleted"), v.literal("roleAssigned"), v.literal("roleRemoved"),
  // Viewing the site as someone (#801, ADR 0024). Started: the member viewed as is the target (empty for a role), the
  // reason in `to`, its length in minutes (15, 30 or 60) in `from`, "user" or "role:<name>" in `detail` ("role:" for a
  // member without a role), and the role's `roleId`. Ended: the same target, `detail` and `roleId`, and in `to` how:
  // "stopped", "expired" or "revoked" (the viewer lost the key, or the member gained one the viewer lacks).
  v.literal("viewAsStarted"), v.literal("viewAsEnded"),
);
export const viewAsMode = v.union(v.literal("user"), v.literal("role"));
export const gatheringStatus = v.union(v.literal("draft"), v.literal("open"), v.literal("closed"));
export const rubricBreakdown = v.array(v.object({ name: v.string(), max: v.number(), points: v.number() }));
export const institutionKind = v.union(v.literal("campus"), v.literal("school"));
export const techSupportStatus = v.union(v.literal("new"), v.literal("matched"), v.literal("inProgress"), v.literal("closed"));
export const cohortStatus = v.union(v.literal("setup"), v.literal("active"), v.literal("ended"));
export const cohortRole = v.object({ key: v.string(), name: v.string() });
export const leagueTrack = v.union(v.literal("software"), v.literal("uiux"), v.literal("business"));
export const leagueWave = v.union(v.literal("early"), v.literal("regular"), v.literal("extension"));
// A Tech League payment attempt (#461): its status, how it is paid (QRIS or a virtual account through Ngonlenin, or a
// backup bank transfer staff mark paid), and how a paid one was confirmed.
export const leaguePaymentStatus = v.union(v.literal("claimed"), v.literal("pending"), v.literal("paid"), v.literal("expired"), v.literal("failed"));
export const leaguePaymentMethod = v.union(v.literal("qris"), v.literal("va"), v.literal("transfer"));
export const leaguePaymentVia = v.union(v.literal("webhook"), v.literal("poll"), v.literal("staff"));
// A file a Tech League team uploads for its submission (#180): asked for, then checked and kept, or refused.
export const leagueUploadStatus = v.union(v.literal("pending"), v.literal("stored"), v.literal("rejected"));
// A member's registration document (#520): the upload's state, as for `leagueUploads`, plus `replaced` once a newer file
// took its place; and where the committee stands on a stored one.
export const leagueWithdrawalKind = v.union(v.literal("member"), v.literal("team"), v.literal("removal"));
export const leagueWithdrawalState = v.union(v.literal("pending"), v.literal("rejected"), v.literal("waiting"), v.literal("confirmed"), v.literal("refused"), v.literal("cancelled"));
export const leagueDocumentStatus = v.union(v.literal("pending"), v.literal("stored"), v.literal("rejected"), v.literal("replaced"));
export const leagueDocumentReview = v.union(v.literal("waiting"), v.literal("accepted"), v.literal("again"));
const leagueWorkLinks = v.array(v.object({ field: v.string(), url: v.string() }));
const leagueWorkFiles = v.array(v.object({ field: v.string(), uploadId: v.id("leagueUploads") }));
export const leaguePaymentOutcome = v.union(
  v.literal("received"), v.literal("paid"), v.literal("unconfirmed"), v.literal("mismatch"), v.literal("unmatched"), v.literal("ignored"),
);
// The Tech League payment log (#838, leaguePaymentLog.ts): what happened, who did it, the way we learnt of it, and why an
// event needs a person.
export const leaguePaymentLogKind = v.union(
  v.literal("locked"), v.literal("claimed"), v.literal("created"), v.literal("failed"), v.literal("timedOut"), v.literal("webhook"),
  v.literal("paid"), v.literal("expired"), v.literal("markedPaid"), v.literal("payByExtended"), v.literal("withdrawn"),
);
export const leaguePaymentLogActor = v.union(v.literal("captain"), v.literal("staff"), v.literal("ngonlenin"), v.literal("system"));
export const leaguePaymentLogSource = v.union(v.literal("captain"), v.literal("staff"), v.literal("api"), v.literal("webhook"), v.literal("poll"), v.literal("backfill"));
export const leaguePaymentProblem = v.union(v.literal("failed"), v.literal("mismatch"), v.literal("unmatched"), v.literal("twice"));
export const discordJoinStatus = v.union(v.literal("pending"), v.literal("joined"), v.literal("failed"));
export const gogoSource = v.union(v.literal("staff"), v.literal("trusted"), v.literal("member"));
export const gogoKind = v.union(v.literal("fact"), v.literal("rule"));
export const gogoLiveliness = v.union(v.literal("quiet"), v.literal("normal"), v.literal("lively"));
// Where a Gogo change came from: the staff page (an account), Discord (a staff member, teacher or Administrator's id),
// the chat learning from members (no one is named), or the bot itself (expiry, the cap).
export const gogoVia = v.union(v.literal("dashboard"), v.literal("discord"), v.literal("chat"), v.literal("gogo"));
export const gogoAction = v.union(
  v.literal("factAdded"), v.literal("factEdited"), v.literal("factPinned"), v.literal("factUnpinned"), v.literal("factDeleted"),
  v.literal("teacherAllowed"), v.literal("teacherRemoved"), v.literal("channelChanged"), v.literal("channelsReset"), v.literal("imported"),
);
const gogoLimit = v.object({ used: v.number(), cap: v.number() });

export default defineSchema({
  // Deployment-local receipt, preserved from the destination on reverse import (#866).
  cutoverControl: defineTable({
    protocol: v.literal(2), cycle: v.string(), target: v.string(), revision: v.string(),
    armedAt: v.number(), storageUntil: v.number(), heldAt: v.optional(v.number()),
    closedAt: v.optional(v.number()), evidence: v.optional(v.string()),
  }),
  cutoverWork: defineTable({ cycle: v.string(), nonce: v.string() }),
  memberProfiles: defineTable({
    ownerId: v.string(), fullName: v.string(), campus: v.string(), studyProgram: v.string(),
    // Onboarding screen ids (src/lib/onboarding.ts); 3 was the role screen and is the Instagram screen since #212.
    nextStep: v.union(v.literal(1), v.literal(2), v.literal(3), v.literal(4), v.literal(5), v.literal(6)),
    // Campus or school (SMA or SMK), chosen on the education screen; unset on profiles saved before it was asked.
    institutionKind: v.optional(institutionKind),
    // Instagram username without "@", from screen 3; core team checks the follow and the twibbon with it (#212).
    instagram: v.optional(v.string()),
    // When the username last changed after onboarding (#235), by the member or staff; staff re-check the follow and twibbon.
    instagramChangedAt: v.optional(v.number()),
    revision: v.number(), updatedAt: v.number(), completedAt: v.optional(v.number()),
    // Community tag: Member from onboarding; Core Team, BoD and divisions only from staff (#156). Tags members chose
    // themselves before that stay until staff change or confirm them; profiles from before this field register as Member once.
    memberType: v.optional(memberType), division: v.optional(v.string()),
    // Dashboard access. Owners come from APPRECIATION_ADMIN_EMAILS, never from this table; everyone else's access comes
    // from their roles (roleAssignments, and the tag roles of a confirmed tag). Deactivation suspends it.
    deactivatedAt: v.optional(v.number()), accessUpdatedBy: v.optional(v.string()),
    // Set when staff set or confirm the community tag; cleared when the member changes it themselves. A confirmed
    // Core Team or BoD tag holds its division's tag roles.
    tagConfirmedAt: v.optional(v.number()), tagConfirmedBy: v.optional(v.string()),
    // The member's own photo for the dashboard and the printed card (#146), ahead of the Google photo (photos.ts).
    photoStorageId: v.optional(v.id("_storage")), photoUploadedAt: v.optional(v.number()),
    // Set when the kenalan was finished from Tech League's path while its team registration was open (#464), which lets
    // it in while the member oprec is closed. Unset for everyone else.
    joinedVia: v.optional(v.literal("league")),
  }).index("by_owner", ["ownerId"])
    .index("by_completed", ["completedAt"])
    .index("by_photo", ["photoStorageId"])
    // The Core Team and BoD of one division, for the members a tag role reaches (roles.ts); members have no division.
    .index("by_division", ["division"])
    .searchIndex("search_name", { searchField: "fullName" }),
  // The staff overview's member counts (#471), kept by memberCounts.ts on every profile write so `dashboard.stats` reads
  // one document instead of every profile. A single row; absent until `memberCounts:rebuild` first counts the profiles.
  memberStats: defineTable({ counts: v.array(v.object({ key: v.string(), count: v.number() })), rebuiltAt: v.number() }),
  appreciations: defineTable({
    ownerId: v.string(), ownerName: v.string(), ownerEmail: v.string(), clientId: v.string(),
    values: appreciationValues, status: appreciationStatus, revision: v.number(),
    updatedAt: v.number(), submittedAt: v.optional(v.number()),
    // `reviewNoteDoc` is the note's sanitized rich-text JSON (#288), beside its plain text.
    reviewNote: v.optional(v.string()), reviewNoteDoc: v.optional(v.string()), postUrl: v.optional(v.string()),
    reviewedAt: v.optional(v.number()), reviewedBy: v.optional(v.string()),
  })
    .index("by_owner_updated", ["ownerId", "updatedAt"])
    .index("by_owner_client", ["ownerId", "clientId"])
    .index("by_status_updated", ["status", "updatedAt"]),
  appreciationReviews: defineTable({
    appreciationId: v.id("appreciations"), reviewerId: v.string(),
    status: appreciationStatus, note: v.string(), noteDoc: v.optional(v.string()), postUrl: v.string(), createdAt: v.number(),
  }).index("by_appreciation", ["appreciationId"]),
  assignments: defineTable({
    // Without `dueAt` a task has no deadline (#276): nothing is late, and a flag task takes flags until it is closed. In
    // `by_status_due` those rows sort before every date, so readers fetch them as their own range and list them last.
    // `description` is plain text (older tasks, summaries); `descriptionDoc` is the instructions' sanitized rich-text JSON (#288).
    title: v.string(), slug: v.optional(v.string()), description: v.string(), descriptionDoc: v.optional(v.string()), dueAt: v.optional(v.number()), status: assignmentStatus,
    revision: v.number(), createdBy: v.string(), createdAt: v.number(), updatedAt: v.number(), publishedAt: v.optional(v.number()),
    // Scores run from 0 to this; older assignments without it are graded out of 100 (assignmentMaxScore).
    // With a rubric, maxScore is the sum of the criteria maxes and reviews carry one point value per criterion.
    maxScore: v.optional(v.number()), rubric: v.optional(v.array(v.object({ name: v.string(), max: v.number() }))),
    // Members staff chose to review this assignment's submissions (account IDs), e.g. a Catalyst role's mentors. Staff review every assignment.
    reviewers: v.optional(v.array(v.string())),
    // The community tags given this assignment (assignmentAudience); staff see every assignment. Rows without it predate audiences and are Core Team only.
    audience: v.optional(v.array(memberType)),
    // A cohort assignment (cohorts.ts) goes to that cohort's active participants instead of an audience, and only to these
    // role keys; absent or empty means every role. Its role's mentors review it like assignment reviewers.
    cohortId: v.optional(v.id("cohorts")), cohortRoles: v.optional(v.array(v.string())),
    // A flag task (#240) is graded by the site: the member submits a flag and gets points that drop with each solve. Without
    // `kind` the task is graded by hand. Its points are here; the flag itself is in assignmentFlags, away from this row.
    kind: v.optional(v.literal("flag")),
    maxPoints: v.optional(v.number()), minPoints: v.optional(v.number()), decrement: v.optional(v.number()),
  })
    .index("by_status_due", ["status", "dueAt"])
    .index("by_updated", ["updatedAt"])
    .index("by_cohort", ["cohortId"]),
  // Every slug an assignment has used, so links keep working after a rename.
  assignmentSlugs: defineTable({ slug: v.string(), assignmentId: v.id("assignments") })
    .index("by_slug", ["slug"])
    .index("by_assignment", ["assignmentId"]),
  assignmentSubmissions: defineTable({
    // `answer` is plain text (older submissions, previews); `answerDoc` is the sanitized rich-text JSON.
    assignmentId: v.id("assignments"), ownerId: v.string(), answer: v.string(), answerDoc: v.optional(v.string()),
    revision: v.number(), submittedAt: v.number(),
    // The latest review; `submittedAt > reviewedAt` means the member resubmitted since (isStaleReview). `feedback` is plain text,
    // `feedbackDoc` its sanitized rich-text JSON when the reviewer wrote it in the editor (#288).
    score: v.optional(v.number()), feedback: v.optional(v.string()), feedbackDoc: v.optional(v.string()), reviewedAt: v.optional(v.number()), reviewedBy: v.optional(v.string()),
    // With a rubric: the criteria as they were when scored, each with its points, so later rubric edits do not relabel a past review.
    breakdown: v.optional(rubricBreakdown),
    // Set while a reviewer has asked for a revision (the note is `feedback`); the member can resubmit even after closing. Resubmitting clears it.
    revisionRequestedAt: v.optional(v.number()),
  })
    .index("by_assignment_owner", ["assignmentId", "ownerId"])
    .index("by_assignment_submitted", ["assignmentId", "submittedAt"])
    .index("by_owner", ["ownerId"]),
  // One row per review action, so a score's history survives re-reviews (like appreciationReviews).
  submissionReviews: defineTable({
    submissionId: v.id("assignmentSubmissions"), assignmentId: v.id("assignments"), reviewerId: v.string(),
    score: v.optional(v.number()), breakdown: v.optional(rubricBreakdown), feedback: v.string(), feedbackDoc: v.optional(v.string()), createdAt: v.number(),
    revisionRequested: v.optional(v.boolean()), // a revision request rather than a score; `feedback` is its note
  }).index("by_submission", ["submissionId", "createdAt"]),
  // Uploads start pending and are attached by a submission; unclaimed ones are removed by a cron.
  submissionFiles: defineTable({
    assignmentId: v.id("assignments"), ownerId: v.string(), storageId: v.id("_storage"),
    name: v.string(), contentType: v.string(), size: v.number(), createdAt: v.number(),
    submissionId: v.optional(v.id("assignmentSubmissions")),
  })
    .index("by_storage", ["storageId"])
    .index("by_submission", ["submissionId", "createdAt"])
    .index("by_owner_assignment", ["ownerId", "assignmentId"])
    .index("by_assignment", ["assignmentId"]),
  // A flag task's flag, one row per task. Only staff functions and the solve mutation read it, so no query that returns an
  // assignment row can hand the flag to a member.
  assignmentFlags: defineTable({ assignmentId: v.id("assignments"), flag: v.string(), updatedAt: v.number(), updatedBy: v.string() })
    .index("by_assignment", ["assignmentId"]),
  // One correct flag per member and task, with the points locked at solve time. `place` is the n of the points formula:
  // the solves that existed before it, plus one.
  flagSolves: defineTable({ assignmentId: v.id("assignments"), ownerId: v.string(), points: v.number(), place: v.number(), solvedAt: v.number() })
    .index("by_assignment", ["assignmentId", "solvedAt"])
    .index("by_assignment_owner", ["assignmentId", "ownerId"])
    .index("by_owner", ["ownerId"]),
  // The Challenge board as flags.rebuildBoard last stored it (#624): one row per ranked member (owner IDs stay on the
  // server), read a page at a time by rank, and one row with the counts. Opening a page reads that page, not every solve.
  flagBoard: defineTable({ players: v.number(), solves: v.number(), builtAt: v.number() }),
  flagBoardRanks: defineTable({ ownerId: v.string(), rank: v.number(), name: v.string(), points: v.number(), tasks: v.number(), firstBloods: v.number(), reachedAt: v.number() })
    .index("by_owner", ["ownerId"]).index("by_rank", ["rank"]),
  // Per flag task, as flags.rebuildBoard last stored it (#626): the solve count and first blood (the earliest solver still
  // shown), so a task page reads one row instead of every solve. Tasks without solves have no row.
  flagTaskStats: defineTable({
    assignmentId: v.id("assignments"), solves: v.number(),
    firstBlood: v.union(v.null(), v.object({ ownerId: v.string(), name: v.string() })),
  }).index("by_assignment", ["assignmentId"]),
  // When a rebuild was asked for and has not started yet; one row. The board query never reads it.
  flagBoardState: defineTable({ pendingAt: v.optional(v.number()) }),
  // Wrong flags per member and task: how many for staff, and the rate limit's bucket (src/lib/flag-task.ts). The guesses
  // themselves are not kept.
  flagAttempts: defineTable({
    assignmentId: v.id("assignments"), ownerId: v.string(), wrong: v.number(), lastWrongAt: v.number(), tokens: v.number(), tokensAt: v.number(),
  })
    .index("by_assignment_owner", ["assignmentId", "ownerId"])
    .index("by_owner", ["ownerId"]),
  // Bogor Run: one row per accepted, server-replayed run. `week` comes from when the run's token was issued.
  gameRuns: defineTable({
    ownerId: v.string(), nonce: v.string(), seed: v.number(), issuedAt: v.number(),
    endTick: v.number(), score: v.number(), week: v.string(), submittedAt: v.number(),
  })
    .index("by_nonce", ["nonce"])
    .index("by_owner", ["ownerId", "submittedAt"])
    .index("by_submitted", ["submittedAt"]), // bogorRun.pruneRuns deletes rows after 30 days.
  // Each player's best per period ("all" or a week key). `name` is the public short name; `hidden` mirrors gamePlayers.
  // `endTick` is the best run's server-replayed length (120 ticks a second); bests saved before #232 have none.
  gameBests: defineTable({
    ownerId: v.string(), period: v.string(), score: v.number(), name: v.string(), achievedAt: v.number(), hidden: v.boolean(),
    endTick: v.optional(v.number()),
  })
    .index("by_owner_period", ["ownerId", "period"])
    .index("by_period_hidden_score", ["period", "hidden", "score"]),
  // Staff moderation that also applies to bests set later: `hiddenAt` while hidden; who hid (and as which role) and who
  // restored last are kept. A deactivated account is hidden too, from memberProfiles.deactivatedAt, not from here.
  gamePlayers: defineTable({
    ownerId: v.string(), hiddenAt: v.optional(v.number()), hiddenBy: v.optional(v.string()),
    hiddenByRole: v.optional(v.union(v.literal("owner"), v.literal("admin"))), restoredAt: v.optional(v.number()), restoredBy: v.optional(v.string()),
  }).index("by_owner", ["ownerId"]),
  // Player and run counts per period, kept as counters so the board never scans every run.
  gameStats: defineTable({ period: v.string(), players: v.number(), runs: v.number() })
    .index("by_period", ["period"]),
  // One run of a program, e.g. GDGoC Catalyst 2026/27, with its roles. Role keys never change once enrolments use them; names can.
  cohorts: defineTable({
    slug: v.string(), name: v.string(), roles: v.array(cohortRole), status: cohortStatus,
    attendanceTarget: v.optional(v.number()), // the share of sessions participants commit to, e.g. 0.7
    createdBy: v.string(), createdAt: v.number(), updatedAt: v.number(),
  }).index("by_slug", ["slug"]),
  // One participant of one cohort, keyed by email because accepted applicants are imported before most have an account.
  // `ownerId` is set once an account signs in with that verified email (cohorts.claimMine); queries read by it after that.
  enrolments: defineTable({
    cohortId: v.id("cohorts"), email: v.string(), name: v.string(), role: v.string(),
    ownerId: v.optional(v.string()), claimedAt: v.optional(v.number()),
    status: v.union(v.literal("active"), v.literal("withdrawn")),
    // The participant's team in this cohort (#107), so they are in at most one. Deleting the team clears it.
    teamId: v.optional(v.id("teams")),
    importedAt: v.number(), importedBy: v.string(), withdrawnAt: v.optional(v.number()), withdrawnBy: v.optional(v.string()),
  })
    .index("by_cohort_email", ["cohortId", "email"])
    .index("by_email", ["email"])
    .index("by_owner", ["ownerId"])
    .index("by_cohort_role", ["cohortId", "role"])
    .index("by_team", ["teamId"]),
  // A team of participants within one cohort, formed after session 1 (#107). Members are the enrolments with its `teamId`.
  teams: defineTable({ cohortId: v.id("cohorts"), name: v.string(), createdBy: v.string(), createdAt: v.number(), updatedAt: v.number() })
    .index("by_cohort", ["cohortId"]),
  // A member who mentors one role of a cohort and so reviews that role's assignments without being added to each.
  cohortMentors: defineTable({ cohortId: v.id("cohorts"), ownerId: v.string(), role: v.string(), addedBy: v.string(), addedAt: v.number() })
    .index("by_owner_cohort", ["ownerId", "cohortId"])
    .index("by_cohort_role", ["cohortId", "role"]),
  // One member card per account (E10, #113). Opening it in a new chapter year gives it that year's number and a new
  // token; the member replacing their QR changes the token alone. Staff block a card with `revokedAt`.
  memberCards: defineTable({
    ownerId: v.string(), period: v.string(), number: v.string(), token: v.string(), issuedAt: v.number(),
    reissuedAt: v.optional(v.number()), revokedAt: v.optional(v.number()), revokedBy: v.optional(v.string()),
  })
    .index("by_owner", ["ownerId"])
    .index("by_token", ["token"])
    .index("by_number", ["number"]),
  // How many member numbers each chapter year has given out, so a number is never reused, even after a deletion.
  cardCounters: defineTable({ period: v.string(), issued: v.number() }).index("by_period", ["period"]),
  // A chapter gathering that checks in with member cards (E10, #117). `audience` uses the community tags, as on
  // assignments; `helpers` are members staff chose to run the door of this gathering only (account IDs, up to 10).
  gatherings: defineTable({
    title: v.string(), startsAt: v.number(), endsAt: v.number(), venue: v.string(), audience: v.array(memberType),
    status: gatheringStatus, helpers: v.array(v.string()), createdBy: v.string(), createdAt: v.number(), updatedAt: v.number(),
  })
    .index("by_starts", ["startsAt"])
    .index("by_status", ["status", "startsAt"]),
  // One per member and gathering. `outsideAudience` marks a guest checked in after the warning.
  checkIns: defineTable({
    gatheringId: v.id("gatherings"), ownerId: v.string(), checkedInAt: v.number(), checkedInBy: v.string(),
    method: v.union(v.literal("scan"), v.literal("manual")), outsideAudience: v.boolean(),
  })
    .index("by_gathering_owner", ["gatheringId", "ownerId"])
    .index("by_owner", ["ownerId", "checkedInAt"]),
  // A member's request for a Tech Support mentor (#92). `deadline` is the competition's WIB date (YYYY-MM-DD). The mentor
  // is a name staff type in, because mentors have no account yet; `matchedAt` is set on the first match and never cleared,
  // so a request closed without a mentor is not counted as facilitated. `note` is for handlers only.
  techSupportRequests: defineTable({
    ownerId: v.string(), competition: v.string(), competitionUrl: v.string(), deadline: v.string(),
    participation: v.union(v.literal("team"), v.literal("solo")), teamName: v.optional(v.string()),
    // `progressDoc` is the progress's sanitized rich-text JSON (#288), beside its plain text.
    helpKinds: v.array(v.string()), progress: v.string(), progressDoc: v.optional(v.string()), status: techSupportStatus,
    // How handlers reach the member (#251): a WhatsApp number stored as +628… and a Discord username, if given. Optional
    // for requests sent before they were asked; `techSupport.submit` requires the number.
    whatsapp: v.optional(v.string()), discord: v.optional(v.string()),
    mentorName: v.optional(v.string()), note: v.optional(v.string()),
    submittedAt: v.number(), updatedAt: v.number(), matchedAt: v.optional(v.number()), closedAt: v.optional(v.number()), handledBy: v.optional(v.string()),
  })
    .index("by_owner", ["ownerId", "submittedAt"])
    .index("by_submitted", ["submittedAt"]),
  // A Tech League team of one season (#183), formed by members on the league. `code` stands in for the name in anonymous
  // judging, for staff and judges only, and never changes. `inviteToken` holds the invite code (#192), shown to the captain
  // and carried by the invite link, which the captain can replace; teams made before it held a 22-character token until
  // `league.assignInviteCodes`. `captainId` is one of its members. A team whose last member leaves is deleted, unless it is
  // registered: then it stays without a captain, flagged for staff (league.removeRow). `submittedAt` is set by submissions (#180) and locks the track. `registration` is set when staff import Program & Development's registration results and the
  // captain's email matches: present means registered, `paid` whether the payment is confirmed.
  // `registrationLock` is "Daftar" on the league (#459, D22): the wave when the captain registered, its price in rupiah
  // (null while unset, paid at the wave's price once set), when the captain accepted the terms, whether the guidebook was
  // part of it (`guidebookAccepted`: it joins once the guidebook of the team's category is set, `guidebookFor`; absent on locks from before), and
  // `payBy`, the deadline to pay, stored only when payment was already open. A team that registered before payment opened
  // on 7 December has none: it keeps the deadline it was shown, `techLeagueFees.payment.payByBeforeOpen` (`payByOf`). The
  // lock lapses unpaid after the deadline, and Daftar then locks the wave of that day. Staff can move `payBy` later by
  // whole days, open or lapsed ("Perpanjang batas bayar", #835).
  leagueTeams: defineTable({
    season: v.string(), name: v.string(), track: leagueTrack, code: v.string(), inviteToken: v.string(), captainId: v.optional(v.string()),
    submittedAt: v.optional(v.number()), createdBy: v.string(), createdAt: v.number(), updatedAt: v.number(),
    // The committee confirmed the team's withdrawal (#589): it keeps its record and can no longer hand in works.
    withdrawnAt: v.optional(v.number()),
    registration: v.optional(v.object({ paid: v.boolean(), importedAt: v.number(), importedBy: v.string() })),
    registrationLock: v.optional(v.object({
      wave: leagueWave, price: v.union(v.number(), v.null()), payBy: v.optional(v.number()), lockedAt: v.number(), lockedBy: v.string(), termsAcceptedAt: v.number(), guidebookAccepted: v.optional(v.boolean()),
    })),
  })
    .index("by_code", ["code"])
    .index("by_invite", ["inviteToken"])
    .index("by_season", ["season"]),
  // One member of one team; `season` is copied from the team so a member is found in at most one team per season.
  leagueTeamMembers: defineTable({ teamId: v.id("leagueTeams"), season: v.string(), ownerId: v.string(), joinedAt: v.number() })
    .index("by_team", ["teamId", "joinedAt"])
    .index("by_owner", ["ownerId", "season"])
    // Every member of a season in one range, for the staff lists that count members per team (#681).
    .index("by_season", ["season"]),
  // A Tech League participant profile (#458, PRD D19): one per account and season, and the league's only check besides
  // sign-in (access.requireParticipant). It is never a member profile, so a participant stays out of the member roster,
  // its counts, the Instagram step, Discord roles and the member card. A member's is prefilled from their member profile
  // and kept apart from it afterwards. `campus` holds the campus or the school, as in `memberProfiles`. Saved only
  // complete, so a row means a complete profile. `removal` is set when a captain removes the participant from their
  // team (#672): the team's name and the captain's at that moment, and when, for their Status Tim; forming or joining a
  // team clears it. Deleted on 30 June 2027 with the season's files.
  leagueParticipants: defineTable({
    ownerId: v.string(), season: v.string(), fullName: v.string(), institutionKind, campus: v.string(), studyProgram: v.string(),
    completedAt: v.number(), updatedAt: v.number(),
    removal: v.optional(v.object({ teamName: v.string(), captainName: v.string(), at: v.number() })),
  }).index("by_owner", ["ownerId", "season"])
    // "Lihat sebagai" finds a participant who isn't a member by name (#805).
    .searchIndex("search_name", { searchField: "fullName", filterFields: ["season"] }),
  // One attempt to pay a Tech League team's registration (#461, PRD 8.4), and where the team's paid state comes from: a
  // team is paid once it has a `paid` row. The captain's "Bayar pendaftaran" inserts a `claimed` row, and only then does
  // an action ask Ngonlenin for a payment (it has no idempotency key), storing `paymentTransactionId`, the QR string or
  // VA number and `expiresAt`, and turning the row `pending`; a failed call turns it `failed` with `error`. A claim with
  // no answer after `claimTimeoutMs` is unknown, and the next attempt marks it failed. A `pending` row becomes `paid` when
  // Ngonlenin's read says paid for `amount` (`confirmedVia` webhook or poll), or `expired` once a read after `expiresAt`
  // still says pending. Staff's "Tandai lunas" for a backup transfer is a `transfer` row, paid by staff, with `reason`.
  // `reference` is ours, sent as `externalId`; `wave` comes from the lock; `startedBy` is the captain or the staff member;
  // `checkedAt` is the last read. `amount` is the total: what Ngonlenin is asked for and what its paid read must say.
  // `price` is the registration fee, from the lock, and `fee` the payment service fee the team pays on top (#611); both
  // are left out on attempts from before the fee, whose `amount` is the registration fee. Kept with the season's records.
  leaguePayments: defineTable({
    teamId: v.id("leagueTeams"), season: v.string(), reference: v.string(), status: leaguePaymentStatus, method: leaguePaymentMethod,
    bank: v.optional(v.string()), amount: v.number(), price: v.optional(v.number()), fee: v.optional(v.number()), wave: leagueWave, paymentTransactionId: v.optional(v.string()),
    qrCode: v.optional(v.string()), vaNumber: v.optional(v.string()), paymentUrl: v.optional(v.string()), expiresAt: v.optional(v.number()),
    startedBy: v.string(), createdAt: v.number(), updatedAt: v.number(), checkedAt: v.optional(v.number()), error: v.optional(v.string()),
    paidAt: v.optional(v.number()), confirmedVia: v.optional(leaguePaymentVia), confirmedBy: v.optional(v.string()), reason: v.optional(v.string()),
  })
    .index("by_team", ["teamId", "createdAt"])
    .index("by_transaction", ["paymentTransactionId"])
    .index("by_reference", ["reference"])
    .index("by_status", ["status", "expiresAt"])
    .index("by_season", ["season", "createdAt"]),
  // A `payment.paid` webhook from Ngonlenin (#461), one row per `paymentTransactionId`: the first is processed, and a
  // replay of the same payment is answered without reading anything. `outcome` is what came of it: `received` while it
  // is processed; `paid` once Ngonlenin's own read confirmed the attempt (`paymentId`) paid for its amount; `unconfirmed`
  // when the read did not say paid yet (polling carries on); `mismatch` when it says paid for another amount;
  // `unmatched` when no attempt has the id, as after a lost create answer, for staff; `ignored` for a sale in the
  // merchant's Ngonlenin store (`orderId`), which is not the league's. `amount`, `paidAt` and `orderId` are the
  // webhook's; `readStatus` and `readAmount` Ngonlenin's read.
  leaguePaymentEvents: defineTable({
    paymentTransactionId: v.string(), receivedAt: v.number(), outcome: leaguePaymentOutcome, paymentId: v.optional(v.id("leaguePayments")),
    amount: v.optional(v.number()), paidAt: v.optional(v.number()), orderId: v.optional(v.string()), readStatus: v.optional(v.string()), readAmount: v.optional(v.number()),
  })
    .index("by_transaction", ["paymentTransactionId"])
    .index("by_outcome", ["outcome", "receivedAt"]),
  // The payment log (#838), append-only: one row per thing that happened to a team's payment, written by `logPayment`
  // (leaguePaymentLog.ts) in the same transaction as the change. `kind` is what happened, `actor` who did it (`actorId`
  // the captain or staff member), `source` how we learnt of it: the captain's or staff's own call, Ngonlenin's answer
  // to a create (`api`), a webhook, a status read (`poll`), or the backfill when the way is not stored. The attempt's
  // facts are copied as they stood (`statusBefore` and `statusAfter`, the amounts, method, bank, our reference and
  // Ngonlenin's ids); `amountRead` and `readStatus` are what a read of Ngonlenin said, `webhookOutcome` what came of a
  // webhook. A VA number is kept only partly and a QR string never. `payBy` is a deadline Daftar set or staff moved
  // (`payByBefore` the old one); `reason` is staff's reason, Ngonlenin's error or the refund note. `problem` marks what
  // needs a person. `rebuilt` events were rebuilt from stored rows by `leaguePaymentLog:backfill`, which finds each one by
  // its `key`. A webhook that names no attempt has no team.
  leaguePaymentLog: defineTable({
    season: v.string(), teamId: v.optional(v.id("leagueTeams")), paymentId: v.optional(v.id("leaguePayments")), kind: leaguePaymentLogKind, at: v.number(),
    actor: leaguePaymentLogActor, actorId: v.optional(v.string()), source: leaguePaymentLogSource,
    statusBefore: v.optional(leaguePaymentStatus), statusAfter: v.optional(leaguePaymentStatus),
    amount: v.optional(v.number()), price: v.optional(v.number()), fee: v.optional(v.number()), amountRead: v.optional(v.number()), readStatus: v.optional(v.string()),
    method: v.optional(leaguePaymentMethod), bank: v.optional(v.string()), wave: v.optional(leagueWave), reference: v.optional(v.string()),
    transactionId: v.optional(v.string()), requestId: v.optional(v.string()), vaNumber: v.optional(v.string()), expiresAt: v.optional(v.number()),
    payBy: v.optional(v.number()), payByBefore: v.optional(v.number()), reason: v.optional(v.string()),
    webhookOutcome: v.optional(v.union(leaguePaymentOutcome, v.literal("duplicate"))), problem: v.optional(leaguePaymentProblem),
    rebuilt: v.boolean(), key: v.optional(v.string()),
  })
    .index("by_team", ["teamId", "at"])
    .index("by_season", ["season", "at"])
    .index("by_kind", ["season", "kind", "at"])
    .index("by_payment", ["paymentId", "at"])
    .index("by_key", ["key"])
    // A staff search for Ngonlenin's id finds the webhooks no attempt knows (#838).
    .index("by_transaction", ["transactionId"]),
  // Each team's payment log in one row (#838), rebuilt from its events whenever one is written, so the grouped log reads
  // a row per team instead of the log: how many events of each kind, how many attempts and paid ones, the team's
  // status (paid once an attempt is, else its latest attempt's, `none` before the first), the paid or latest total,
  // failures and mismatches, and its first and last event.
  leaguePaymentLogTeams: defineTable({
    teamId: v.id("leagueTeams"), season: v.string(), events: v.number(), kinds: v.record(v.string(), v.number()),
    attempts: v.number(), paid: v.number(), paidAt: v.optional(v.number()), status: v.union(leaguePaymentStatus, v.literal("none")), amount: v.optional(v.number()),
    failures: v.number(), mismatches: v.number(), firstAt: v.number(), lastAt: v.number(), lastKind: leaguePaymentLogKind,
  })
    .index("by_team", ["teamId"])
    .index("by_season", ["season", "lastAt"]),
  // What a Tech League team hands in (#180, PRD 8.6). `leagueSubmissions` was the team's draft while items were saved
  // one by one. Nothing writes it any more: a row left from then fills the team's first form once, and the table stays
  // so that data keeps validating.
  leagueSubmissions: defineTable({
    teamId: v.id("leagueTeams"), season: v.string(), revision: v.number(), links: leagueWorkLinks, files: leagueWorkFiles,
    updatedAt: v.number(), updatedBy: v.string(),
  }).index("by_team", ["teamId"]),
  // One save of a team's whole submission ("Kumpulkan karya" or "Simpan perubahan"), for the team's category then. Every
  // save is kept for staff and the latest is what the team handed in (D12). `version` counts the saves and names the one
  // a form was opened on; `receipt` is the number the team sees; `guidebookAccepted` whether the guidebook was linked in
  // what the captain confirmed. `draftRevision` is from the draft table's time and is 0 on later rows.
  leagueSubmissionVersions: defineTable({
    teamId: v.id("leagueTeams"), season: v.string(), track: leagueTrack, version: v.number(), draftRevision: v.number(), receipt: v.string(),
    links: leagueWorkLinks, files: leagueWorkFiles, submittedAt: v.number(), submittedBy: v.string(), guidebookAccepted: v.boolean(),
  })
    .index("by_team", ["teamId", "version"])
    .index("by_season", ["season", "submittedAt"]),
  // One file in the private R2 bucket (#180): Convex keeps only its key, name, size, type and SHA-256, never the bytes.
  // A row starts `pending` when the captain is given a signed upload address. Once the browser has uploaded, the server
  // reads the object back and it becomes `stored`, with the size and hash the server saw, or `rejected` with `error`.
  // `key` is under the team's internal code, which participants never see (#192); `name` is the team's own file name.
  leagueUploads: defineTable({
    teamId: v.id("leagueTeams"), season: v.string(), field: v.string(), format: v.string(), key: v.string(), name: v.string(), type: v.string(), size: v.number(),
    status: leagueUploadStatus, sha256: v.optional(v.string()), error: v.optional(v.string()),
    createdBy: v.string(), createdAt: v.number(), checkedAt: v.optional(v.number()),
  }).index("by_team", ["teamId", "createdAt"]),
  // One registration document of one team member (#520, `leagueDocuments` in src/lib/league-document.ts), in the same
  // private bucket as `leagueUploads` and through the same steps: `pending` with a signed upload address, then `stored`
  // once the server has read the object back, or `rejected` with `error`. A stored row is the member's document of that
  // `kind` in that team, with `review`: `waiting` for the committee, `accepted`, or `again` with the `reason` the team
  // reads. A newer stored file makes the older row `replaced` and its object is deleted. `ownerId` is the member the
  // document is about; `createdBy` the captain who uploaded it. Rows and objects go when the member leaves the team.
  leagueDocuments: defineTable({
    teamId: v.id("leagueTeams"), season: v.string(), ownerId: v.string(), kind: v.string(), format: v.string(), key: v.string(), name: v.string(), type: v.string(), size: v.number(),
    status: leagueDocumentStatus, sha256: v.optional(v.string()), error: v.optional(v.string()),
    review: v.optional(leagueDocumentReview), reason: v.optional(v.string()), reviewedBy: v.optional(v.string()), reviewedAt: v.optional(v.number()),
    createdBy: v.string(), createdAt: v.number(), checkedAt: v.optional(v.number()),
  })
    .index("by_team", ["teamId", "createdAt"])
    .index("by_review", ["season", "review", "checkedAt"]),
  // A withdrawal from a registered Tech League team (#589, leagueWithdrawals.ts): a member leaving ("member") or the
  // captain withdrawing the whole team ("team"), each with a signed statement, a PDF in the submissions bucket under the
  // team's code. `ownerId` asked. "pending" until the server has read the upload back ("rejected" when it refused it),
  // then "waiting" for staff, who make it "confirmed" or "refused" with a `reason`; the one who asked may make a waiting
  // request "cancelled", which deletes the statement. "removal" (#672, D28) is the captain asking to remove a member:
  // `targetId` is that member and `captainReason` the captain's reason, which staff and the captain read.
  leagueWithdrawals: defineTable({
    teamId: v.id("leagueTeams"), season: v.string(), ownerId: v.string(), kind: leagueWithdrawalKind, key: v.string(), name: v.string(), size: v.number(),
    targetId: v.optional(v.string()), captainReason: v.optional(v.string()),
    state: leagueWithdrawalState, sha256: v.optional(v.string()), error: v.optional(v.string()),
    reason: v.optional(v.string()), decidedBy: v.optional(v.string()), decidedAt: v.optional(v.number()), createdAt: v.number(), checkedAt: v.optional(v.number()),
  })
    .index("by_team", ["teamId", "createdAt"])
    .index("by_state", ["season", "state", "createdAt"]),
  // A member's linked Discord account (#242): one per member and one per Discord account. Written in the same transaction
  // as Better Auth's account row (discordLinks.ts); the dashboard, staff and the role sync (#243) read this, never Better
  // Auth's table. `username` comes from Discord on the first sync. `joinStatus` is the server join; `lastError` the last
  // failure, in Indonesian, kept while retrying. `lastSyncedAt` is the last call to Discord that succeeded.
  // The role sync (#243, discordRoles.ts): `roles`, the managed roles the member held after the last sync, by key
  // (src/lib/discord-roles.ts); `rolesSyncedAt`, when a sync last finished; `roleError`, its last failure in Indonesian,
  // kept while retrying; `roleJobId`, the run scheduled or running; `roleRerun`, a change came in while it ran.
  // How often an account starts linking Discord (#329): its token bucket, `discordLinkLimit` in src/lib/discord.ts.
  // Deleted with the account.
  discordLinkTries: defineTable({ ownerId: v.string(), tokens: v.number(), tokensAt: v.number() }).index("by_owner", ["ownerId"]),
  discordLinks: defineTable({
    ownerId: v.string(), discordId: v.string(), username: v.optional(v.string()), linkedAt: v.number(),
    joinStatus: discordJoinStatus, attempts: v.number(), lastSyncedAt: v.optional(v.number()), lastError: v.optional(v.string()),
    roles: v.optional(v.array(v.string())), rolesSyncedAt: v.optional(v.number()), roleError: v.optional(v.string()),
    roleJobId: v.optional(v.id("_scheduled_functions")), roleRerun: v.optional(v.boolean()),
  })
    .index("by_owner", ["ownerId"])
    .index("by_discord", ["discordId"])
    // Finds a member by their Discord username in Gogo's pengajar search (#673).
    .searchIndex("search_username", { searchField: "username" }),
  // A Discord account whose managed roles still have to come off after an unlink or an account deletion (#243). Only the
  // Discord ID, until they are off (discordRoles.removeRoles); the daily reconcile retries what is left. `requestedAt`
  // names the latest request, so an older run that ends later records nothing.
  discordRoleRemovals: defineTable({
    discordId: v.string(), requestedAt: v.number(), attempts: v.number(), lastError: v.optional(v.string()), jobId: v.optional(v.id("_scheduled_functions")),
  }).index("by_discord", ["discordId"]),
  // The chapter bot's read API (#259, botApi.ts): one token bucket for its one key, so a loop in the bot is slowed down.
  botRequests: defineTable({ tokens: v.number(), tokensAt: v.number() }),
  // When the bot API first served each program event as it is now. Events live in code (src/lib/bot-api.ts), so this
  // is how /bot/v1/changes tells a new or moved one from an old one. `content` is its dates and text; `updatedAt` is 0
  // for the events already there when the API first ran.
  botEventVersions: defineTable({ eventId: v.string(), content: v.string(), updatedAt: v.number() }).index("by_event", ["eventId"]),
  // Gogo's community memory (#401, docs/GOGO.md): facts, and rules (what Gogo says or does, maybe on trigger words) staff or
  // a teacher taught, kept in
  // step with the bot. `version` comes from gogoState's counter. A deleted fact keeps its row for 30 days with its text
  // emptied, so the bot learns of it. `ref` is the bot's UUID for a fact it created; `addedBy` the account that added
  // one on the staff page; `teacherId` the Discord id of who taught a rule.
  gogoFacts: defineTable({
    kind: gogoKind, text: v.string(), topic: v.string(), source: gogoSource, teacherId: v.optional(v.string()), triggers: v.array(v.string()),
    pinned: v.boolean(), createdAt: v.number(), lastUsedAt: v.number(), version: v.number(),
    ref: v.optional(v.string()), addedBy: v.optional(v.string()), deletedAt: v.optional(v.number()),
  })
    .index("by_version", ["version"])
    .index("by_ref", ["ref"])
    .index("by_deleted", ["deletedAt"])
    // Gogo's memory search by words (gdgoc-bot#159); a deleted fact's text is empty, so it never matches.
    .searchIndex("search_text", { searchField: "text" }),
  // Each live fact's or rule's voyage-4 vector, for Gogo's memory search by meaning (gdgoc-bot#159, gogoMemory.ts). `text`
  // is what was embedded (embedText in src/lib/gogo-memory.ts); a change to it, or a delete, removes the row at once,
  // and the fact is embedded again. Apart from gogoFacts, so the sync and the staff page never read vectors.
  gogoFactVectors: defineTable({ factId: v.id("gogoFacts"), text: v.string(), embedding: v.array(v.float64()) })
    .index("by_fact", ["factId"])
    .vectorIndex("by_embedding", { vectorField: "embedding", dimensions: 1024 }),
  // Who may teach Gogo rules. `allowedBy` is a site account, or "discord:<id>" for an Administrator in Discord; `name` is
  // the name the bot last saw. A removed teacher stays as a tombstone for 30 days, like a fact.
  gogoTeachers: defineTable({
    discordId: v.string(), name: v.optional(v.string()), allowedAt: v.number(), allowedBy: v.string(), version: v.number(),
    removedAt: v.optional(v.number()),
  })
    .index("by_discord", ["discordId"])
    .index("by_version", ["version"])
    .index("by_removed", ["removedAt"]),
  // The server's public text channels as the bot reports them (name, category, position, whether CHAT_CHANNEL_IDS lists
  // it, `gone` and since when once it no longer does: forgotten 90 days later), with staff's settings for each.
  gogoChannels: defineTable({
    channelId: v.string(), name: v.string(), category: v.optional(v.string()), position: v.number(), envChat: v.boolean(), gone: v.boolean(), goneAt: v.optional(v.number()),
    reads: v.boolean(), chimes: v.boolean(), liveliness: gogoLiveliness, paused: v.boolean(), pausedUntil: v.optional(v.number()),
    version: v.number(), updatedAt: v.number(),
  })
    .index("by_channel", ["channelId"])
    .index("by_version", ["version"]),
  // Each WIB day's totals per channel (`dm` for every DM together), as the bot last pushed them. Counts only.
  gogoActivity: defineTable({
    day: v.string(), channelId: v.string(), answers: v.number(), chimeIns: v.number(), reactions: v.number(), requests: v.number(),
    limited: v.number(), learned: v.number(), costMicroUsd: v.number(), updatedAt: v.number(),
  }).index("by_day", ["day", "channelId"]),
  // Each WIB day's limit use, as the bot last pushed it.
  gogoDays: defineTable({
    day: v.string(), limits: v.object({ answers: gogoLimit, chimeIns: gogoLimit, digests: gogoLimit, triage: gogoLimit }), updatedAt: v.number(),
  }).index("by_day", ["day"]),
  // Who changed which Gogo fact, teacher or channel. `target` is the fact's id, the Discord id or the channel id; `detail`
  // says what changed (fields, never a fact's text). An account for the page, a Discord id for Discord, neither otherwise.
  gogoAudit: defineTable({
    at: v.number(), via: gogoVia, actorId: v.optional(v.string()), discordId: v.optional(v.string()), action: gogoAction,
    target: v.string(), detail: v.optional(v.string()),
  }).index("by_at", ["at"]),
  // One row: the version counter every Gogo change takes the next number from, the highest version purged with the
  // tombstones (`floor`), whether staff's channel settings decide (`channelsConfigured`), and when the bot imported.
  // `storeId` is a random name for this store, sent with every sync answer, so a bot pointed at another deployment or a
  // restored backup knows to start over.
  gogoState: defineTable({ version: v.number(), floor: v.number(), channelsConfigured: v.boolean(), importedAt: v.optional(v.number()), storeId: v.optional(v.string()) }),
  // The sync key's token bucket, and when the site last answered the bot with a 2xx.
  gogoRequests: defineTable({ tokens: v.number(), tokensAt: v.number(), lastSeenAt: v.optional(v.number()) }),
  // The member oprec (#464), one row: whether a first kenalan may finish, the public message beside it, and the owner who
  // last changed it. No row means closed (memberOprec.ts).
  memberOprec: defineTable({ open: v.boolean(), message: v.optional(v.string()), updatedBy: v.string(), updatedAt: v.number() }),
  // One row per access change made in the dashboard (accessLog.ts). Account IDs only: names are looked up when owners read it.
  // Dashboard roles (#696, ADR 0023): each a set of permission keys from `src/lib/permissions.ts`, kept normalised there.
  // `system` marks a role seeded to reproduce access from before roles ("admin", "techSupportHandler", …): it can be
  // edited but not deleted, and the old setters find it by that key until they go. A role with `tagDivision` is held
  // automatically by members whose Core Team or BoD tag in that division staff set or confirmed. At most
  // `roleLimits.roles` rows, so a check reads only the few it needs.
  roles: defineTable({
    name: v.string(), description: v.string(), permissions: v.array(v.string()),
    tagDivision: v.optional(v.string()), system: v.optional(v.string()),
    updatedAt: v.number(), updatedBy: v.string(),
  }).index("by_system", ["system"])
    .index("by_tag_division", ["tagDivision"]),
  // Who holds which role: one row per member and role, with who gave it and when. Tag roles are never assigned here.
  roleAssignments: defineTable({ ownerId: v.string(), roleId: v.id("roles"), assignedBy: v.string(), assignedAt: v.number() })
    .index("by_owner", ["ownerId", "roleId"])
    .index("by_role", ["roleId"]),
  // A signed-in session viewing the site as someone (#801, ADR 0024), one row per Better Auth session (`sessionId` in
  // the Convex token), deleted when the view ends; the access log keeps the history. `targetId` for a member, `roleId`
  // for a role (neither for a member without a role); `detail` as the log writes it ("user", "role:<name at start>").
  // Read-only: every public write is refused while a row is here.
  viewAs: defineTable({
    sessionId: v.string(), actorId: v.string(), mode: viewAsMode, targetId: v.optional(v.string()), roleId: v.optional(v.id("roles")),
    detail: v.string(), reason: v.string(), startedAt: v.number(), expiresAt: v.number(),
  }).index("by_session", ["sessionId"]),
  accessLog: defineTable({
    at: v.number(), actorId: v.string(), targetId: v.string(), change: accessChange,
    // The value before and after: "admin"/"member", "on"/"off", "active"/"deactivated", a community tag as "core:Technical",
    // or a cohort role key. Enrolment changes carry the cohort and enrolment; an unclaimed one has an empty `targetId`.
    from: v.string(), to: v.string(), assignmentId: v.optional(v.id("assignments")),
    cohortId: v.optional(v.id("cohorts")), enrolmentId: v.optional(v.id("enrolments")), gatheringId: v.optional(v.id("gatherings")),
    roleId: v.optional(v.id("roles")), detail: v.optional(v.string()),
    // The "Lihat sebagai" view a row happened in (#810): its start, its end, and each file opened during it, under the
    // staff account. The view's row id (gone once it ends, still the same on all of them), the member viewed as (empty
    // for a role) and its `detail` ("user" or "role:<name>").
    viewAs: v.optional(v.object({ id: v.id("viewAs"), targetId: v.string(), detail: v.string() })),
  })
    .index("by_at", ["at"])
    .index("by_target", ["targetId", "at"]),
  // One row per deleted account: who deleted it, when, and how many rows of each kind went. No personal data.
  // The last post to the incident channel per path and status (#303); failures since then are counted in `suppressed`.
  // `ips`: the distinct IPs of the failures held back since the last post, at most MAX_HELD_IPS (#621).
  incidentAlerts: defineTable({ key: v.string(), lastPostedAt: v.number(), suppressed: v.number(), ips: v.optional(v.array(v.string())) }).index("by_key", ["key"]),
  accountDeletions: defineTable({
    deletedAt: v.number(), deletedBy: v.string(),
    counts: v.object({
      appreciations: v.number(), appreciationReviews: v.number(), submissions: v.number(), submissionReviews: v.number(),
      files: v.number(), gameRuns: v.number(), gameBests: v.number(), reviewerGrants: v.number(), sessions: v.number(), accounts: v.number(),
      // Added with cohorts; rows from before them lack these.
      enrolments: v.optional(v.number()), mentorGrants: v.optional(v.number()),
      // Added with member cards and gatherings.
      cards: v.optional(v.number()), checkIns: v.optional(v.number()), helperGrants: v.optional(v.number()),
      // Added with Tech Support requests.
      techSupportRequests: v.optional(v.number()),
      // Added with uploaded profile photos.
      photos: v.optional(v.number()),
      // Added with Tech League teams: the teams the account left.
      leagueTeams: v.optional(v.number()),
      // Added with flag tasks (#240): solves and wrong-try counts.
      flagSolves: v.optional(v.number()), flagAttempts: v.optional(v.number()),
      // Added with Discord linking (#242): the site's link; the Discord account itself counts under `accounts`.
      discordLinks: v.optional(v.number()),
      // Added with Tech League participant profiles (#458).
      leagueParticipants: v.optional(v.number()),
      // Added with roles (#696): the account's role assignments.
      roleAssignments: v.optional(v.number()),
    }),
  }).index("by_deleted", ["deletedAt"]),
});
