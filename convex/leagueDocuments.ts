import { ConvexError, v } from "convex/values";
import { internalAction, internalMutation, internalQuery, query, type MutationCtx } from "./_generated/server";
import { action, fileOpenAction, mutation, requireUploadsOpen } from "./functions";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { can, dashboardAccess, openedBy, participantAccess, permissionsOf, requirePermission } from "./access";
import { logAccess } from "./accessLog";
import { documentsOf, leagueDocumentsClosesAt, leagueTeamsOpenEarly, myTeam, profileName, staffLockOf, storedDocuments } from "./league";
import { bucket, isRegistered } from "./leagueSubmissions";
import { readBack } from "./leagueUploads";
import { documentFileName, documentKind, documentLimits, documentProgress, documentsClosed, documentsWindow, leagueDocuments, maxReasonLength } from "../src/lib/league-document";
import { compareReviewRows, countDocuments, filterReviewFacts, levelFilters, matchesTeamSearch, noReviewFilters, requestFilters, reviewFilters, reviewKinds, reviewRegistrations, reviewStateIn, reviewStateOf, teamLevel, type ReviewFilters, type ReviewKind } from "../src/lib/league-review";
import { pageSlice } from "../src/lib/member-table";
import { fileFormats, fileProblem, formatOf, signedUrlSeconds, type FileFormat } from "../src/lib/league-submission";
import { leagueSeason, registrationState, trackName } from "../src/lib/league-team";
import { attachment, inline, presign } from "../src/lib/s3-sign";

// Each team member's registration documents (#520, PRD 8.2): proof of active study, of following @gdgoc.ipb, and of the
// twibbon post. They are personal data, kept in the same private bucket as the works and through the same steps
// (leagueUploads.ts): a signed `PUT` for one object, then the server reads it back and checks its size, first bytes
// and SHA-256. The captain uploads for every member, inside the window on the server's clock. Every member sees every
// member's status; a file opens only for the member it is about, the captain, and reviewers, who decide on each
// document from its team's page (`reviewTeams`, `reviewTeam` and `decide`, at the end of this file).

function fail(code: string, message: string): never { throw new ConvexError({ code, message }); }
const notReady = "Unggahan berkas belum siap. Coba lagi nanti.";
const gone = "Dokumen ini tidak ditemukan.";

/** The document kind, or a refusal. */
function kindOf(key: string) {
  const kind = documentKind(key);
  if (!kind) fail("VALIDATION", "Jenis dokumen ini tidak dikenal.");
  return kind;
}

/** Why documents wait for payment (#857): the order is pay, then documents, then works. */
const payFirst = "Dokumen bisa diunggah setelah timmu terdaftar. Selesaikan pembayaran di menu Pendaftaran.";

/**
 * The captain of a registered team (#857: paid, imported as paid or marked paid by staff), inside the documents window on
 * the server's clock, and the member of their team the document is about.
 */
async function uploader(ctx: MutationCtx, memberId: Id<"leagueTeamMembers">) {
  const mine = await myTeam(ctx);
  if (mine.team.captainId !== mine.user._id) fail("FORBIDDEN", "Kapten timmu yang mengunggah dokumen semua anggota.");
  const closesAt = leagueDocumentsClosesAt();
  const state = documentsWindow(Date.now(), leagueTeamsOpenEarly(), closesAt);
  if (state !== "open") fail("CLOSED", documentsClosed(state, closesAt));
  if (!(await isRegistered(ctx, mine.team))) fail("NOT_REGISTERED", payFirst);
  const member = await ctx.db.get(memberId);
  if (!member || member.teamId !== mine.team._id) fail("NOT_FOUND", "Anggota ini tidak ada di timmu.");
  return { ...mine, member };
}

/** The member's stored document of one kind in this team, if any. */
async function currentOf(ctx: MutationCtx, teamId: Id<"leagueTeams">, ownerId: string, kind: string) {
  return (await storedDocuments(ctx, teamId)).find((row) => row.ownerId === ownerId && row.kind === kind) ?? null;
}
const locked = "Dokumen ini sudah diterima panitia, jadi tidak bisa diganti.";

