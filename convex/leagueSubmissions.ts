import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { participantAccess, requireStaff } from "./access";
import { documentsOf, leagueSubmissionsClosesAt, leagueSubmissionsOpenEarly, myTeam, paidAttempt, profileName } from "./league";
import {
  documentsFirst, duplicateFiles, duplicateProblem, leagueWorks, linkProblem, missingWorks, newReceipt, normalizeLink, sameWorks, submissionClosed, submissionLimits, submissionWindow, workField,
} from "../src/lib/league-submission";
import { leagueSeason, trackName, type LeagueTrack } from "../src/lib/league-team";
import { bucketConfig } from "../src/lib/s3-sign";
import { techLeague } from "../src/lib/tech-league";

// What a Tech League team hands in (#180, PRD 8.6). The captain of a registered team saves a draft and presses
// "Kumpulkan"; every member reads both (D10). Each write is one Convex transaction that reads the server's clock, so the
// window is the server's, and "Kumpulkan" names the draft revision the captain saw, so two devices cannot submit
// different things as one. Every submitted version is kept and the latest counts (D12).

function fail(code: string, message: string, fields?: Record<string, string>): never { throw new ConvexError({ code, message, ...(fields ? { fields } : {}) }); }

/** The submissions bucket from Convex env, or null while it is not set up: file fields then say uploads are not ready. */
export const bucket = () => bucketConfig({
  R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID, R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
  LEAGUE_SUBMISSIONS_BUCKET: process.env.LEAGUE_SUBMISSIONS_BUCKET, R2_ENDPOINT: process.env.R2_ENDPOINT,
});

type Ctx = QueryCtx | MutationCtx;
type Works = Pick<Doc<"leagueSubmissions">, "links" | "files">;

export const draftOf = (ctx: Ctx, teamId: Id<"leagueTeams">) => ctx.db.query("leagueSubmissions").withIndex("by_team", (q) => q.eq("teamId", teamId)).unique();
const versionsOf = (ctx: Ctx, teamId: Id<"leagueTeams">) => ctx.db.query("leagueSubmissionVersions").withIndex("by_team", (q) => q.eq("teamId", teamId)).order("desc").collect();
/** A team hands in work once it is registered: its payment is confirmed, on the league or by staff's import. */
export const isRegistered = async (ctx: Ctx, team: Doc<"leagueTeams">) => Boolean(team.registration?.paid || await paidAttempt(ctx, team._id));

/** The links and files that belong to the team's category now, each file with what the server kept of it. */
export async function worksOf(ctx: Ctx, track: LeagueTrack, source: Works) {
  const links = source.links.filter((item) => workField(track, item.field)?.kind === "link");
  const files = [];
  for (const item of source.files) {
    if (workField(track, item.field)?.kind !== "file") continue;
    const upload = await ctx.db.get(item.uploadId);
    if (upload?.status === "stored") files.push({ field: item.field, uploadId: item.uploadId, name: upload.name, size: upload.size, type: upload.type, sha256: upload.sha256 ?? "", uploadedAt: upload.checkedAt ?? upload.createdAt });
  }
  return { links, files };
}

/** A submitted version as the team and staff read it. */
export async function versionView(ctx: Ctx, row: Doc<"leagueSubmissionVersions">) {
  return {
    version: row.version, receipt: row.receipt, submittedAt: row.submittedAt, submittedBy: await profileName(ctx, row.submittedBy), draftRevision: row.draftRevision,
    ...(await worksOf(ctx, row.track, row)),
  };
}

/**
 * The captain of a registered team that has not withdrawn (#589), inside the submission window on the server's clock. Saving, uploading, confirming,
 * removing and "Kumpulkan" all pass here, so staging's close time (`leagueSubmissionsClosesAt`) holds for each.
 */
export async function writer(ctx: MutationCtx) {
  const mine = await myTeam(ctx);
  if (mine.team.withdrawnAt) fail("WITHDRAWN", "Timmu sudah mengundurkan diri, jadi tidak bisa lagi mengumpulkan karya.");
  if (mine.team.captainId !== mine.user._id) fail("FORBIDDEN", "Kapten timmu yang menyimpan dan mengumpulkan karya.");
  if (!(await isRegistered(ctx, mine.team))) fail("NOT_REGISTERED", "Karya bisa dikumpulkan setelah timmu terdaftar. Selesaikan pendaftaran di menu Pendaftaran.");
  const closesAt = leagueSubmissionsClosesAt();
  const state = submissionWindow(Date.now(), leagueSubmissionsOpenEarly(), closesAt);
  if (state !== "open") fail("CLOSED", submissionClosed(state, closesAt));
  return mine;
}

