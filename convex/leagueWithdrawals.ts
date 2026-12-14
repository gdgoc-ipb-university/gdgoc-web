import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { action, fileOpenAction, grantUpload, mutation, pagedQuery, requireUploadsOpen, signUpload } from "./functions";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { dashboardAccess, openedBy, participantAccess, permissionsOf, requirePermission } from "./access";
import { logAccess } from "./accessLog";
import { syncTeamRoles } from "./discordRoles";
import { logPayment } from "./leaguePaymentLog";
import { isLocked, myTeam, profileName, removeByCaptain, removeRow } from "./league";
import { bucket, isRegistered } from "./leagueSubmissions";
import { readBack } from "./leagueUploads";
import { fileProblem, signedUrlSeconds } from "../src/lib/league-submission";
import { leagueSeason, trackName } from "../src/lib/league-team";
import { withdrawalFilters, type WithdrawalFilter } from "../src/lib/league-staff";
import { matchesSearch } from "../src/lib/list-params";
import { pageSlice } from "../src/lib/member-table";
import { leagueWithdrawals, maxRefusalLength, withdrawalFileName, withdrawalLimits, withdrawalStatement, type WithdrawalKind } from "../src/lib/league-withdrawal";
import { attachment, presign } from "../src/lib/s3-sign";
import { leagueWithdrawalKind } from "./schema";

// Withdrawing from a registered Tech League team (#589). A member who is not the captain asks to leave; the captain
// asks to withdraw the whole team, or to remove a member, with a reason (#672, D28). Each uploads a signed statement, a PDF, through the same steps as the works and the
// registration documents (a signed `PUT`, then the server reads it back), into the same private bucket under the
// team's code. The request then waits for staff, and the one who asked may take it back until they decide. Nothing
// here moves money: the fee rules stay as the guidebooks state them.

function fail(code: string, message: string): never { throw new ConvexError({ code, message }); }
const notReady = "Unggahan berkas belum siap. Coba lagi nanti.";
const gone = "Pengajuan ini tidak ditemukan.";

type Ctx = QueryCtx | MutationCtx;
const requestsOf = (ctx: Ctx, teamId: Id<"leagueTeams">) => ctx.db.query("leagueWithdrawals").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect();
/** Whom a request takes out of the team: the member who asks to leave, or the member the captain asks to remove. */
const leaverOf = (row: Doc<"leagueWithdrawals">) => row.kind === "removal" ? row.targetId : row.kind === "member" ? row.ownerId : undefined;
/** The request of this kind that still waits for staff: the team's one, or the one about this member. */
const waitingOf = (rows: Doc<"leagueWithdrawals">[], kind: WithdrawalKind, ownerId: string) => rows.find((row) => row.state === "waiting" && row.kind === kind && (kind === "team" || leaverOf(row) === ownerId)) ?? null;
const membershipOf = (ctx: Ctx, ownerId: string, season: string) => ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", ownerId).eq("season", season)).first();

/**
 * Who may ask: a member of a locked team that has not withdrawn. Leaving is for a member who is not the captain, since
 * a team keeps a captain; withdrawing the team, and removing another member (`targetId`, #672), are the captain's. One
 * waiting request of each at a time, and one about each member: none to remove a member who already asked to leave.
 */
async function asker(ctx: MutationCtx, kind: WithdrawalKind, targetId?: string) {
  const mine = await myTeam(ctx);
  const captain = mine.team.captainId === mine.user._id;
  if (mine.team.withdrawnAt) fail("WITHDRAWN", "Timmu sudah mengundurkan diri.");
  if (!(await isLocked(ctx, mine.team))) fail("NOT_LOCKED", kind === "removal" ? "Timmu belum terdaftar, jadi kapten bisa langsung mengeluarkan anggota di bagian Tim." : "Timmu belum terdaftar, jadi belum perlu surat pernyataan. Pakai Keluar dari tim di bagian Tim.");
  if (kind === "member" && captain) fail("CAPTAIN", "Serahkan peran kapten ke anggota lain dulu, lalu ajukan pengunduran dirimu.");
  if (kind === "team" && !captain) fail("FORBIDDEN", "Kapten timmu yang mengajukan pengunduran diri tim.");
  if (kind === "removal" && !captain) fail("FORBIDDEN", "Hanya kapten tim yang bisa mengajukan pengeluaran anggota.");
  const rows = await requestsOf(ctx, mine.team._id);
  if (kind === "removal") {
    const target = targetId && targetId !== mine.user._id ? await membershipOf(ctx, targetId, mine.team.season) : null;
    if (!target || target.teamId !== mine.team._id) fail("NOT_FOUND", "Anggota ini tidak ada di timmu.");
    if (waitingOf(rows, "removal", target.ownerId)) fail("OPEN", "Pengeluaran anggota ini sudah diajukan dan menunggu konfirmasi panitia.");
    if (waitingOf(rows, "member", target.ownerId)) fail("OPEN", "Anggota ini sudah mengajukan pengunduran dirinya sendiri dan menunggu konfirmasi panitia.");
  } else if (waitingOf(rows, kind, mine.user._id)) fail("OPEN", "Pengunduran diri ini sudah diajukan dan menunggu konfirmasi panitia.");
  return mine;
}