/**
 * The caller's team's documents, for every member: per member and kind where it stands, the reason when the committee
 * asked for it again, and the file itself (`file`) only for the member it is about and for the captain. `early` and
 * `closesAt` are the window as this deployment has it; the page reads it on its own clock. `registered` says the team has
 * paid, which uploading needs (#857), and `accepted` is "Diterima": paid and every document accepted. Null without a
 * participant profile or a team.
 */
export const current = query({
  args: {},
  handler: async (ctx) => {
    const access = await participantAccess(ctx);
    if (!access?.participant || !access.active) return null;
    const row = await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", access.user._id).eq("season", leagueSeason)).first();
    const team = row && await ctx.db.get(row.teamId);
    if (!team) return null;
    const captain = team.captainId === access.user._id;
    const rows = await ctx.db.query("leagueTeamMembers").withIndex("by_team", (q) => q.eq("teamId", team._id)).collect();
    const stored = await storedDocuments(ctx, team._id);
    const progress = await documentsOf(ctx, team._id, rows);
    const registered = await isRegistered(ctx, team);
    return {
      early: leagueTeamsOpenEarly(), closesAt: leagueDocumentsClosesAt(), uploadsReady: bucket() !== null, captain, progress, registered,
      accepted: progress.complete && registered,
      members: await Promise.all(rows.map(async (item) => ({
        _id: item._id, name: await profileName(ctx, item.ownerId), you: item._id === row._id, captain: item.ownerId === team.captainId,
        documents: leagueDocuments.kinds.map((kind) => {
          const document = stored.find((entry) => entry.ownerId === item.ownerId && entry.kind === kind.key);
          return {
            kind: kind.key, review: document?.review ?? null, reason: document?.review === "again" ? document.reason ?? null : null, uploadedAt: document?.checkedAt ?? null,
            file: document && (captain || item._id === row._id) ? { documentId: document._id, name: document.name, size: document.size } : null,
          };
        }),
      }))),
    };
  },
});

/** Checks the captain, the window, the member, the kind and the file's declared type and size, then records a pending upload. */
export const claim = internalMutation({
  args: { memberId: v.id("leagueTeamMembers"), kind: v.string(), name: v.string(), type: v.string(), size: v.number() },
  handler: async (ctx, args) => {
    const { user, team, member } = await uploader(ctx, args.memberId);
    if (!bucket()) fail("UPLOADS_OFF", notReady);
    const kind = kindOf(args.kind);
    if ((await currentOf(ctx, team._id, member.ownerId, kind.key))?.review === "accepted") fail("LOCKED", locked);
    const problem = fileProblem(kind, args.type, args.size);
    if (problem) fail("VALIDATION", problem);
    const now = Date.now();
    const recent = await ctx.db.query("leagueDocuments").withIndex("by_team", (q) => q.eq("teamId", team._id).gt("createdAt", now - documentLimits.windowMs)).collect();
    if (recent.length >= documentLimits.uploadsPerHour) fail("RATE_LIMITED", "Timmu terlalu sering mengunggah. Coba lagi sebentar lagi.");
    const format = formatOf(kind, args.type)!;
    const key = `${leagueSeason.replace(/\W+/g, "-")}/${team.code}/dokumen/${member._id}/${kind.key}/${crypto.randomUUID()}.${fileFormats[format].extension}`;
    const name = args.name.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 200) || `${kind.key}.${fileFormats[format].extension}`;
    const documentId = await ctx.db.insert("leagueDocuments", {
      teamId: team._id, season: leagueSeason, ownerId: member.ownerId, kind: kind.key, format, key, name, type: args.type, size: args.size, status: "pending", createdBy: user._id, createdAt: now,
    });
    return { documentId, key };
  },
});

/**
 * Gives the captain an address to upload one member's document to, for five minutes. The signature covers the content
 * type and the exact size the server accepted. `confirm` must follow the upload.
 */