/** Writes the team's draft with the next revision and returns it. */
export async function writeDraft(ctx: MutationCtx, team: Doc<"leagueTeams">, userId: string, works: Works) {
  const draft = await draftOf(ctx, team._id);
  const revision = (draft?.revision ?? 0) + 1;
  const row = { ...works, revision, updatedAt: Date.now(), updatedBy: userId };
  if (draft) await ctx.db.patch(draft._id, row);
  else await ctx.db.insert("leagueSubmissions", { teamId: team._id, season: leagueSeason, ...row });
  return revision;
}

/**
 * The caller's team's submission, for every member: whether the team may hand in work, the draft as the captain last
 * saved it, the latest submitted version, how many there are, and whether the draft differs from that version (`unsent`). `early` is staging's `LEAGUE_SUBMISSIONS_OPEN`; the
 * page reads the window on its own clock, as the rest of Dashboard Peserta does. `uploadsReady` says whether the bucket
 * is set up. Null without a participant profile or a team. Never the team code (#192).
 */
export const current = query({
  args: {},
  handler: async (ctx) => {
    const access = await participantAccess(ctx);
    if (!access?.participant || !access.active) return null;
    const row = await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", access.user._id).eq("season", leagueSeason)).first();
    const team = row && await ctx.db.get(row.teamId);
    if (!team) return null;
    const [draft, versions] = await Promise.all([draftOf(ctx, team._id), versionsOf(ctx, team._id)]);
    const view = draft ? { revision: draft.revision, updatedAt: draft.updatedAt, ...(await worksOf(ctx, team.track, draft)) } : null;
    const final = versions[0] ? await versionView(ctx, versions[0]) : null;
    return {
      early: leagueSubmissionsOpenEarly(), uploadsReady: bucket() !== null, registered: await isRegistered(ctx, team), captain: team.captainId === access.user._id,
      track: team.track, guidebook: techLeague.guidebookUrl !== null,
      // How many registration documents are still not uploaded; "Kumpulkan" waits for all of them (#520).
      documentsMissing: (await documentsOf(ctx, team._id, await ctx.db.query("leagueTeamMembers").withIndex("by_team", (q) => q.eq("teamId", team._id)).collect())).missing,
      draft: view, final, versions: versions.length,
      // Handed in more than once: the team reads "terakhir diubah", never a version number.
      changed: versions.length > 1,
      // The draft holds something the latest version does not, by content (`sameWorks`), not by revision number.
      unsent: Boolean(view && final && !sameWorks(view, final)),
    };
  },
});

/**
 * Saves the draft's links: one address per link item of the team's category, each checked as on the form. An empty
 * address clears the item. Files are attached as they upload, so they are not part of this. Saving the same links again
 * changes nothing and keeps the revision.
 */
export const saveDraft = mutation({
  args: { links: v.array(v.object({ field: v.string(), url: v.string() })) },
  handler: async (ctx, args) => {
    const { user, team } = await writer(ctx);
    const errors: Record<string, string> = {};
    const links = [];
    for (const field of leagueWorks[team.track]) {
      if (field.kind !== "link") continue;
      const typed = args.links.find((item) => item.field === field.key)?.url ?? "";
      const problem = linkProblem(field, typed);
      if (problem) errors[field.key] = problem;
      else if (typed.trim()) links.push({ field: field.key, url: normalizeLink(typed)! });
    }
    if (Object.keys(errors).length) fail("VALIDATION", "Periksa tautan yang ditandai, lalu simpan lagi.", errors);
    const draft = await draftOf(ctx, team._id);
    if (draft && JSON.stringify(draft.links) === JSON.stringify(links)) return draft.revision;
    return writeDraft(ctx, team, user._id, { links, files: draft?.files ?? [] });
  },
});

/**
 * "Kumpulkan" (PRD 8.6): hands in the draft at `revision` as the team's next version. One transaction checks the
 * captain, the registration, the window on the server's clock, that the draft is still the revision the captain saw,
 * that every member's registration documents are uploaded in Dokumen (#520; uploaded is enough, accepted or not),
 * that every required item of the category is there, and that no two items hold the very same file. A retry with a revision already handed in returns that
 * version and writes nothing, also after the deadline, and so does a draft that holds exactly what the latest version does. The team may hand in again until the deadline; each time is a
 * new version with its own receipt number, and the latest counts.
 */
