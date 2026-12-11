import { ConvexError, v } from "convex/values";
import { internalMutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { mutation } from "./functions";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { participantAccess, requireLeagueAccount, requireParticipant, requirePermission } from "./access";
import { emailsOf } from "./auth";
import { syncRolesOf, syncTeamRoles } from "./discordRoles";
import { institutionKind, leagueTrack } from "./schema";
import {
  inviteCodeFrom, inviteCodePattern, leagueSeason, leagueTeamSize, newInviteCode, newTeamCode, normalizeTeamName, teamNameProblem, teamStanding, trackName,
} from "../src/lib/league-team";
import { normalizeEmail } from "../src/lib/cohort";
import { normalizeParticipant, participantPrefill, validateParticipant } from "../src/lib/league-participant";
import { documentProgress, documentsClosesAt, leagueDocuments } from "../src/lib/league-document";
import { guidebookFor } from "../src/lib/league-guidebook";
import { registrationBatch } from "../src/lib/league-import";
import { submissionClosesAt } from "../src/lib/league-submission";
import { closeOverride, wibLabel } from "../src/lib/league-time";
import { opensAtTime } from "../src/lib/schedule";
import { payByFor, payByOf, paymentOpen, teamRegistrationClosed, teamRegistrationState, techLeague, waveAt, waveBreakAt, waveBreakMessage } from "../src/lib/tech-league";
import { amountDue, chargeOf } from "../src/lib/league-payment";
import { logPayment } from "./leaguePaymentLog";
import { ngonleninConfig } from "../src/lib/ngonlenin";
import { teamLocked } from "../src/lib/league-withdrawal";
import { maintenanceFrom, maintenanceMessage, pausedAt, type MaintenancePart } from "../src/lib/league-maintenance";

// Tech League teams (#183). Every function checks that the caller has a participant profile this season
// (requireParticipant, #458), so every teammate has one, not only the captain; members and non-members alike, and none
// of it makes anyone a member. Each mutation is one Convex transaction: a join reads the team's member rows and writes
// the team, so two joins racing for the last place conflict and the retry sees it full.

function fail(code: string, message: string): never { throw new ConvexError({ code, message }); }

/**
 * `LEAGUE_TEAMS_OPEN=true` lets members form and join teams outside the registration window (#455). It is for the
 * development deployment behind staging only, to test team forming before registration opens; production never sets it.
 * The member oprec's league path (memberOprec.ts) follows the same window, so it opens early there too.
 */
export const leagueTeamsOpenEarly = () => process.env.LEAGUE_TEAMS_OPEN === "true";
const openEarly = leagueTeamsOpenEarly;

/**
 * `LEAGUE_PAYMENT_TEST=true` opens payment before `techLeagueFees.payment.opensAt` and makes every team's registration
 * fee `testAmount`, whatever its wave's price (#461), with the payment service fee on top as in production (#611), so
 * payment can be tried on staging, for real, through its own Ngonlenin merchant.
 * Like `LEAGUE_TEAMS_OPEN`, it is for the development deployment behind staging only; production never sets it.
 */
export const leaguePaymentTest = () => process.env.LEAGUE_PAYMENT_TEST === "true";

/**
 * `LEAGUE_SUBMISSIONS_OPEN=true` counts the days before `techLeague.submission.opensAt` as open (#180), so handing in
 * work can be tried on staging before 21 December. The works deadline still closes it. Like the two switches above, it
 * is for the development deployment behind staging only; production never sets it.
 */
export const leagueSubmissionsOpenEarly = () => process.env.LEAGUE_SUBMISSIONS_OPEN === "true";

/**
 * When handing in closes: `LEAGUE_SUBMISSIONS_CLOSES_AT`, an ISO date-time with its offset
 * ("2026-12-08T15:00:00+07:00"), when it is set and valid, else the works deadline. It lets staging pull the deadline
 * forward to check that nothing gets in after it. For the development deployment behind staging only; production
 * never sets it, and a value that is not a date-time is ignored.
 */
export const leagueSubmissionsClosesAt = () => closeOverride(process.env.LEAGUE_SUBMISSIONS_CLOSES_AT) ?? submissionClosesAt;

/**
 * When uploading registration documents closes (#520): `LEAGUE_DOCUMENTS_CLOSES_AT`, read like
 * `LEAGUE_SUBMISSIONS_CLOSES_AT`, else the last day of registration. Dokumen opens with registration, so staging's
 * `LEAGUE_TEAMS_OPEN` opens it early too. For the development deployment behind staging only.
 */
export const leagueDocumentsClosesAt = () => closeOverride(process.env.LEAGUE_DOCUMENTS_CLOSES_AT) ?? documentsClosesAt;

/** A team's stored registration documents: at most one per member and kind, since a newer file replaces the older row. */
export async function storedDocuments(ctx: QueryCtx | MutationCtx, teamId: Id<"leagueTeams">) {
  const rows = await ctx.db.query("leagueDocuments").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect();
  return rows.filter((row) => row.status === "stored");
}

/** Where a team's documents stand, counted over its current members only (`documentProgress`). */
export async function documentsOf(ctx: QueryCtx | MutationCtx, teamId: Id<"leagueTeams">, members: Doc<"leagueTeamMembers">[]) {
  const stored = await storedDocuments(ctx, teamId);
  return documentProgress(members.map((member) => leagueDocuments.kinds.map((kind) => stored.find((row) => row.ownerId === member.ownerId && row.kind === kind.key)?.review ?? null)));
}

/** Forming and joining a team follow `techLeague.registration`; managing a team that exists does not. */
/**
 * The maintenance switch (`LEAGUE_MAINTENANCE`, `LEAGUE_MAINTENANCE_FROM`, `LEAGUE_MAINTENANCE_UNTIL`,
 * `LEAGUE_MAINTENANCE_KIND`; see `src/lib/league-maintenance.ts`): what is paused, from and until when, and its wording,
 * or null. Set on the deployment, so pausing and resuming needs no release.
 */
export const leagueMaintenance = () => maintenanceFrom({
  LEAGUE_MAINTENANCE: process.env.LEAGUE_MAINTENANCE, LEAGUE_MAINTENANCE_FROM: process.env.LEAGUE_MAINTENANCE_FROM,
  LEAGUE_MAINTENANCE_UNTIL: process.env.LEAGUE_MAINTENANCE_UNTIL, LEAGUE_MAINTENANCE_KIND: process.env.LEAGUE_MAINTENANCE_KIND,
});

/** Refuses with `MAINTENANCE` while `part` is paused, from its start to its end on the server's clock. */
export function requireNoMaintenance(part: MaintenancePart) {
  const maintenance = leagueMaintenance();
  if (pausedAt(maintenance, Date.now()).includes(part)) fail("MAINTENANCE", maintenanceMessage([part], maintenance!.until, maintenance!.kind));
}

/**
 * The maintenance switch for the league pages' popup and the notice before it. It gives the setting, not whether it has
 * started or is over: a query that read the clock would keep its answer until something else changed, so pages compare
 * `from` and `until` on their clock.
 */
export const maintenance = query({ args: {}, handler: async () => leagueMaintenance() });

function requireTeamRegistration() {
  requireNoMaintenance("registration");
  const state = teamRegistrationState(Date.now(), openEarly());
  if (state !== "open") fail("CLOSED", teamRegistrationClosed[state]);
}

/** Where an account sits in this season's Tech League: its `leagueTeamMembers` row, or null when it is on no team. */
export async function membershipOf(ctx: QueryCtx | MutationCtx, ownerId: string) {
  return ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", ownerId).eq("season", leagueSeason)).first();
}

async function membersOf(ctx: QueryCtx | MutationCtx, teamId: Id<"leagueTeams">) {
  return ctx.db.query("leagueTeamMembers").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect();
}

/** A clean team name that no other team of the season uses, ignoring case. */
async function teamName(ctx: MutationCtx, raw: string, id?: Id<"leagueTeams">) {
  const name = normalizeTeamName(raw);
  const problem = teamNameProblem(name);
  if (problem) fail("VALIDATION", problem);
  const teams = await ctx.db.query("leagueTeams").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect();
  if (teams.some((team) => team._id !== id && team.name.toLowerCase() === name.toLowerCase())) fail("VALIDATION", `Nama tim “${name}” sudah dipakai tim lain.`);
  return name;
}

async function uniqueCode(ctx: MutationCtx) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = newTeamCode();
    if (!(await ctx.db.query("leagueTeams").withIndex("by_code", (q) => q.eq("code", code)).first())) return code;
  }
  fail("RETRY", "Belum bisa membuat kode tim. Coba lagi.");
}