export const request = action({
  args: { memberId: v.id("leagueTeamMembers"), kind: v.string(), name: v.string(), type: v.string(), size: v.number() },
  handler: async (ctx, args): Promise<{ documentId: Id<"leagueDocuments">; url: string }> => {
    requireUploadsOpen();
    const { documentId, key } = await ctx.runMutation(internal.leagueDocuments.claim, args);
    const config = bucket();
    if (!config) fail("UPLOADS_OFF", notReady);
    const url = await presign(config, { method: "PUT", key, expiresIn: signedUrlSeconds, now: Date.now(), headers: { "content-type": args.type, "content-length": String(args.size) } });
    return { documentId, url };
  },
});

/** A pending upload of the caller's team, for its captain: where the object is and what it must be. */
export const pending = internalQuery({
  args: { documentId: v.id("leagueDocuments") },
  handler: async (ctx, { documentId }) => {
    const { user, team } = await myTeam(ctx);
    const document = await ctx.db.get(documentId);
    if (!document || document.teamId !== team._id || team.captainId !== user._id) fail("NOT_FOUND", gone);
    return { key: document.key, kind: document.kind, format: document.format as FileFormat, size: document.size, status: document.status };
  },
});

/**
 * After the browser has uploaded: reads the object back and accepts it only if its size is the one declared and its
 * first bytes are those of its format. An accepted file becomes the member's document of that kind, waiting for the
 * committee, and the file it replaces is deleted; a refused one says why and nothing changes.
 */
export const confirm = action({
  args: { documentId: v.id("leagueDocuments") },
  handler: async (ctx, { documentId }): Promise<{ error?: string }> => {
    const upload = await ctx.runQuery(internal.leagueDocuments.pending, { documentId });
    if (upload.status !== "pending") return upload.status === "rejected" ? { error: "Berkas ini ditolak. Unggah ulang." } : {};
    const config = bucket();
    if (!config) fail("UPLOADS_OFF", notReady);
    return ctx.runMutation(internal.leagueDocuments.settle, { documentId, ...(await readBack(config, kindOf(upload.kind), upload)) });
  },
});

/** Records what `confirm` found. A stored file takes the place of the member's document of that kind, by the captain, inside the window. */
export const settle = internalMutation({
  args: { documentId: v.id("leagueDocuments"), size: v.optional(v.number()), sha256: v.optional(v.string()), error: v.optional(v.string()) },
  handler: async (ctx, { documentId, size, sha256, error }): Promise<{ error?: string }> => {
    const document = await ctx.db.get(documentId);
    if (!document || document.status !== "pending") return document?.status === "rejected" || !document ? { error: error ?? "Berkas ini ditolak. Unggah ulang." } : {};
    const now = Date.now();
    if (error || size === undefined || !sha256) {
      await ctx.db.patch(documentId, { status: "rejected", error: error ?? "Tidak terbaca.", checkedAt: now });
      return { error: error ?? "Berkas ini tidak terbaca. Unggah ulang." };
    }
    const member = await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", document.ownerId).eq("season", document.season)).first();
    if (!member) fail("NOT_FOUND", "Anggota ini tidak ada di timmu.");
    const { team } = await uploader(ctx, member._id);
    if (document.teamId !== team._id) fail("NOT_FOUND", gone);
    const old = await currentOf(ctx, team._id, document.ownerId, document.kind);
    if (old?.review === "accepted") fail("LOCKED", locked);
    if (old) {
      await ctx.db.patch(old._id, { status: "replaced", review: undefined });
      await ctx.scheduler.runAfter(0, internal.leagueDocuments.purge, { keys: [old.key] });
    }
    await ctx.db.patch(documentId, { status: "stored", size, sha256, checkedAt: now, review: "waiting" });
    return {};
  },
});

/**
 * The captain deletes a member's stored document before the committee has accepted it, inside the window (#827): it goes
 * back to "Belum diunggah" and its file is deleted. As with replacing one, an accepted document is locked; the team asks
 * the committee, who can ask for it again. The row is marked `replaced`, which `storedDocuments` leaves out, so nothing
 * else reads it. Called again on a document that is already gone, it does nothing.
 */
