import { ConvexError, v } from "convex/values";
import { query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { mutation, pagedQuery } from "./functions";
import type { Doc, Id } from "./_generated/dataModel";
import { participantAccess, requirePermission } from "./access";
import { documentsOf, leagueSubmissionsClosesAt, leagueSubmissionsOpenEarly, myTeam, paidAttempt, profileName } from "./league";
import {
  documentsFirst, duplicateFiles, duplicateProblem, leagueWorks, linkProblem, missingWorks, newReceipt, normalizeLink, sameWorks, submissionClosed, submissionLimits, submissionWindow, workField,
} from "../src/lib/league-submission";
import { guidebookFor } from "../src/lib/league-guidebook";
import { matchesSearch } from "../src/lib/list-params";
import { pageSlice } from "../src/lib/member-table";
import { leagueSeason, trackName, type LeagueTrack } from "../src/lib/league-team";
import { bucketConfig } from "../src/lib/s3-sign";

// What a Tech League team hands in (#180, PRD 8.6). The captain of a registered team fills the form and saves it whole:
// one Convex transaction that reads the server's clock, so the window is the server's, and that replaces the team's
// submission at once, so it is never partly changed. The save names the submission the form was opened on, so two
// devices cannot overwrite each other. Every member reads what is handed in (D10). Each save is kept in
// `leagueSubmissionVersions` for staff, with its own receipt; the team only ever sees the latest (D12).

function fail(code: string, message: string, fields?: Record<string, string>): never { throw new ConvexError({ code, message, ...(fields ? { fields } : {}) }); }

/** The submissions bucket from Convex env, or null while it is not set up: file fields then say uploads are not ready. */
export const bucket = () => bucketConfig({
  R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID, R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
  LEAGUE_SUBMISSIONS_BUCKET: process.env.LEAGUE_SUBMISSIONS_BUCKET, R2_ENDPOINT: process.env.R2_ENDPOINT,
});

type Ctx = QueryCtx | MutationCtx;
type Works = Pick<Doc<"leagueSubmissions">, "links" | "files">;

/** What a team saved before saving became one step (the unused `leagueSubmissions` table): read once to fill its first form, never written. */
const legacyDraftOf = (ctx: Ctx, teamId: Id<"leagueTeams">) => ctx.db.query("leagueSubmissions").withIndex("by_team", (q) => q.eq("teamId", teamId)).unique();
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

/** One save as the team (the latest) and staff (each) read it. */
export async function versionView(ctx: Ctx, row: Doc<"leagueSubmissionVersions">) {
  return {
    version: row.version, receipt: row.receipt, submittedAt: row.submittedAt, submittedBy: await profileName(ctx, row.submittedBy),
    ...(await worksOf(ctx, row.track, row)),
  };
}

/**
 * The captain of a registered team that has not withdrawn (#589), inside the submission window on the server's clock. Uploading, confirming
 * and saving all pass here, so staging's close time (`leagueSubmissionsClosesAt`) holds for each.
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

/**
 * The caller's team's submission, for every member: whether the team may hand in work, what is handed in now (`final`,
 * whose `version` only names it for the next save) and whether it has been changed since the first time (`changed`).
 * `draft` is what a team saved before saving became one step, shown only until its first hand-in, to fill that form.
 * `early` is staging's `LEAGUE_SUBMISSIONS_OPEN`; the page reads the window on its own clock, as the rest of Dashboard
 * Peserta does. `uploadsReady` says whether the bucket is set up. Null without a participant profile or a team. Never
 * the team code (#192).
 */
export const current = query({
  args: {},
  handler: async (ctx) => {
    const access = await participantAccess(ctx);
    if (!access?.participant || !access.active) return null;
    const row = await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", access.user._id).eq("season", leagueSeason)).first();
    const team = row && await ctx.db.get(row.teamId);
    if (!team) return null;
    const versions = await versionsOf(ctx, team._id);
    const final = versions[0] ? await versionView(ctx, versions[0]) : null;
    const legacy = final ? null : await legacyDraftOf(ctx, team._id);
    return {
      early: leagueSubmissionsOpenEarly(), uploadsReady: bucket() !== null, registered: await isRegistered(ctx, team), captain: team.captainId === access.user._id,
      track: team.track, guidebook: guidebookFor(team.track) !== null,
      // How many registration documents are still not uploaded; "Kumpulkan" waits for all of them (#520).
      documentsMissing: (await documentsOf(ctx, team._id, await ctx.db.query("leagueTeamMembers").withIndex("by_team", (q) => q.eq("teamId", team._id)).collect())).missing,
      draft: legacy ? await worksOf(ctx, team.track, legacy) : null, final,
      // Handed in more than once: the team reads "terakhir diubah", never a version number.
      changed: versions.length > 1,
    };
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
      links, files, submittedAt: now, submittedBy: user._id, guidebookAccepted: guidebookFor(team.track) !== null,
    };
    await ctx.db.insert("leagueSubmissionVersions", version);
    await ctx.db.patch(team._id, { submittedAt: now, updatedAt: now });
    return receiptOf(version);
  },
});

/**
 * One page of the teams that handed in work, for staff on the Tech League staff page, latest activity first (#787): in
 * `track` ("all" for every track), whose name or code holds `search`. Each row is what is handed in now and every
 * earlier save behind it (`history`, latest first). `all` counts every team that handed in, `total` those found.
 * Judging is #181, not this.
 *
 * A save stamps its team's `submittedAt`, so the season's teams, one index range, say which teams handed in and when;
 * the saves, their files and who made them are read only for the page's teams.
 */
export const staffSubmissions = pagedQuery({
  args: { search: v.string(), track: v.string(), page: v.number(), pageSize: v.number() },
  load: async (ctx) => {
    await requirePermission(ctx, "league.view");
    return ctx.db.query("leagueTeams").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect();
  },
  legacy: async (ctx, all) => {
    // The old list used the latest version, even without a submittedAt stamp on the team.
    const rows = await submissionRows(ctx, all);
    return rows.map((row) => ({ ...row, at: row.final.submittedAt })).sort((a, b) => b.at - a.at);
  },
  page: async (ctx, all, { search, track, page, pageSize }) => {
    const teams = all.filter((team): team is typeof team & { submittedAt: number } => team.submittedAt !== undefined);
    const term = search.slice(0, 80);
    const found = teams.filter((team) => (track === "all" || team.track === track) && matchesSearch(term, team.name, team.code))
      .sort((a, b) => b.submittedAt - a.submittedAt);
    const slice = pageSlice(found.length, page, pageSize);
    const rows = await submissionRows(ctx, found.slice(slice.start, slice.end));
    return { rows, all: teams.length, total: found.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount };
  },
});

async function submissionRows(ctx: QueryCtx, teams: Doc<"leagueTeams">[]) {
  const rows = await Promise.all(teams.map(async (team) => {
    const [final, ...history] = await Promise.all((await versionsOf(ctx, team._id)).map((row) => versionView(ctx, row)));
    return final ? { _id: team._id, name: team.name, code: team.code, track: team.track, trackName: trackName(team.track), final, history } : null;
  }));
  return rows.filter((row) => row !== null);
}