/** A new invite code that no team holds (#192). It lives in `inviteToken`, which once held a 22-character token. */
async function uniqueInviteCode(ctx: MutationCtx) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = newInviteCode();
    if (!(await ctx.db.query("leagueTeams").withIndex("by_invite", (q) => q.eq("inviteToken", code)).first())) return code;
  }
  fail("RETRY", "Belum bisa membuat kode undangan. Coba lagi.");
}

/** This season's team that an invite code opens, read from whatever the member typed or pasted, or null. */
async function invitedTeam(ctx: QueryCtx | MutationCtx, input: string) {
  const code = inviteCodeFrom(input);
  const team = code ? await ctx.db.query("leagueTeams").withIndex("by_invite", (q) => q.eq("inviteToken", code)).first() : null;
  return team?.season === leagueSeason ? team : null;
}

/** The caller's team this season and their row in it. */
export async function myTeam(ctx: QueryCtx | MutationCtx) {
  const access = await requireParticipant(ctx);
  const row = await membershipOf(ctx, access.user._id);
  const team = row && await ctx.db.get(row.teamId);
  if (!row || !team) fail("NOT_IN_TEAM", "Kamu belum punya tim Tech League.");
  return { ...access, row, team };
}

async function captainTeam(ctx: MutationCtx) {
  const mine = await myTeam(ctx);
  if (mine.team.captainId !== mine.user._id) fail("FORBIDDEN", "Hanya kapten tim yang bisa melakukan ini.");
  return mine;
}