export const remove = mutation({
  args: { documentId: v.id("leagueDocuments") },
  handler: async (ctx, { documentId }): Promise<void> => {
    const document = await ctx.db.get(documentId);
    if (!document) fail("NOT_FOUND", gone);
    const member = await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", document.ownerId).eq("season", document.season)).first();
    if (!member) fail("NOT_FOUND", gone);
    const { team } = await uploader(ctx, member._id);
    if (document.teamId !== team._id) fail("NOT_FOUND", gone);
    if (document.status !== "stored") return;
    if (document.review === "accepted") fail("LOCKED", locked);
    await ctx.db.patch(document._id, { status: "replaced", review: undefined });
    await ctx.scheduler.runAfter(0, internal.leagueDocuments.purge, { keys: [document.key] });
  },
});

/**
 * Deletes objects from the bucket: a document a newer file replaced, one the captain deleted, and a member's documents when they leave their
 * team or their account is deleted (league.removeRow). Each is tried once; one that fails stays in the bucket with no
 * row pointing at it.
 */
export const purge = internalAction({
  args: { keys: v.array(v.string()) },
  handler: async (_ctx, { keys }) => {
    const config = bucket();
    if (!config) return;
    for (const key of keys) {
      try { await fetch(await presign(config, { method: "DELETE", key, expiresIn: 60, now: Date.now() }), { method: "DELETE" }); } catch { /* left in the bucket */ }
    }
  },
});

/** What a reviewer and the log call one document: "Bukti … · Nama, tim “…”". */
export async function documentLabel(ctx: MutationCtx, document: Doc<"leagueDocuments">, team: Doc<"leagueTeams">) {
  return `${documentKind(document.kind)?.label ?? document.kind} · ${await profileName(ctx, document.ownerId)}, tim “${team.name}”`;
}

/**
 * Who may open a stored document, and under which name: the member it is about and their captain, under the name it
 * was uploaded with; or a reviewer, under the team's code, the kind and the member, with a line in the owners' log.
 * During a view (#810), as the account the view shows, and every open is logged under the staff account.
 */
export const access = internalMutation({
  args: { documentId: v.id("leagueDocuments") },
  handler: async (ctx, { documentId }) => {
    const caller = await dashboardAccess(ctx, { opening: true });
    const document = await ctx.db.get(documentId);
    const team = document && await ctx.db.get(document.teamId);
    if (!caller?.active || !document || !team || document.status !== "stored") fail("NOT_FOUND", gone);
    const member = await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", caller.user._id).eq("season", team.season)).first();
    const own = member?.teamId === team._id && (document.ownerId === caller.user._id || team.captainId === caller.user._id);
    if (!own && !(await permissionsOf(ctx, caller)).has("league.documents.review")) fail("NOT_FOUND", gone);
    const name = own ? document.name : documentFileName(team.code, document.kind, await profileName(ctx, document.ownerId), document.format as FileFormat);
    if (!own || caller.viewAs) await logAccess(ctx, { ...openedBy(caller), targetId: document.ownerId, change: "leagueDocumentDownload", from: await documentLabel(ctx, document, team), to: name });
    return { key: document.key, name };
  },
});

/**
 * A download address for one stored document, for five minutes. `preview` asks for it to show in the browser rather
 * than be saved, for a reviewer's preview (#681); who may open it, and the log, are the same.
 */
export const download = fileOpenAction({
  args: { documentId: v.id("leagueDocuments"), preview: v.optional(v.boolean()) },
  handler: async (ctx, { documentId, preview }): Promise<string> => {
    const { key, name } = await ctx.runMutation(internal.leagueDocuments.access, { documentId });
    const config = bucket();
    if (!config) fail("UPLOADS_OFF", "Penyimpanan berkas belum siap.");
    return presign(config, { method: "GET", key, expiresIn: signedUrlSeconds, now: Date.now(), query: { "response-content-disposition": (preview ? inline : attachment)(name) } });
  },
});

// ——— Review (#520) ———

const literals = <T extends string>(values: readonly T[]) => v.union(...values.map((value) => v.literal(value)));