/**
 * The caller's team's withdrawals, for every member: whether the team is locked and whether it has withdrawn, the
 * caller's own request to leave, and the team's request, each as it last stood (waiting, or refused with the reason).
 * `removals` are the captain's requests to remove a member (#672), the latest about each member: all of them, with the
 * captain's reason, for the captain; for anyone else only a waiting one about themselves, without the reason. The
 * statement's file shows only to the one who asked. Null without a participant profile or a team.
 */
export const current = query({
  args: {},
  handler: async (ctx) => {
    const access = await participantAccess(ctx);
    if (!access?.participant || !access.active) return null;
    const member = await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", access.user._id).eq("season", leagueSeason)).first();
    const team = member && await ctx.db.get(member.teamId);
    if (!team) return null;
    const rows = (await requestsOf(ctx, team._id)).filter((row) => row.state === "waiting" || row.state === "refused").sort((a, b) => b.createdAt - a.createdAt || b._creationTime - a._creationTime);
    const view = async (row: Doc<"leagueWithdrawals"> | undefined) => row ? {
      _id: row._id, state: row.state as "waiting" | "refused", reason: row.reason ?? null, askedAt: row.checkedAt ?? row.createdAt, decidedAt: row.decidedAt ?? null,
      by: await profileName(ctx, row.ownerId), own: row.ownerId === access.user._id, file: row.ownerId === access.user._id ? { name: row.name, size: row.size } : null,
    } : null;
    const captain = team.captainId === access.user._id;
    const removals = rows.filter((row) => row.kind === "removal" && row.targetId && (captain || (row.targetId === access.user._id && row.state === "waiting")))
      .filter((row, index, all) => all.findIndex((other) => other.targetId === row.targetId) === index);
    return {
      locked: await isLocked(ctx, team), uploadsReady: bucket() !== null, captain, withdrawnAt: team.withdrawnAt ?? null,
      member: await view(rows.find((row) => row.kind === "member" && row.ownerId === access.user._id)),
      team: await view(rows.find((row) => row.kind === "team")),
      removals: await Promise.all(removals.map(async (row) => {
        const still = await membershipOf(ctx, row.targetId!, team.season);
        return { ...(await view(row))!, member: await profileName(ctx, row.targetId!), memberId: still?.teamId === team._id ? still._id : null, captainReason: captain ? row.captainReason ?? null : null };
      })),
    };
  },
});

/** What a removal asks with (#672): the member's row and the captain's reason. */
const removalArgs = { memberId: v.optional(v.id("leagueTeamMembers")), reason: v.optional(v.string()) };

/**
 * Checks who asks, the team and the statement's declared type and size, and for a removal the member and the reason,
 * then records a pending upload.
 */