/** Another member of the caller's team, by their row. */
async function teammate(ctx: MutationCtx, team: Doc<"leagueTeams">, self: Doc<"leagueTeamMembers">, id: Id<"leagueTeamMembers">) {
  const row = await ctx.db.get(id);
  if (!row || row.teamId !== team._id) fail("NOT_FOUND", "Anggota ini tidak ada di timmu.");
  if (row._id === self._id) fail("VALIDATION", "Pilih anggota lain.");
  return row;
}

const participantOf = (ctx: QueryCtx, ownerId: string) =>
  ctx.db.query("leagueParticipants").withIndex("by_owner", (q) => q.eq("ownerId", ownerId).eq("season", leagueSeason)).unique();
const memberProfileOf = (ctx: QueryCtx, ownerId: string) => ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique();

/** A team member's name: their participant profile's, else their member profile's, for a member in a team who has not confirmed theirs yet. */
export async function profileName(ctx: QueryCtx, ownerId: string) {
  const participant = await participantOf(ctx, ownerId);
  if (participant) return participant.fullName;
  return (await memberProfileOf(ctx, ownerId))?.fullName || "Peserta";
}

/** A team's paid payment attempt (#461), the earliest should it ever pay twice, or null: the team's paid state. */
export async function paidAttempt(ctx: QueryCtx | MutationCtx, teamId: Id<"leagueTeams">) {
  const rows = await ctx.db.query("leaguePayments").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect();
  return rows.filter((row) => row.status === "paid").sort((a, b) => (a.paidAt ?? a.updatedAt) - (b.paidAt ?? b.updatedAt))[0] ?? null;
}

/**
 * The paid attempt as every member and staff see it: the total paid (`amount`), the registration fee and the service
 * fee in it, when it was paid, and our reference.
 */
function paidOf(row: Doc<"leaguePayments"> | null) {
  return row ? { amount: row.amount, price: chargeOf(row).price, fee: chargeOf(row).fee, paidAt: row.paidAt ?? row.updatedAt, reference: row.reference, method: row.method } : null;
}

/** "Daftar"'s lock as pages read it (#459), with its deadline to pay, without who pressed it or when the terms were accepted. */
function lockOf(team: Doc<"leagueTeams">) {
  const lock = team.registrationLock;
  return lock ? { wave: lock.wave, price: lock.price, payBy: payByOf(lock), lockedAt: lock.lockedAt } : null;
}

/**
 * Whether the team is locked (#589): "Daftar" pressed and its deadline to pay not passed, or paid. A locked team's
 * members leave only through a withdrawal the committee confirms (leagueWithdrawals.ts).
 */
export async function isLocked(ctx: QueryCtx | MutationCtx, team: Doc<"leagueTeams">, now = Date.now()) {
  return teamLocked({ registration: team.registration ? { paid: team.registration.paid } : null, lock: lockOf(team), paid: await paidAttempt(ctx, team._id) }, now);
}
const lockedLeave = "Timmu sudah terdaftar, jadi anggota keluar lewat pengunduran diri yang dikonfirmasi panitia. Buka Status Tim, bagian Tim.";
const lockedRemove = "Timmu sudah terdaftar, jadi pengeluaran anggota perlu surat pernyataan yang dikonfirmasi panitia. Ajukan lewat Keluarkan di bagian Tim.";