/**
 * The season's teams for holders of `league.documents.review`, one row per team: its documents in numbers, where they
 * stand (`reviewStateOf`), since when the oldest waiting one has waited, where it stands with registration, whether a
 * withdrawal or removal request waits (`requests`), and whether the team is "Diterima".
 *
 * One page of the teams in `state` (or all) whose name, code or a member's name holds `search`, in `track`,
 * `registration`, `level` and `requests`; what waits longest first. `kind` narrows the documents counted, so the state,
 * the numbers and the wait are that kind's, while "Diterima" still needs every kind. `counts` gives each state's number
 * of teams in the other filters, and `options` each select's options' (#786). The filters other than the first three
 * are optional, so a page from before them keeps working while the frontend and Convex deploy apart.
 *
 * It reads the season in a fixed number of index ranges, whatever the number of teams: the teams, their members, the
 * stored documents, the payments and the waiting requests (#471, #667). The participants, for a member's name and level,
 * are a fifth more and only read for a search or a level, so `options.level` is null without one.
 */
export const reviewTeams = query({
  args: {
    search: v.string(), state: literals(reviewFilters), track: v.string(),
    kind: v.optional(literals(reviewKinds)), registration: v.optional(literals(reviewRegistrations)), level: v.optional(literals(levelFilters)), requests: v.optional(literals(requestFilters)),
    page: v.number(), pageSize: v.number(),
  },
  handler: async (ctx, { search, page, pageSize, ...given }) => {
    await requirePermission(ctx, "league.documents.review");
    const filters: ReviewFilters = { ...noReviewFilters, ...Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined)) } as ReviewFilters;
    const term = search.trim().slice(0, 80);
    const now = Date.now();
    const levels = Boolean(term) || filters.level !== "all";
    const [teams, members, payments, requests, participants, ...stored] = await Promise.all([
      ctx.db.query("leagueTeams").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect(),
      ctx.db.query("leagueTeamMembers").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect(),
      ctx.db.query("leaguePayments").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect(),
      ctx.db.query("leagueWithdrawals").withIndex("by_state", (q) => q.eq("season", leagueSeason).eq("state", "waiting")).collect(),
      levels ? ctx.db.query("leagueParticipants").collect() : [],
      ...(["waiting", "again", "accepted"] as const).map((review) => ctx.db.query("leagueDocuments").withIndex("by_review", (q) => q.eq("season", leagueSeason).eq("review", review)).collect()),
    ]);
    const documents = stored.flat().filter((row) => row.status === "stored" && row.review).map((row) => ({ teamId: row.teamId, ownerId: row.ownerId, kind: row.kind, review: row.review!, at: row.checkedAt ?? row.createdAt }));
    const counted = new Map(reviewKinds.map((kind) => [kind, kind === "all" ? countDocuments(members, documents) : countDocuments(members, documents.filter((row) => row.kind === kind), 1)]));
    const paidRows = new Map(payments.filter((row) => row.status === "paid").map((row) => [row.teamId as string, row]));
    const waitingRequests = new Set(requests.map((row) => row.teamId as string));
    const profiles = new Map(participants.filter((row) => row.season === leagueSeason).map((row) => [row.ownerId, row]));
    const rowsOf = new Map<string, typeof members>();
    for (const row of members) { const rows = rowsOf.get(row.teamId); if (rows) rows.push(row); else rowsOf.set(row.teamId, [row]); }
    const facts = teams.flatMap((team) => {
      const rows = rowsOf.get(team._id) ?? [];
      if (!matchesTeamSearch(term, team, rows.map((row) => profiles.get(row.ownerId)?.fullName ?? ""))) return [];
      const withdrawn = Boolean(team.withdrawnAt);
      const of = (kind: ReviewKind) => counted.get(kind)!.get(team._id) ?? { needed: 0, accepted: 0, waiting: 0, again: 0, missing: 0, waitingSince: null, lastUploadAt: null };
      return [{
        team, rows, withdrawn, track: team.track, requests: waitingRequests.has(team._id),
        registration: registrationState({ registration: team.registration ?? null, lock: staffLockOf(team), paid: paidRows.get(team._id) ?? null }, now),
        level: teamLevel(rows.map((row) => profiles.get(row.ownerId)?.institutionKind)),
        documents: Object.fromEntries(reviewKinds.map((kind) => [kind, of(kind)])) as Record<ReviewKind, ReturnType<typeof of>>,
      }];
    });
    const { shown, counts, all, options } = filterReviewFacts(facts, filters, { levels });
    const sorted = shown.map((fact) => ({ fact, name: fact.team.name, waitingSince: fact.withdrawn ? null : fact.documents[filters.kind].waitingSince })).sort(compareReviewRows);
    const slice = pageSlice(sorted.length, page, pageSize);
    return {
      rows: sorted.slice(slice.start, slice.end).map(({ fact, waitingSince }) => {
        const { team } = fact, { needed, accepted, waiting, again, missing, lastUploadAt } = fact.documents[filters.kind], every = fact.documents.all;
        return {
          _id: team._id, name: team.name, code: team.code, trackName: trackName(team.track), members: fact.rows.length,
          documents: { needed, accepted, waiting, again, missing }, waitingSince, lastUploadAt, paid: fact.registration === "paid", registration: fact.registration, requests: fact.requests,
          state: reviewStateIn(fact, filters.kind), accepted: !fact.withdrawn && fact.registration === "paid" && every.needed > 0 && every.accepted === every.needed,
        };
      }),
      counts, all, options, total: sorted.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
    };
  },
});