export const claim = internalMutation({
  args: { kind: leagueWithdrawalKind, name: v.string(), type: v.string(), size: v.number(), ...removalArgs },
  handler: async (ctx, args) => {
    const target = args.kind === "removal" && args.memberId ? await ctx.db.get(args.memberId) : null;
    const { user, team } = await asker(ctx, args.kind, target?.ownerId);
    const captainReason = args.kind === "removal" ? (args.reason ?? "").trim().replace(/\s+/g, " ") : undefined;
    if (args.kind === "removal" && !captainReason) fail("VALIDATION", "Tulis alasan mengeluarkan anggota ini.");
    if (captainReason && captainReason.length > maxRefusalLength) fail("VALIDATION", `Alasan maksimal ${maxRefusalLength} karakter.`);
    if (!bucket()) fail("UPLOADS_OFF", notReady);
    const problem = fileProblem(withdrawalStatement, args.type, args.size);
    if (problem) fail("VALIDATION", problem);
    const now = Date.now();
    const recent = await ctx.db.query("leagueWithdrawals").withIndex("by_team", (q) => q.eq("teamId", team._id).gt("createdAt", now - withdrawalLimits.windowMs)).collect();
    if (recent.length >= withdrawalLimits.uploadsPerHour) fail("RATE_LIMITED", "Timmu terlalu sering mengunggah. Coba lagi sebentar lagi.");
    const key = `${leagueSeason.replace(/\W+/g, "-")}/${team.code}/pengunduran/${{ team: "tim", member: "anggota", removal: "pengeluaran" }[args.kind]}/${crypto.randomUUID()}.pdf`;
    const name = args.name.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 200) || "pernyataan.pdf";
    const withdrawalId = await ctx.db.insert("leagueWithdrawals", {
      teamId: team._id, season: leagueSeason, ownerId: user._id, kind: args.kind, key, name, size: args.size, state: "pending", createdAt: now, ...(target && { targetId: target.ownerId, captainReason }),
    });
    return grantUpload(ctx, { withdrawalId, key });
  },
});

/**
 * Gives the one who asks an address to upload the signed statement to, for five minutes. The signature covers the
 * content type and the exact size the server accepted. `confirm` must follow the upload; the request exists only then.
 */
export const request = action({
  args: { kind: leagueWithdrawalKind, name: v.string(), type: v.string(), size: v.number(), ...removalArgs },
  handler: async (ctx, args): Promise<{ withdrawalId: Id<"leagueWithdrawals">; url: string }> => {
    requireUploadsOpen();
    const { withdrawalId, key, grantedAt } = await ctx.runMutation(internal.leagueWithdrawals.claim, args);
    const config = bucket();
    if (!config) fail("UPLOADS_OFF", notReady);
    const url = await signUpload(config, key, args, grantedAt);
    return { withdrawalId, url };
  },
});

/** A pending statement, for the one who is uploading it. */
export const pending = internalQuery({
  args: { withdrawalId: v.id("leagueWithdrawals") },
  handler: async (ctx, { withdrawalId }) => {
    const { user } = await myTeam(ctx);
    const row = await ctx.db.get(withdrawalId);
    if (!row || row.ownerId !== user._id) fail("NOT_FOUND", gone);
    return { key: row.key, size: row.size, state: row.state, format: "pdf" as const };
  },
});

/**
 * After the browser has uploaded: reads the statement back and accepts it only if its size is the one declared and its
 * first bytes are a PDF's. An accepted statement makes the request, which then waits for staff.
 */
export const confirm = action({
  args: { withdrawalId: v.id("leagueWithdrawals") },
  handler: async (ctx, { withdrawalId }): Promise<{ error?: string }> => {
    const upload = await ctx.runQuery(internal.leagueWithdrawals.pending, { withdrawalId });
    if (upload.state !== "pending") return upload.state === "rejected" ? { error: "Berkas ini ditolak. Unggah ulang." } : {};
    const config = bucket();
    if (!config) fail("UPLOADS_OFF", notReady);
    return ctx.runMutation(internal.leagueWithdrawals.settle, { withdrawalId, ...(await readBack(config, withdrawalStatement, upload)) });
  },
});

/** Records what `confirm` found. A stored statement becomes a waiting request, if the one who asked still may. */
export const settle = internalMutation({
  args: { withdrawalId: v.id("leagueWithdrawals"), size: v.optional(v.number()), sha256: v.optional(v.string()), error: v.optional(v.string()) },
  handler: async (ctx, { withdrawalId, size, sha256, error }): Promise<{ error?: string }> => {
    const row = await ctx.db.get(withdrawalId);
    if (!row || row.state !== "pending") return row?.state === "rejected" || !row ? { error: error ?? "Berkas ini ditolak. Unggah ulang." } : {};
    const now = Date.now();
    if (error || size === undefined || !sha256) {
      await ctx.db.patch(withdrawalId, { state: "rejected", error: error ?? "Tidak terbaca.", checkedAt: now });
      return { error: error ?? "Berkas ini tidak terbaca. Unggah ulang." };
    }
    const { user, team } = await asker(ctx, row.kind, row.targetId);
    if (row.ownerId !== user._id || row.teamId !== team._id) fail("NOT_FOUND", gone);
    await ctx.db.patch(withdrawalId, { state: "waiting", size, sha256, checkedAt: now });
    return {};
  },
});