/** The lock for staff, with whether the guidebook was part of what the captain accepted: null on locks from before it was kept. */
export function staffLockOf(team: Doc<"leagueTeams">) {
  const lock = lockOf(team);
  return lock && { ...lock, guidebookAccepted: team.registrationLock?.guidebookAccepted ?? null };
}

/**
 * The caller's place in Tech League: whether they can take part (signed in, not deactivated, a participant profile this
 * season) and their team this season with its members by name. Without a profile it gives the form's prefill, from a
 * member's member profile (#458), and the name of the team a member is already in. `member` says whether the account is
 * a member, for the link to the dashboard. Only the captain gets the invite code, and none while the team still holds
 * an old 22-character token (until `assignInviteCodes` runs or the captain makes one). No emails, campuses or team code (#192).
 * `paymentConfigured` says whether the deployment has Ngonlenin's API key (#461), so pages show "Bayar pendaftaran" only
 * once payment really works (`paymentReady`), and `paid` is the team's paid payment, for every member. `paymentTest`
 * is staging's `LEAGUE_PAYMENT_TEST`: payment opens early, at the test amount while the wave has no price.
 * `submissionsOpenEarly` is staging's `LEAGUE_SUBMISSIONS_OPEN` (#180) and `submissionsClosesAt` when handing in closes
 * on this deployment, the works deadline unless staging moved it, with `documentsClosesAt` the same for Dokumen (#520).
 * The team's `documents` counts its members' registration documents and `accepted` is "Diterima"; the team's `trackLocked` says it has handed in
 * its work, and `works` when it last handed in and whether it has changed its work since the first time. `removal` is
 * the team a captain removed the caller from, by whom and when (#672), while the caller has no team.
 */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const access = await participantAccess(ctx);
    if (!access) return { eligible: false as const, reason: "signedOut" as const, openEarly: openEarly() };
    if (!access.active) return { eligible: false as const, reason: "deactivated" as const };
    const row = await membershipOf(ctx, access.user._id);
    const team = row && await ctx.db.get(row.teamId);
    if (!access.participant) {
      return { eligible: false as const, reason: "profile" as const, openEarly: openEarly(), prefill: participantPrefill(access.profile, access.user.name), teamName: team?.name ?? null };
    }
    const { fullName, institutionKind, campus, studyProgram } = access.participant;
    const profile = { fullName, institutionKind, campus, studyProgram };
    const member = Boolean(access.profile?.completedAt);
    // Daftar reads the window on the browser's clock; the deployment only says whether it opens early.
    const early = openEarly();
    const paymentConfigured = ngonleninConfig({ NGONLENIN_API_KEY: process.env.NGONLENIN_API_KEY }) !== null;
    const paymentTest = leaguePaymentTest();
    const [submissionsOpenEarly, submissionsClosesAt, documentsClosesAt] = [leagueSubmissionsOpenEarly(), leagueSubmissionsClosesAt(), leagueDocumentsClosesAt()];
    const removal = !row || !team ? access.participant.removal ?? null : null;
    if (!row || !team) return { eligible: true as const, openEarly: early, paymentConfigured, paymentTest, submissionsOpenEarly, submissionsClosesAt, documentsClosesAt, member, profile, removal, team: null };
    const rows = await membersOf(ctx, team._id);
    const captain = team.captainId === access.user._id;
    const [documents, paid] = [await documentsOf(ctx, team._id, rows), await paidAttempt(ctx, team._id)];
    // Where the team's works stand, for Status Tim's Karya step (#180): when it last handed in, and whether that was a change.
    const version = await ctx.db.query("leagueSubmissionVersions").withIndex("by_team", (q) => q.eq("teamId", team._id)).order("desc").first();
    return {
      eligible: true as const,
      openEarly: early,
      paymentConfigured,
      paymentTest,
      submissionsOpenEarly,
      submissionsClosesAt,
      documentsClosesAt,
      member,
      profile,
      removal,
      team: {
        _id: team._id, name: team.name, track: team.track, trackName: trackName(team.track),
        captain, inviteCode: captain && inviteCodePattern.test(team.inviteToken) ? team.inviteToken : null, trackLocked: Boolean(team.submittedAt),
        standing: teamStanding(team, rows.length), size: leagueTeamSize,
        // Registration (#459): the lock from "Daftar" and the import's record; pages read the state on their own clock.
        lock: lockOf(team), registration: team.registration ? { paid: team.registration.paid } : null, paid: paidOf(paid),
        // Registration documents (#520): the counts over current members, and "Diterima": paid and every document accepted.
        documents, accepted: !team.withdrawnAt && documents.complete && Boolean(team.registration?.paid || paid),
        // The committee confirmed the team's withdrawal (#589).
        withdrawnAt: team.withdrawnAt ?? null,
        works: { submittedAt: version?.submittedAt ?? null, changed: (version?.version ?? 0) > 1 },
        members: await Promise.all(rows.map(async (item) => ({
          _id: item._id, name: await profileName(ctx, item.ownerId), captain: item.ownerId === team.captainId, you: item._id === row._id, joinedAt: item.joinedAt,
          profile: Boolean(await participantOf(ctx, item.ownerId)),
        }))),
      },
    };
  },
});