export const submit = mutation({
  args: { revision: v.number(), accepted: v.boolean() },
  handler: async (ctx, { revision, accepted }) => {
    const mine = await myTeam(ctx);
    const versions = await versionsOf(ctx, mine.team._id);
    const receiptOf = (row: Pick<Doc<"leagueSubmissionVersions">, "version" | "receipt" | "submittedAt">) => ({ version: row.version, receipt: row.receipt, submittedAt: row.submittedAt });
    if (mine.team.captainId === mine.user._id && versions[0]?.draftRevision === revision) return receiptOf(versions[0]);
    const { user, team } = await writer(ctx);
    const draft = await draftOf(ctx, team._id);
    if (!draft) fail("INCOMPLETE", "Belum ada karya yang disimpan.");
    if (draft.revision !== revision) fail("CONFLICT", "Draf timmu berubah sejak halaman ini dibuka. Periksa lagi isinya, lalu kumpulkan.");
    if (!accepted) fail("VALIDATION", "Centang pernyataan di atas tombol Kumpulkan.");
    // The registration documents come first (#520): every current member's, uploaded, whatever the committee has said.
    const members = await ctx.db.query("leagueTeamMembers").withIndex("by_team", (q) => q.eq("teamId", team._id)).collect();
    const documents = await documentsOf(ctx, team._id, members);
    if (!documents.submitted) fail("DOCUMENTS", documentsFirst(documents.missing));
    const works = await worksOf(ctx, team.track, draft);
    // Nothing changed since the latest version, whatever the revision says: that version stands, with its receipt.
    if (versions[0] && sameWorks(works, await versionView(ctx, versions[0]))) return receiptOf(versions[0]);
    const missing = missingWorks(team.track, works);
    if (missing.length) fail("INCOMPLETE", `Belum lengkap: ${missing.join(", ")}.`);
    const same = duplicateFiles(works.files)[0];
    if (same) fail("DUPLICATE", duplicateProblem(team.track, same));
    const now = Date.now();
    if (versions.filter((row) => row.submittedAt > now - submissionLimits.windowMs).length >= submissionLimits.submitsPerHour) fail("RATE_LIMITED", "Timmu terlalu sering mengumpulkan. Coba lagi sebentar lagi.");
    const version = {
      teamId: team._id, season: leagueSeason, track: team.track, version: (versions[0]?.version ?? 0) + 1, draftRevision: revision, receipt: newReceipt(),
      links: works.links, files: works.files.map((file) => ({ field: file.field, uploadId: file.uploadId })), submittedAt: now, submittedBy: user._id,
      guidebookAccepted: techLeague.guidebookUrl !== null,
    };
    await ctx.db.insert("leagueSubmissionVersions", version);
    await ctx.db.patch(team._id, { submittedAt: now, updatedAt: now });
    return receiptOf(version);
  },
});

/**
 * "Kumpulkan" and "Simpan perubahan" (PRD 8.6): replaces the team's whole submission with what the form holds, in one
 * transaction, so what is handed in is never partly changed. `links` are the form's addresses and `files` one stored
 * upload per file item; `base` is the submission the form was opened on (0 before the first), so a save from a second
 * device is refused instead of overwriting. It checks the captain, the registration, the window on the server's clock,
 * every member's registration documents (#520), each link, that each upload is the team's own stored file for that item,
 * that every required item is there and that no two items hold the very same file; a refusal names the item. A retry
 * that holds exactly what is handed in returns that receipt and writes nothing, also after the deadline. Each save is
 * recorded with its own receipt number for staff; the team sees the latest.
 */