/** Takes a waiting request back, by the one who asked. The statement is deleted from the bucket. */
export const cancel = mutation({
  args: { withdrawalId: v.id("leagueWithdrawals") },
  handler: async (ctx, { withdrawalId }) => {
    const access = await participantAccess(ctx);
    const row = await ctx.db.get(withdrawalId);
    if (!access?.active || !row || row.ownerId !== access.user._id) fail("NOT_FOUND", gone);
    if (row.state === "cancelled") return;
    if (row.state !== "waiting") fail("DECIDED", "Panitia sudah memutuskan pengajuan ini.");
    await ctx.db.patch(withdrawalId, { state: "cancelled", decidedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.leagueDocuments.purge, { keys: [row.key] });
  },
});

/** What a request is called, for staff and the log: "Pengunduran diri anggota · Nama, tim “…”", or "Pengeluaran anggota · Nama oleh kapten Nama, tim “…”". */
export async function withdrawalLabel(ctx: Ctx, row: Doc<"leagueWithdrawals">, team: Doc<"leagueTeams">) {
  if (row.kind === "removal") return `Pengeluaran anggota · ${await profileName(ctx, row.targetId ?? "")} oleh kapten ${await profileName(ctx, row.ownerId)}, tim “${team.name}”`;
  return `Pengunduran diri ${leagueWithdrawals[row.kind].who} · ${await profileName(ctx, row.ownerId)}, tim “${team.name}”`;
}

/**
 * Who may open a statement, and under which name: the one who asked, under the name it was uploaded with; or staff,
 * under the team's code and who asked, with a line in the owners' log. During a view (#810), as the account the view
 * shows, and every open is logged under the staff account.
 */
export const access = internalMutation({
  args: { withdrawalId: v.id("leagueWithdrawals") },
  handler: async (ctx, { withdrawalId }) => {
    const caller = await dashboardAccess(ctx, { opening: true });
    const row = await ctx.db.get(withdrawalId);
    const team = row && await ctx.db.get(row.teamId);
    if (!caller?.active || !row || !team || (row.state !== "waiting" && row.state !== "refused" && row.state !== "confirmed")) fail("NOT_FOUND", gone);
    const own = row.ownerId === caller.user._id;
    if (!own && !(await permissionsOf(ctx, caller)).has("league.withdrawals.review")) fail("NOT_FOUND", gone);
    const name = own ? row.name : withdrawalFileName(team.code, row.kind, await profileName(ctx, leaverOf(row) ?? row.ownerId));
    if (!own || caller.viewAs) await logAccess(ctx, { ...openedBy(caller), targetId: leaverOf(row) ?? row.ownerId, change: "leagueWithdrawalDownload", from: await withdrawalLabel(ctx, row, team), to: name });
    return { key: row.key, name };
  },
});

/** A download address for one statement, for five minutes. */
export const download = fileOpenAction({
  args: { withdrawalId: v.id("leagueWithdrawals") },
  handler: async (ctx, { withdrawalId }): Promise<string> => {
    const { key, name } = await ctx.runMutation(internal.leagueWithdrawals.access, { withdrawalId });
    const config = bucket();
    if (!config) fail("UPLOADS_OFF", "Penyimpanan berkas belum siap.");
    return presign(config, { method: "GET", key, expiresIn: signedUrlSeconds, now: Date.now(), query: { "response-content-disposition": attachment(name) } });
  },
});

// ——— Staff (#589) ———

/** The season's participants' names, as `profileName` reads one at a time, for a search over every request. */
async function participantNames(ctx: QueryCtx) {
  const names = new Map<string, string>();
  for (const row of await ctx.db.query("leagueParticipants").collect()) if (row.season === leagueSeason) names.set(row.ownerId, row.fullName);
  return names;
}

/**
 * One page of the season's withdrawal requests for staff, on the Tech League staff page (#787): in `state` ("all" for
 * every state), whose team name or code, or the name of who asked or whom a captain asks to remove, holds `search`. The
 * waiting ones first, the oldest at the top, then the decided ones, the latest first. Each says what it is, who asked,
 * their team and whether it has paid, and who decided. Requests still uploading or taken back are left out. `counts`
 * gives each state's number after the search; `requests` and `waiting` count the season's requests without it.
 *
 * The three states and the season's teams are four index ranges, plus the participants' names while searching; who
 * asked, who decided and each team's size and payment are read only for the page's rows.
 */
export const staffList = pagedQuery({
  args: { search: v.string(), state: v.union(...withdrawalFilters.map((value) => v.literal(value))), page: v.number(), pageSize: v.number() },
  load: async (ctx) => {
    await requirePermission(ctx, "league.withdrawals.review");
    const [teams, ...byState] = await Promise.all([
      ctx.db.query("leagueTeams").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect(),
      ...(["waiting", "confirmed", "refused"] as const).map((key) => ctx.db.query("leagueWithdrawals").withIndex("by_state", (q) => q.eq("season", leagueSeason).eq("state", key)).collect()),
    ]);
    const teamOf = new Map(teams.map((team) => [team._id, team]));
    const requests = byState.flat().filter((row) => teamOf.has(row.teamId));
    return { teamOf, requests, waiting: byState[0] };
  },
  legacy: async (ctx, { teamOf, requests }) => withdrawalRows(ctx, teamOf, requests.sort(requestOrder)),
  page: async (ctx, { teamOf, requests, waiting }, { search, state, page, pageSize }) => {
    const term = search.slice(0, 80);
    const names = term ? await participantNames(ctx) : new Map<string, string>();
    const found = requests.filter((row) => {
      const team = teamOf.get(row.teamId)!;
      return matchesSearch(term, team.name, team.code, names.get(row.ownerId), row.targetId && names.get(row.targetId));
    });
    const matching = found.filter((row) => state === "all" || row.state === state).sort(requestOrder);
    const slice = pageSlice(matching.length, page, pageSize);
    const rows = await withdrawalRows(ctx, teamOf, matching.slice(slice.start, slice.end));
    const count = (key: WithdrawalFilter) => key === "all" ? found.length : found.filter((row) => row.state === key).length;
    return {
      rows, counts: Object.fromEntries(withdrawalFilters.map((key) => [key, count(key)])) as Record<WithdrawalFilter, number>,
      requests: requests.length, waiting: waiting.filter((row) => teamOf.has(row.teamId)).length,
      total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
    };
  },
});

const askedAt = (row: Doc<"leagueWithdrawals">) => row.checkedAt ?? row.createdAt;

function requestOrder(a: Doc<"leagueWithdrawals">, b: Doc<"leagueWithdrawals">) {
  return Number(b.state === "waiting") - Number(a.state === "waiting") || (a.state === "waiting" ? askedAt(a) - askedAt(b) : (b.decidedAt ?? 0) - (a.decidedAt ?? 0));
}

function withdrawalRows(ctx: QueryCtx, teamOf: Map<Id<"leagueTeams">, Doc<"leagueTeams">>, rows: Doc<"leagueWithdrawals">[]) {
  return Promise.all(rows.map(async (row) => {
    const team = teamOf.get(row.teamId)!;
    return {
      _id: row._id, kind: row.kind, state: row.state as Exclude<WithdrawalFilter, "all">, reason: row.reason ?? null, askedAt: askedAt(row), name: row.name, size: row.size, member: await profileName(ctx, row.ownerId),
      // A captain's request to remove a member (#672): that member, and the captain's reason.
      target: row.targetId ? await profileName(ctx, row.targetId) : null, captainReason: row.captainReason ?? null,
      team: { name: team.name, code: team.code, trackName: trackName(team.track), paid: await isRegistered(ctx, team), members: (await ctx.db.query("leagueTeamMembers").withIndex("by_team", (q) => q.eq("teamId", team._id)).collect()).length },
      decidedAt: row.decidedAt ?? null, decidedBy: row.decidedBy ? await profileName(ctx, row.decidedBy) : null,
    };
  }));
}

/**
 * Staff's decision on a waiting request: "Konfirmasi", or "Tolak" with a reason the one who asked reads. Confirming a
 * member's request takes them out of the team as leaving does, so their registration documents are deleted and leave
 * the count (league.removeRow). Confirming a captain's request to remove a member takes that member out as the
 * captain's own "Keluarkan" does (league.removeByCaptain, #672), if they are still in the team and the one who asked is
 * still its captain. Either closes any other waiting request about the same member. Confirming a team's marks it withdrawn: it keeps its record and payment, can no longer
 * hand in works, its members' own waiting requests are closed, and they lose the league roles in Discord (#630). Staff never decide on their own team's request.
 * Every decision is logged. No money moves here.
 */
export const decide = mutation({
  args: { withdrawalId: v.id("leagueWithdrawals"), decision: v.union(v.literal("confirmed"), v.literal("refused")), reason: v.optional(v.string()) },
  handler: async (ctx, { withdrawalId, decision, reason }) => {
    const { user } = await requirePermission(ctx, "league.withdrawals.review");
    const row = await ctx.db.get(withdrawalId);
    const team = row && await ctx.db.get(row.teamId);
    if (!row || !team) fail("NOT_FOUND", gone);
    if (row.state !== "waiting") fail("DECIDED", "Pengajuan ini sudah diputuskan atau dibatalkan. Muat ulang daftarnya.");
    const own = await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", user._id).eq("season", team.season)).first();
    if (own?.teamId === team._id) fail("FORBIDDEN", "Pengajuan timmu sendiri diputuskan panitia lain.");
    const why = decision === "refused" ? (reason ?? "").trim().replace(/\s+/g, " ") : undefined;
    if (decision === "refused" && !why) fail("VALIDATION", "Tulis alasan supaya pengaju tahu kenapa ditolak.");
    if (why && why.length > maxRefusalLength) fail("VALIDATION", `Alasan maksimal ${maxRefusalLength} karakter.`);
    const now = Date.now();
    const label = await withdrawalLabel(ctx, row, team);
    if (decision === "confirmed" && row.kind === "member") {
      const member = await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", row.ownerId).eq("season", team.season)).first();
      if (!member || member.teamId !== team._id) fail("STALE", "Anggota ini sudah tidak ada di tim itu. Tolak pengajuannya dengan alasan itu.");
      if (team.captainId === row.ownerId) fail("CAPTAIN", "Anggota ini sekarang kapten timnya. Ia perlu menyerahkan peran kapten dulu.");
      await removeRow(ctx, team, member);
    }
    if (decision === "confirmed" && row.kind === "removal") {
      const member = row.targetId ? await membershipOf(ctx, row.targetId, team.season) : null;
      if (!member || member.teamId !== team._id) fail("STALE", "Anggota ini sudah tidak ada di tim itu. Tolak pengajuannya dengan alasan itu.");
      if (team.captainId !== row.ownerId) fail("STALE", "Yang mengajukan sudah bukan kapten tim ini. Tolak pengajuannya dengan alasan itu.");
      await removeByCaptain(ctx, team, member, row.ownerId);
    }
    const leaver = decision === "confirmed" ? leaverOf(row) : undefined;
    if (leaver) for (const other of await requestsOf(ctx, team._id)) if (other._id !== row._id && other.state === "waiting" && leaverOf(other) === leaver) await ctx.db.patch(other._id, { state: "cancelled", decidedAt: now });
    if (decision === "confirmed" && row.kind === "team") {
      await ctx.db.patch(team._id, { withdrawnAt: now, updatedAt: now });
      for (const other of await requestsOf(ctx, team._id)) if (other._id !== row._id && other.state === "waiting") await ctx.db.patch(other._id, { state: "cancelled", decidedAt: now });
      // A withdrawn team's members lose the league roles in Discord (#630).
      await syncTeamRoles(ctx, team._id);
      // It can no longer have its deadline extended, and nothing it paid is returned here: the payment log says so (#838).
      await logPayment(ctx, { teamId: team._id, season: team.season, kind: "withdrawn", actor: "staff", actorId: user._id, source: "staff", key: `withdrawal:${withdrawalId}` });
    }
    await ctx.db.patch(withdrawalId, { state: decision, reason: why, decidedBy: user._id, decidedAt: now });
    await logAccess(ctx, { actorId: user._id, targetId: leaverOf(row) ?? row.ownerId, change: "leagueWithdrawalDecision", from: label, to: why ? `refused: ${why}` : "confirmed" });
  },
});