/**
 * What an invite code or link opens, for a member deciding to join: the team's name, track, captain and room, and the
 * name of the member's own team when it is another. Null when the code is wrong or replaced. Never the team code.
 */
export const invite = query({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const { user } = await requireParticipant(ctx);
    const team = await invitedTeam(ctx, code);
    if (!team) return null;
    const [rows, mine] = await Promise.all([membersOf(ctx, team._id), membershipOf(ctx, user._id)]);
    const otherTeam = mine && mine.teamId !== team._id ? (await ctx.db.get(mine.teamId))?.name ?? "tim lain" : null;
    return {
      name: team.name, trackName: trackName(team.track), captain: team.captainId ? await profileName(ctx, team.captainId) : null,
      members: rows.length, max: leagueTeamSize.max, full: rows.length >= leagueTeamSize.max, joined: mine?.teamId === team._id, otherTeam,
    };
  },
});

/**
 * Whether this deployment opens the league before registration does (`LEAGUE_TEAMS_OPEN`, staging only), for Daftar,
 * which reads it before anyone signs in: until 14.00 WIB on the first day it offers no sign-in, except on staging.
 */
export const opensEarly = query({ args: {}, handler: async () => openEarly() });

/**
 * How many teams have registered this season (#854), for the league home, which shows it to anyone: teams that are
 * "Terdaftar" to themselves, paid (an attempt paid, or the import says so) and not withdrawn. It is one number, with no
 * team names and no split by category.
 */
export const teamsRegistered = query({
  args: {},
  handler: async (ctx) => {
    const [teams, paid] = await Promise.all([
      ctx.db.query("leagueTeams").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect(),
      ctx.db.query("leaguePayments").withIndex("by_status", (q) => q.eq("status", "paid")).collect(),
    ]);
    const paidTeams = new Set(paid.filter((row) => row.season === leagueSeason).map((row) => row.teamId));
    return teams.filter((team) => !team.withdrawnAt && (team.registration?.paid || paidTeams.has(team._id))).length;
  },
});

/** What the server says while nobody can fill in a participant profile yet: the opening, to the minute. */
export const profileClosed = `Pendaftaran Tech League dibuka ${wibLabel(opensAtTime(techLeague.registration))}. Profil peserta bisa diisi mulai saat itu.`;

/**
 * Saves the caller's participant profile for this season (#458): name, level, campus or school, and study program or
 * major, with onboarding's rules. It writes only the participant row, never a member profile, so it makes no one a
 * member and leaves a member's member profile as it was. Refused before registration opens (`PROFILE_CLOSED`), except
 * where staging's `LEAGUE_TEAMS_OPEN` opens it early; saving again edits it and keeps `completedAt`.
 */
export const saveProfile = mutation({
  args: { fullName: v.string(), institutionKind, campus: v.string(), studyProgram: v.string() },
  handler: async (ctx, args) => {
    const { user, participant } = await requireLeagueAccount(ctx);
    requireNoMaintenance("registration");
    if (teamRegistrationState(Date.now(), openEarly()) === "upcoming") fail("PROFILE_CLOSED", profileClosed);
    const values = normalizeParticipant(args);
    const errors = validateParticipant(values);
    if (Object.keys(errors).length) throw new ConvexError({ code: "VALIDATION", message: "Periksa isian yang ditandai, lalu simpan lagi.", fields: errors });
    const profile = { fullName: values.fullName, institutionKind: args.institutionKind, campus: values.campus, studyProgram: values.studyProgram };
    const now = Date.now();
    if (participant) await ctx.db.patch(participant._id, { ...profile, updatedAt: now });
    else await ctx.db.insert("leagueParticipants", { ownerId: user._id, season: leagueSeason, ...profile, completedAt: now, updatedAt: now });
  },
});

/** A removed participant's note goes once they are in a team again (#672). */
async function clearRemoval(ctx: MutationCtx, participant: Doc<"leagueParticipants">) {
  if (participant.removal) await ctx.db.patch(participant._id, { removal: undefined });
}