/**
 * One team's documents for a reviewer, by the team's code: each current member with their three kinds (the file, where
 * it stands, the reason when asked again, and who decided), the team's own papers (its members' and its own withdrawal
 * statements, #589, and the captain's requests to remove a member, #672, with that member as `target`; where they
 * stand; staff decide on those on the Tech League page), its payment, and whether it is
 * "Diterima". `own` says the reviewer is in this team, whose documents another reviewer decides. `next` is the code of
 * the team whose document has waited longest after this one's, for "Tim berikutnya". Null for no such team this season.
 */
export const reviewTeam = query({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const access = await requirePermission(ctx, "league.documents.review");
    const { user } = access;
    const team = await ctx.db.query("leagueTeams").withIndex("by_code", (q) => q.eq("code", code.trim().toUpperCase())).first();
    if (!team || team.season !== leagueSeason) return null;
    const [rows, stored, withdrawals, paid, waiting] = await Promise.all([
      ctx.db.query("leagueTeamMembers").withIndex("by_team", (q) => q.eq("teamId", team._id)).collect(),
      storedDocuments(ctx, team._id),
      ctx.db.query("leagueWithdrawals").withIndex("by_team", (q) => q.eq("teamId", team._id)).collect(),
      isRegistered(ctx, team),
      ctx.db.query("leagueDocuments").withIndex("by_review", (q) => q.eq("season", leagueSeason).eq("review", "waiting")).take(200),
    ]);
    const names = new Map<string, string>();
    const nameOf = async (ownerId: string) => names.get(ownerId) ?? names.set(ownerId, await profileName(ctx, ownerId)).get(ownerId)!;
    const members = await Promise.all(rows.map(async (row) => ({
      _id: row._id, ownerId: row.ownerId, name: await nameOf(row.ownerId), captain: row.ownerId === team.captainId, you: row.ownerId === user._id,
      // Staff open a member's page; a reviewer who is not staff cannot.
      memberPage: can(access, "members.view") && Boolean((await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", row.ownerId)).unique())?.completedAt),
      documents: await Promise.all(leagueDocuments.kinds.map(async (kind) => {
        const document = stored.find((entry) => entry.ownerId === row.ownerId && entry.kind === kind.key);
        return {
          kind: kind.key, label: kind.label,
          file: document ? {
            _id: document._id, name: document.name, size: document.size, format: document.format, review: document.review ?? "waiting", reason: document.reason ?? null,
            uploadedAt: document.checkedAt ?? document.createdAt, reviewedAt: document.reviewedAt ?? null, reviewedBy: document.reviewedBy ? await nameOf(document.reviewedBy) : null,
          } : null,
        };
      })),
    })));
    const progress = documentProgress(members.map((member) => member.documents.map((item) => item.file?.review ?? null)));
    const next = waiting.find((row) => row.status === "stored" && row.teamId !== team._id);
    return {
      _id: team._id, name: team.name, code: team.code, trackName: trackName(team.track), captainless: !team.captainId,
      withdrawnAt: team.withdrawnAt ?? null, paid, accepted: !team.withdrawnAt && paid && progress.complete, progress,
      state: reviewStateOf(progress, Boolean(team.withdrawnAt)), own: rows.some((row) => row.ownerId === user._id), members,
      papers: await Promise.all(withdrawals.filter((row) => row.state === "waiting" || row.state === "confirmed" || row.state === "refused").map(async (row) => ({
        _id: row._id, kind: row.kind, state: row.state, member: await nameOf(row.ownerId), target: row.targetId ? await nameOf(row.targetId) : null,
        askedAt: row.checkedAt ?? row.createdAt, decidedAt: row.decidedAt ?? null, reason: row.reason ?? null,
      }))),
      next: next ? (await ctx.db.get(next.teamId))?.code ?? null : null,
    };
  },
});

/**
 * A reviewer's decision on one stored document: "Terima", or "Minta ulang" with a reason the team reads in Dokumen. An
 * accepted document is locked for the captain; asking again, also of an accepted one, lets them replace it. Deciding
 * the same again changes nothing. A reviewer never decides on their own team's documents. Every decision is logged.
 */
export const decide = mutation({
  args: { documentId: v.id("leagueDocuments"), decision: v.union(v.literal("accepted"), v.literal("again")), reason: v.optional(v.string()) },
  handler: async (ctx, { documentId, decision, reason }) => {
    const { user } = await requirePermission(ctx, "league.documents.review");
    const document = await ctx.db.get(documentId);
    const team = document && await ctx.db.get(document.teamId);
    if (!document || !team || document.status !== "stored") fail("NOT_FOUND", "Dokumen ini sudah diganti atau dihapus. Muat ulang antrean.");
    const own = await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", user._id).eq("season", team.season)).first();
    if (own?.teamId === team._id) fail("FORBIDDEN", "Dokumen timmu sendiri diperiksa pemeriksa lain.");
    const why = decision === "again" ? (reason ?? "").trim().replace(/\s+/g, " ") : undefined;
    if (decision === "again" && !why) fail("VALIDATION", "Tulis alasan supaya tim tahu apa yang perlu diperbaiki.");
    if (why && why.length > maxReasonLength) fail("VALIDATION", `Alasan maksimal ${maxReasonLength} karakter.`);
    if (document.review === decision && document.reason === why) return;
    await ctx.db.patch(documentId, { review: decision, reason: why, reviewedBy: user._id, reviewedAt: Date.now() });
    await logAccess(ctx, { actorId: user._id, targetId: document.ownerId, change: "leagueDocumentReview", from: await documentLabel(ctx, document, team), to: why ? `again: ${why}` : "accepted" });
  },
});

/**
 * "Terima semua": a reviewer accepts every waiting document of one member of a team at once (#681), each logged as
 * `decide` logs it. A document asked again stays as it is, since the captain has not replaced it yet. Returns how many
 * were accepted.
 */
export const acceptMember = mutation({
  args: { teamId: v.id("leagueTeams"), ownerId: v.string() },
  handler: async (ctx, { teamId, ownerId }) => {
    const { user } = await requirePermission(ctx, "league.documents.review");
    const team = await ctx.db.get(teamId);
    const member = team && await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", ownerId).eq("season", team.season)).first();
    if (!team || member?.teamId !== teamId) fail("NOT_FOUND", "Anggota ini sudah tidak ada di tim. Muat ulang halaman.");
    const own = await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", user._id).eq("season", team.season)).first();
    if (own?.teamId === team._id) fail("FORBIDDEN", "Dokumen timmu sendiri diperiksa pemeriksa lain.");
    const waiting = (await storedDocuments(ctx, teamId)).filter((row) => row.ownerId === ownerId && (row.review ?? "waiting") === "waiting");
    const now = Date.now();
    for (const document of waiting) {
      await ctx.db.patch(document._id, { review: "accepted", reason: undefined, reviewedBy: user._id, reviewedAt: now });
      await logAccess(ctx, { actorId: user._id, targetId: ownerId, change: "leagueDocumentReview", from: await documentLabel(ctx, document, team), to: "accepted" });
    }
    return waiting.length;
  },
});