export const save = mutation({
  args: { base: v.number(), links: v.array(v.object({ field: v.string(), url: v.string() })), files: v.array(v.object({ field: v.string(), uploadId: v.id("leagueUploads") })), accepted: v.boolean() },
  handler: async (ctx, args) => {
    const mine = await myTeam(ctx);
    const track = mine.team.track;
    const versions = await versionsOf(ctx, mine.team._id);
    const latest = versions[0];
    const receiptOf = (row: Pick<Doc<"leagueSubmissionVersions">, "version" | "receipt" | "submittedAt">) => ({ version: row.version, receipt: row.receipt, submittedAt: row.submittedAt });
    // What the form holds, as far as it is valid: the problems are named below, once the caller is known to be the captain.
    const errors: Record<string, string> = {};
    const links = [];
    const files = [];
    let stray: string | null = null;
    for (const field of leagueWorks[track]) {
      if (field.kind === "link") {
        const typed = args.links.find((item) => item.field === field.key)?.url ?? "";
        const problem = linkProblem(field, typed);
        if (problem) errors[field.key] = problem;
        else if (typed.trim()) links.push({ field: field.key, url: normalizeLink(typed)! });
        continue;
      }
      const item = args.files.find((entry) => entry.field === field.key);
      const upload = item && await ctx.db.get(item.uploadId);
      if (upload && upload.teamId === mine.team._id && upload.field === field.key && upload.status === "stored") files.push({ field: field.key, uploadId: upload._id });
      else if (item) stray ??= field.label;
    }
    const works = await worksOf(ctx, track, { links, files });
    const clean = !Object.keys(errors).length && !stray;
    if (clean && latest && mine.team.captainId === mine.user._id && sameWorks(works, await worksOf(ctx, latest.track, latest))) return receiptOf(latest);
    const { user, team } = await writer(ctx);
    if (args.base !== (latest?.version ?? 0)) fail("CONFLICT", "Karya timmu diubah dari perangkat lain; muat ulang halaman ini, lalu ubah lagi.");
    if (Object.keys(errors).length) fail("VALIDATION", "Periksa tautan yang ditandai, lalu simpan lagi.", errors);
    if (stray) fail("VALIDATION", `Berkas ${stray} tidak ditemukan. Unggah ulang berkasnya.`);
    if (!args.accepted) fail("VALIDATION", "Centang pernyataan di atas tombolnya.");
    const members = await ctx.db.query("leagueTeamMembers").withIndex("by_team", (q) => q.eq("teamId", team._id)).collect();
    const documents = await documentsOf(ctx, team._id, members);
    if (!documents.submitted) fail("DOCUMENTS", documentsFirst(documents.missing));
    const missing = missingWorks(track, works);
    if (missing.length) fail("INCOMPLETE", `Belum lengkap: ${missing.join(", ")}.`);
    const same = duplicateFiles(works.files)[0];
    if (same) fail("DUPLICATE", duplicateProblem(track, same));
    const now = Date.now();
    if (versions.filter((row) => row.submittedAt > now - submissionLimits.windowMs).length >= submissionLimits.submitsPerHour) fail("RATE_LIMITED", "Timmu terlalu sering menyimpan karya. Coba lagi sebentar lagi.");
    const version = {
      teamId: team._id, season: leagueSeason, track, version: (latest?.version ?? 0) + 1, draftRevision: 0, receipt: newReceipt(),
      links, files, submittedAt: now, submittedBy: user._id, guidebookAccepted: techLeague.guidebookUrl !== null,
    };
    await ctx.db.insert("leagueSubmissionVersions", version);
    await ctx.db.patch(team._id, { submittedAt: now, updatedAt: now });
    return receiptOf(version);
  },
});

/**
 * "Kembalikan ke versi N": sets the draft back to the links and files of the latest submitted version, for a captain
 * who changed the draft and does not want to hand those changes in. The files taken out of the draft stay in the bucket.
 * Returns the draft's revision; a draft that already holds that version is left alone.
 */
export const restore = mutation({
  args: {},
  handler: async (ctx) => {
    const { user, team } = await writer(ctx);
    const [draft, versions] = await Promise.all([draftOf(ctx, team._id), versionsOf(ctx, team._id)]);
    const latest = versions[0];
    if (!latest) fail("NOT_FOUND", "Belum ada versi yang dikumpulkan.");
    if (draft && sameWorks(await worksOf(ctx, team.track, draft), await worksOf(ctx, team.track, latest))) return draft.revision;
    return writeDraft(ctx, team, user._id, { links: latest.links, files: latest.files });
  },
});

/**
 * Every team's work for staff, on the Tech League staff page: the latest submitted version, the draft, and how many
 * versions there are, latest activity first. Teams that have saved nothing are left out. `draftChanged` says the draft
 * holds something the last "Kumpulkan" did not, so staff know the team may hand in again. Judging is #181, not this.
 */
export const staffSubmissions = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const teams = await ctx.db.query("leagueTeams").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect();
    const rows = [];
    for (const team of teams) {
      const [draft, versions] = await Promise.all([draftOf(ctx, team._id), versionsOf(ctx, team._id)]);
      if (!draft && !versions.length) continue;
      const final = versions[0] ? await versionView(ctx, versions[0]) : null;
      const view = draft ? { revision: draft.revision, updatedAt: draft.updatedAt, ...(await worksOf(ctx, team.track, draft)) } : null;
      rows.push({
        _id: team._id, name: team.name, code: team.code, track: team.track, trackName: trackName(team.track),
        // Every earlier save, latest first, for disputes about timing: staff only, behind a disclosure.
        history: await Promise.all(versions.slice(1).map((row) => versionView(ctx, row))),
        draft: view, final, versions: versions.length, draftChanged: Boolean(view && final && !sameWorks(view, final)),
        at: Math.max(draft?.updatedAt ?? 0, final?.submittedAt ?? 0),
      });
    }
    return rows.sort((a, b) => b.at - a.at);
  },
});