/** Creates a team for a track while team registration is open; the caller becomes its captain and first member. */
export const create = mutation({
  args: { name: v.string(), track: leagueTrack },
  handler: async (ctx, args) => {
    const { user, participant } = await requireParticipant(ctx);
    requireTeamRegistration();
    if (await membershipOf(ctx, user._id)) fail("IN_TEAM", "Kamu sudah punya tim Tech League musim ini.");
    const now = Date.now();
    const teamId = await ctx.db.insert("leagueTeams", {
      season: leagueSeason, name: await teamName(ctx, args.name), track: args.track, code: await uniqueCode(ctx), inviteToken: await uniqueInviteCode(ctx),
      captainId: user._id, createdBy: user._id, createdAt: now, updatedAt: now,
    });
    await ctx.db.insert("leagueTeamMembers", { teamId, season: leagueSeason, ownerId: user._id, joinedAt: now });
    await clearRemoval(ctx, participant);
    // Tech League and the category's role in Discord, for a creator who linked it (#630).
    await syncRolesOf(ctx, user._id);
    return teamId;
  },
});

/**
 * Joins the team of an invite code or link while team registration is open, if it has room and the caller has no team
 * this season. Joining again changes nothing.
 */
export const join = mutation({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const { user, participant } = await requireParticipant(ctx);
    requireTeamRegistration();
    const team = await invitedTeam(ctx, code);
    if (!team) fail("NOT_FOUND", "Kode undangan ini tidak berlaku. Minta kode terbaru ke kapten timmu.");
    const mine = await membershipOf(ctx, user._id);
    if (mine?.teamId === team._id) return team._id;
    if (mine) fail("IN_TEAM", "Kamu sudah punya tim Tech League musim ini. Keluar dulu dari tim itu untuk bergabung.");
    const rows = await membersOf(ctx, team._id);
    if (rows.length >= leagueTeamSize.max) fail("FULL", `Tim ini sudah penuh (${leagueTeamSize.max} orang).`);
    const now = Date.now();
    await ctx.db.insert("leagueTeamMembers", { teamId: team._id, season: leagueSeason, ownerId: user._id, joinedAt: now });
    // A team flagged without a captain (removeRow) gets the first member back as captain.
    await ctx.db.patch(team._id, { updatedAt: now, ...(team.captainId ? {} : { captainId: user._id }) });
    await clearRemoval(ctx, participant);
    await syncRolesOf(ctx, user._id);
    return team._id;
  },
});

/**
 * Leaves the caller's team, while it is not locked (`isLocked`, #589): a registered team's member withdraws with a
 * statement instead. A leaving captain passes captaincy to the member who joined earliest. When the last member
 * leaves, the team is deleted.
 */
export const leave = mutation({
  args: {},
  handler: async (ctx) => {
    const { row, team } = await myTeam(ctx);
    if (await isLocked(ctx, team)) fail("LOCKED", lockedLeave);
    await removeRow(ctx, team, row);
  },
});

/**
 * Takes one member row out of its team and keeps the team valid: the earliest other member becomes captain when the
 * captain went. With no one left, an unregistered team is deleted; a registered one (imported, or locked by "Daftar")
 * stays, flagged without a captain, so staff see that a registered team lost its members. The member's registration
 * documents are deleted with the row, and their league roles in Discord come off (#630). Leaving, removal, a confirmed
 * withdrawal and account deletion all come here.
 */
export async function removeRow(ctx: MutationCtx, team: Doc<"leagueTeams">, row: Doc<"leagueTeamMembers">) {
  await ctx.db.delete(row._id);
  await syncRolesOf(ctx, row.ownerId);
  // The member's registration documents go with them (#520): the rows now, the files right after.
  const documents = (await ctx.db.query("leagueDocuments").withIndex("by_team", (q) => q.eq("teamId", team._id)).collect()).filter((item) => item.ownerId === row.ownerId);
  for (const document of documents) await ctx.db.delete(document._id);
  if (documents.length) await ctx.scheduler.runAfter(0, internal.leagueDocuments.purge, { keys: documents.map((document) => document.key) });
  const rest = await membersOf(ctx, team._id);
  if (!rest.length) {
    if (team.registration || team.registrationLock) return ctx.db.patch(team._id, { captainId: undefined, updatedAt: Date.now() });
    return ctx.db.delete(team._id);
  }
  const captainId = team.captainId === row.ownerId ? rest[0].ownerId : team.captainId;
  await ctx.db.patch(team._id, { captainId, updatedAt: Date.now() });
}

/** The captain makes another member captain and stays in the team. */
export const handOver = mutation({
  args: { memberId: v.id("leagueTeamMembers") },
  handler: async (ctx, { memberId }) => {
    const { row, team } = await captainTeam(ctx);
    const next = await teammate(ctx, team, row, memberId);
    await ctx.db.patch(team._id, { captainId: next.ownerId, updatedAt: Date.now() });
  },
});

/**
 * Takes a member out of the team on its captain's word (#672): `removeRow`, as leaving does, so the member's
 * registration documents and their league roles in Discord go with them (#630); a new invite code, as by "Ganti kode",
 * so the member cannot rejoin with the code they joined with (the captain can still send them the new one); and the
 * removal on the member's participant profile, for their Status Tim until they form or join a team. The captain's
 * "Keluarkan" before "Daftar" and staff confirming a captain's request after it both come here.
 */
export async function removeByCaptain(ctx: MutationCtx, team: Doc<"leagueTeams">, removed: Doc<"leagueTeamMembers">, captainId: string) {
  await removeRow(ctx, team, removed);
  const now = Date.now();
  await ctx.db.patch(team._id, { inviteToken: await uniqueInviteCode(ctx), updatedAt: now });
  const participant = await participantOf(ctx, removed.ownerId);
  if (participant) await ctx.db.patch(participant._id, { removal: { teamName: team.name, captainName: await profileName(ctx, captainId), at: now } });
}

/**
 * The captain takes another member out of the team (#672), while it is not locked: once "Daftar" is pressed the captain
 * asks the committee instead, with a reason and a signed statement (leagueWithdrawals.ts, D28). Only the captain may, and
 * never their own row, so no one removes the captain.
 */
export const removeMember = mutation({
  args: { memberId: v.id("leagueTeamMembers") },
  handler: async (ctx, { memberId }) => {
    const { user, row, team } = await captainTeam(ctx);
    if (await isLocked(ctx, team)) fail("LOCKED", lockedRemove);
    await removeByCaptain(ctx, team, await teammate(ctx, team, row, memberId), user._id);
  },
});

/** A new invite code, and so a new link; the old ones stop working at once. A team with an old token gets its first code here. */
export const rotateInvite = mutation({
  args: {},
  handler: async (ctx) => {
    const { team } = await captainTeam(ctx);
    const inviteToken = await uniqueInviteCode(ctx);
    await ctx.db.patch(team._id, { inviteToken, updatedAt: Date.now() });
    return inviteToken;
  },
});

/**
 * Gives every team still holding an old 22-character invite token a fresh invite code (#192), so the old links stop
 * working. Run once on each deployment after the release, `pnpm exec convex run --prod league:assignInviteCodes` on
 * production; running it again changes nothing.
 */
export const assignInviteCodes = internalMutation({
  args: {},
  handler: async (ctx) => {
    const teams = await ctx.db.query("leagueTeams").collect();
    let assigned = 0;
    for (const team of teams) {
      if (inviteCodePattern.test(team.inviteToken)) continue;
      await ctx.db.patch(team._id, { inviteToken: await uniqueInviteCode(ctx) });
      assigned++;
    }
    return { assigned, unchanged: teams.length - assigned };
  },
});

export const rename = mutation({
  args: { name: v.string() },
  handler: async (ctx, args) => {
    const { team } = await captainTeam(ctx);
    await ctx.db.patch(team._id, { name: await teamName(ctx, args.name, team._id), updatedAt: Date.now() });
  },
});

/**
 * "Daftar" (#459, PRD 8.4, D22): the captain registers the team, inside team registration (#455), with 2 to 4 members
 * who each have a participant profile, and the captain's acceptance of the terms, and of the guidebook once
 * the guidebook of the team's category is set (`guidebookFor`), so no one confirms reading a guidebook they cannot open. One write locks the wave of
 * this moment on the server's clock, its price from `techLeagueFees` (null until set), the time of acceptance and
 * whether the guidebook was part of it.
 * Once payment is open it also stores the deadline to pay (`payByFor`). A lock from before payment opened on 7 December
 * has none, and keeps the deadline it was shown (`payByOf`). While the lock holds, or once paid,
 * pressing again changes nothing; after the deadline passes unpaid the lock has lapsed, and Daftar locks the wave of
 * that day. Paying is #461.
 */
export const register = mutation({
  args: { accepted: v.boolean() },
  handler: async (ctx, { accepted }) => {
    const { user, team } = await myTeam(ctx);
    if (team.captainId !== user._id) fail("FORBIDDEN", "Kapten timmu yang mendaftarkan tim.");
    const now = Date.now();
    if (team.registration?.paid || (team.registrationLock && now <= payByOf(team.registrationLock)) || await paidAttempt(ctx, team._id)) return lockOf(team);
    requireTeamRegistration();
    // Inside the window there is a wave, except in a break between two (#825), which names when the next one opens;
    // staging's early opening has none after the last one.
    const wave = waveAt(now, openEarly());
    if (!wave) {
      const gap = waveBreakAt(now);
      fail("CLOSED", gap ? waveBreakMessage(gap) : teamRegistrationClosed.closed);
    }
    const rows = await membersOf(ctx, team._id);
    if (rows.length < leagueTeamSize.min || rows.length > leagueTeamSize.max) fail("INCOMPLETE", `Tim perlu ${leagueTeamSize.min} sampai ${leagueTeamSize.max} anggota untuk mendaftar.`);
    const missing: string[] = [];
    for (const row of rows) if (!(await participantOf(ctx, row.ownerId))) missing.push(await profileName(ctx, row.ownerId));
    if (missing.length) fail("INCOMPLETE", `Belum semua anggota melengkapi profil peserta: ${missing.join(", ")}.`);
    const guidebookAccepted = guidebookFor(team.track) !== null;
    if (!accepted) fail("VALIDATION", `Centang persetujuan ${guidebookAccepted ? "guidebook dan " : ""}Syarat Penggunaan untuk mendaftar.`);
    const registrationLock = { wave: wave.key, price: wave.price, ...(paymentOpen(now) && { payBy: payByFor(now) }), lockedAt: now, lockedBy: user._id, termsAcceptedAt: now, guidebookAccepted };
    await ctx.db.patch(team._id, { registrationLock, updatedAt: now });
    // The payment log's first event for the team (#838): the wave, its price and the deadline to pay.
    await logPayment(ctx, {
      teamId: team._id, season: team.season, kind: "locked", actor: "captain", actorId: user._id, source: "captain", wave: wave.key,
      price: amountDue(registrationLock, leaguePaymentTest()) ?? undefined, payBy: payByOf(registrationLock), key: `lock:${team._id}:${now}`,
    });
    return lockOf({ ...team, registrationLock });
  },
});

/** Moves the team to another track while nothing is submitted; the team code stays, and its members' category role moves (#630). */
export const changeTrack = mutation({
  args: { track: leagueTrack },
  handler: async (ctx, { track }) => {
    const { team } = await captainTeam(ctx);
    if (team.submittedAt) fail("LOCKED", "Kategori tidak bisa diganti setelah timmu mengumpulkan karya.");
    if (team.track === track) return;
    await ctx.db.patch(team._id, { track, updatedAt: Date.now() });
    await syncTeamRoles(ctx, team._id);
  },
});

// ——— Staff (#183) ———

/**
 * Marks teams registered from Program & Development's registration results (#183), matched by the captain's email on
 * the server again, so the preview cannot point a row at another team. `paid` absent keeps the payment status. Emails
 * that match no captain are returned, never dropped silently.
 */
export const importRegistrations = mutation({
  args: { rows: v.array(v.object({ email: v.string(), paid: v.optional(v.boolean()) })) },
  handler: async (ctx, { rows }) => {
    const { user } = await requirePermission(ctx, "league.manage");
    if (rows.length > registrationBatch) fail("VALIDATION", `Maksimal ${registrationBatch} baris sekali kirim.`);
    const teams = await ctx.db.query("leagueTeams").withIndex("by_season", (q) => q.eq("season", leagueSeason)).collect();
    const emails = await emailsOf(ctx, teams.flatMap((team) => team.captainId ?? []));
    const byEmail = new Map<string, Doc<"leagueTeams">>();
    for (const team of teams) {
      const email = team.captainId ? emails.get(team.captainId) : undefined;
      if (email) byEmail.set(normalizeEmail(email), team);
    }
    const result = { registered: 0, updated: 0, unchanged: 0, unmatched: [] as string[] };
    const now = Date.now();
    for (const row of rows) {
      const team = byEmail.get(normalizeEmail(row.email));
      if (!team) { result.unmatched.push(row.email); continue; }
      const paid = row.paid ?? Boolean(team.registration?.paid);
      if (team.registration?.paid === paid) { result.unchanged++; continue; }
      result[team.registration ? "updated" : "registered"]++;
      const registration = { paid, importedAt: now, importedBy: user._id };
      await ctx.db.patch(team._id, { registration, updatedAt: now });
      byEmail.set(normalizeEmail(row.email), { ...team, registration });
    }
    return result;
  },
});
