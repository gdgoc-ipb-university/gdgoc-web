/**
 * The access matrix: every guarded public function against every kind of account. Queries are called as each role and
 * must answer only the roles listed. Mutations are called as every refused role first (each must be turned away for
 * access, not for its arguments), then once as an allowed role to prove the same arguments work.
 */
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import type { FunctionReference } from "convex/server";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { giveRole, withSeededRoles } from "./roles.testing";
import { toJakartaInput } from "../src/lib/assignment";
import { leagueSeason } from "../src/lib/league-team";
import { noLogFilters } from "../src/lib/league-payment-log";
import { normalizePermissions, permissions, type Permission } from "../src/lib/permissions";

const modules = import.meta.glob("./**/*.ts");
const page = { numItems: 10, cursor: null };
const ROLES = ["guest", "fresh", "entrant", "inactive", "member", "mediaSelf", "media", "apresiasi", "grader", "participant", "mentor", "handler", "technicalSelf", "technical", "moderator", "admin", "owner"] as const;
type Role = typeof ROLES[number];
/** Every message a guard throws; a refusal for any other reason would hide a broken matrix row. */
const DENIED = /Masuk kembali|Selesaikan perkenalan|Lengkapi profil peserta|dinonaktifkan|hanya untuk|Hanya pemilik/;

const OWNER: Role[] = ["owner"];
const STAFF: Role[] = ["admin", "owner"];
const GRADERS: Role[] = ["grader", "admin", "owner"];
const APRESIASI: Role[] = ["apresiasi", "media", "admin", "owner"];
const HANDLERS: Role[] = ["handler", "technical", "admin", "owner"];
/** The Gogo page (#673): staff and Moderator Discord; its teachers, owners and moderators but not admins. */
const GOGO: Role[] = ["moderator", "admin", "owner"];
const GOGO_TEACHERS: Role[] = ["moderator", "owner"];
const MEMBERS: Role[] = ["member", "mediaSelf", "media", "apresiasi", "grader", "participant", "mentor", "handler", "technicalSelf", "technical", "moderator", "admin", "owner"];
/** Flag tasks (#240): members solve them; staff set the flag, so they don't. */
const SOLVERS: Role[] = MEMBERS.filter((role) => role !== "admin" && role !== "owner");
/**
 * Tech League (#458): accounts with a participant profile this season, a non-member (`entrant`) and a member; the other
 * members have none yet. Saving the profile takes any signed-in account that staff have not deactivated.
 */
const LEAGUE: Role[] = ["entrant", "member"];
const LEAGUE_ACCOUNTS: Role[] = ["fresh", "entrant", ...MEMBERS];

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return withSeededRoles(t); }
type Test = ReturnType<typeof setup>;
type Caller = Pick<Test, "query" | "mutation">;

/** A member by default; `member: false` has no member profile at all, and `participant` adds a Tech League participant profile. */
async function account(t: Test, email: string, name: string, { onboarded = true, member = true, participant = false } = {}) {
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name, email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 3600000, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  if (member) await t.run((ctx) => ctx.db.insert("memberProfiles", {
    ownerId: user._id, fullName: name, campus: "IPB University", studyProgram: "Ilmu Komputer",
    nextStep: 4, revision: 4, updatedAt: Date.now(), memberType: "member", ...(onboarded ? { completedAt: Date.now() } : {}),
  }));
  if (participant) await t.run((ctx) => ctx.db.insert("leagueParticipants", {
    ownerId: user._id, season: leagueSeason, fullName: name, institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer", completedAt: Date.now(), updatedAt: Date.now(),
  }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}

async function fixture() {
  const t = setup();
  const owner = await account(t, "owner@example.com", "Pemilik");
  const admin = await account(t, "admin@example.com", "Admin");
  const member = await account(t, "member@example.com", "Rania Putri", { participant: true });
  const apresiasi = await account(t, "apresiasi@example.com", "Peninjau");
  const grader = await account(t, "grader@example.com", "Mentor");
  const inactive = await account(t, "inactive@example.com", "Nonaktif", { participant: true });
  const fresh = await account(t, "fresh@example.com", "Baru", { onboarded: false });
  // A Tech League participant who is not a member (#458).
  const entrant = await account(t, "entrant@example.com", "Peserta Lomba", { member: false, participant: true });
  // Media & Creative Core Team: one self-declared, one confirmed by staff (which grants Apresiasi review).
  const mediaSelf = await account(t, "mediaself@example.com", "Media Sendiri");
  const media = await account(t, "media@example.com", "Media Terkonfirmasi");
  // A Catalyst participant (enrolled and claimed) and a mentor of the Hacker role. Neither reviews the community assignment below.
  const participant = await account(t, "participant@example.com", "Peserta");
  const mentor = await account(t, "mentorrole@example.com", "Mentor Peran");
  // Community & External staff granted the Tech Support queue.
  const handler = await account(t, "handler@example.com", "Pengelola Tech Support");
  // Technical Core Team: one self-declared, one confirmed by staff (which opens the Tech Support queue).
  const technicalSelf = await account(t, "technicalself@example.com", "Teknis Sendiri");
  const technical = await account(t, "technical@example.com", "Teknis Terkonfirmasi");
  // A member granted Moderator Discord, which opens the Gogo page and nothing else (#673).
  const moderator = await account(t, "moderator@example.com", "Moderator Discord");
  const cohort = await t.mutation(internal.cohorts.seedCatalyst, {});
  const enrolment = await t.run(async (ctx) => {
    const id = await ctx.db.insert("enrolments", { cohortId: cohort, email: "participant@example.com", name: "Peserta", role: "hacker", status: "active", importedAt: Date.now(), importedBy: "test" });
    await ctx.db.insert("cohortMentors", { cohortId: cohort, ownerId: mentor.id, role: "hacker", addedBy: "test", addedAt: Date.now() });
    return id;
  });
  const team = await t.run((ctx) => ctx.db.insert("teams", { cohortId: cohort, name: "Tim 1", createdBy: "test", createdAt: Date.now(), updatedAt: Date.now() }));
  await participant.mutation(api.cohorts.claimMine, {});
  await t.run(async (ctx) => {
    const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", mediaSelf.id)).unique();
    await ctx.db.patch(profile!._id, { memberType: "core", division: "Media & Creative" });
    const tech = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", technicalSelf.id)).unique();
    await ctx.db.patch(tech!._id, { memberType: "core", division: "Technical" });
  });
  await giveRole(t, owner, admin.id, "admin");
  await giveRole(t, owner, apresiasi.id, "appreciationReviewer");
  await giveRole(t, owner, handler.id, "techSupportHandler");
  await giveRole(t, owner, moderator.id, "gogoModerator");
  await owner.mutation(api.dashboard.setActive, { ownerId: inactive.id, active: false });
  await owner.mutation(api.dashboard.setMemberType, { ownerId: media.id, memberType: "core", division: "Media & Creative" });
  await owner.mutation(api.dashboard.setMemberType, { ownerId: technical.id, memberType: "core", division: "Technical" });
  const due = new Date(Date.now() + 55 * 3600000).toISOString().slice(0, 16);
  const assignment = await owner.mutation(api.assignments.create, { values: { title: "Tugas", description: "Kerjakan.", dueAt: due }, publish: true });
  const draft = await owner.mutation(api.assignments.create, { values: { title: "Draft", description: "Belum.", dueAt: due }, publish: false });
  const flagTask = await owner.mutation(api.assignments.create, { values: { title: "Flag", description: "Cari.", dueAt: due, audience: ["member", "core", "bod"], flag: { flag: "GDGOC{flag}", maxPoints: "100", minPoints: "20", decrement: "10" } }, publish: true });
  await owner.mutation(api.assignments.setReviewer, { id: assignment, ownerId: grader.id, reviewer: true });
  await member.mutation(api.assignments.submit, { assignmentId: assignment, revision: 0, answer: "Selesai", fileIds: [] });
  await member.mutation(api.cards.ensure, {});
  const gatheringValues = { title: "Kumpul member", venue: "Javano Coffee", audience: ["member" as const], startsAt: toJakartaInput(Date.now() - 3600000), endsAt: toJakartaInput(Date.now() + 3 * 3600000) };
  const gathering = await owner.mutation(api.gatherings.create, { values: gatheringValues });
  const draftGathering = await owner.mutation(api.gatherings.create, { values: gatheringValues });
  await owner.mutation(api.gatherings.setStatus, { id: gathering, status: "open" });
  await owner.mutation(api.gatherings.checkIn, { id: gathering, ownerId: grader.id });
  const checkIn = await t.run(async (ctx) => (await ctx.db.query("checkIns").first())!._id);
  const request = await member.mutation(api.techSupport.submit, { values: {
    competition: "Gemastik", competitionUrl: "https://gemastik.kemdikbud.go.id", deadline: "2099-12-31", participation: "solo", teamName: "", helpKinds: ["Ideasi"], progress: "Baru ide.", whatsapp: "081234567890", discord: "",
  } });
  const values = {
    fullName: "Rania Putri", memberType: "member", campus: "IPB University", studyProgram: "Ilmu Komputer", instagram: "rania",
    achievement: "Juara 1", eventName: "Hackathon", organizer: "Panitia", level: "Nasional", participation: "Tim", teamName: "Tim A",
    teamMembers: "Rania", eventDate: "2026-09-01", story: "Cerita.", documentationLinks: "https://example.com", publicationConsent: true,
  };
  const ids = await t.run(async (ctx) => {
    const submission = (await ctx.db.query("assignmentSubmissions").first())!;
    const appreciation = await ctx.db.insert("appreciations", {
      ownerId: member.id, ownerName: "Rania Putri", ownerEmail: "member@example.com", clientId: "c1", values, status: "submitted", revision: 1, updatedAt: Date.now(), submittedAt: Date.now(),
    });
    const entry = await ctx.db.insert("gameBests", { ownerId: member.id, period: "all", score: 100, name: "Rania P.", achievedAt: Date.now(), hidden: false });
    await ctx.db.insert("gogoTeachers", { discordId: "123456789012345678", allowedAt: 1, allowedBy: "test", version: 1 });
    await ctx.db.insert("gogoChannels", { channelId: "1571107405788618853", name: "ngobrol", position: 1, envChat: true, gone: false, reads: true, chimes: true, liveliness: "normal", paused: false, version: 1, updatedAt: 1 });
    const gogoFact = await ctx.db.insert("gogoFacts", { kind: "fact", text: "Nongkrong tiap Jumat sore", topic: "acara", source: "member", triggers: [], pinned: false, createdAt: 1, lastUsedAt: 1, version: 1 });
    const lock = { wave: "regular" as const, price: 150000, lockedAt: 1, lockedBy: member.id, termsAcceptedAt: 1 };
    const leagueTeam = await ctx.db.insert("leagueTeams", { season: leagueSeason, name: "Tim Hujan", track: "software", code: "ABCDEF", inviteToken: "t", createdBy: member.id, createdAt: 1, updatedAt: 1, registrationLock: lock });
    const role = await ctx.db.insert("roles", { name: "Panitia", description: "", permissions: [], updatedAt: 1, updatedBy: "test" });
    return { submission, appreciation, entry, gogoFact, leagueTeam, role, draftRevision: (await ctx.db.get(draft))!.revision };
  });
  const callers: Record<Role, Caller> = { guest: t, fresh, entrant, inactive, member, mediaSelf, media, apresiasi, grader, participant, mentor, handler, technicalSelf, technical, moderator, admin, owner };
  return { t, callers, ids: { member: member.id, request, gathering, draftGathering, gatheringValues, checkIn, cohort, enrolment, team, assignment, draft, flagTask, submission: ids.submission._id as Id<"assignmentSubmissions">, submissionRevision: ids.submission.revision, appreciation: ids.appreciation, entry: ids.entry, gogoFact: ids.gogoFact, leagueTeam: ids.leagueTeam, role: ids.role, draftRevision: ids.draftRevision } };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
type Ids = Fixture["ids"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = FunctionReference<any, "public">;
const queries: [string, Any, Role[], (ids: Ids) => object][] = [
  ["dashboard.exportMembers", api.dashboard.exportMembers, OWNER, () => ({ paginationOpts: page })],
  ["dashboard.accessLog", api.dashboard.accessLog, OWNER, () => ({ paginationOpts: page })],
  ["memberOprec.panel", api.memberOprec.panel, OWNER, () => ({})],
  ["cohorts.exportBevy", api.cohorts.exportBevy, OWNER, (ids) => ({ cohortId: ids.cohort })],
  ["dashboard.members", api.dashboard.members, STAFF, () => ({ search: "", filters: {}, page: 1, pageSize: 25 })],
  ["dashboard.member", api.dashboard.member, STAFF, (ids) => ({ ownerId: ids.member })],
  ["dashboard.stats", api.dashboard.stats, STAFF, () => ({})],
  ["cards.printSelection", api.cards.printSelection, STAFF, () => ({ selection: { kind: "filters", search: "", filters: {} }, paginationOpts: page })],
  ["cards.printCards", api.cards.printCards, STAFF, (ids) => ({ ownerIds: [ids.member] })],
  ["assignments.adminList", api.assignments.adminList, STAFF, () => ({ paginationOpts: page })],
  ["assignments.staffList", api.assignments.staffList, STAFF, () => ({ search: "", status: "all" as const, page: 1, pageSize: 25 })],
  ["flags.solves", api.flags.solves, STAFF, (ids) => ({ id: ids.flagTask, search: "", page: 1, pageSize: 25 })],
  ["cohorts.list", api.cohorts.list, STAFF, () => ({})],
  ["cohorts.roster", api.cohorts.roster, STAFF, () => ({ slug: "catalyst-2026" })],
  ["cohorts.teamList", api.cohorts.teamList, STAFF, (ids) => ({ cohortId: ids.cohort, page: 1, pageSize: 25 })],
  ["cohorts.participants", api.cohorts.participants, STAFF, (ids) => ({ cohortId: ids.cohort, search: "", role: "all", status: "all", team: "all", page: 1, pageSize: 25 })],
  ["cohorts.importRoster", api.cohorts.importRoster, STAFF, (ids) => ({ cohortId: ids.cohort })],
  ["assignments.slugPreview", api.assignments.slugPreview, STAFF, () => ({ slug: "tugas-baru" })],
  ["gatherings.list", api.gatherings.list, STAFF, () => ({ search: "", status: "all", page: 1, pageSize: 25 })],
  ["leagueStaff.teams", api.leagueStaff.teams, STAFF, () => ({ search: "", track: "all", standing: "all", registration: "all", page: 1, pageSize: 25 })],
  ["leagueStaff.summary", api.leagueStaff.summary, STAFF, () => ({})],
  ["leagueStaff.exportTeams", api.leagueStaff.exportTeams, STAFF, () => ({})],
  ["leaguePayments.staffPayments", api.leaguePayments.staffPayments, STAFF, () => ({ search: "", status: "all" as const, page: 1, pageSize: 25 })],
  ["leaguePayments.exportAttempts", api.leaguePayments.exportAttempts, STAFF, () => ({})],
  ["leaguePayments.payByExtendable", api.leaguePayments.payByExtendable, STAFF, () => ({})],
  ["leaguePaymentLog.teams", api.leaguePaymentLog.teams, STAFF, () => ({ ...noLogFilters, page: 1, pageSize: 25 })],
  ["leaguePaymentLog.events", api.leaguePaymentLog.events, STAFF, () => ({ ...noLogFilters, page: 1, pageSize: 25 })],
  ["leaguePaymentLog.timeline", api.leaguePaymentLog.timeline, STAFF, (ids) => ({ teamId: ids.leagueTeam, page: 1, pageSize: 25 })],
  ["leagueSubmissions.staffSubmissions", api.leagueSubmissions.staffSubmissions, STAFF, () => ({ search: "", track: "all", page: 1, pageSize: 25 })],
  ["leagueDocuments.reviewTeams", api.leagueDocuments.reviewTeams, STAFF, () => ({ search: "", state: "all", track: "all", page: 1, pageSize: 25 })],
  ["leagueDocuments.reviewTeam", api.leagueDocuments.reviewTeam, STAFF, () => ({ code: "K7M2Q9XA" })],
  ["leagueWithdrawals.staffList", api.leagueWithdrawals.staffList, STAFF, () => ({ search: "", state: "all" as const, page: 1, pageSize: 25 })],
  ["gatherings.get", api.gatherings.get, STAFF, (ids) => ({ id: ids.gathering, search: "", page: 1, pageSize: 25 })],
  ["gatherings.helperOptions", api.gatherings.helperOptions, STAFF, (ids) => ({ id: ids.gathering, search: "Member" })],
  ["assignments.reviewerOptions", api.assignments.reviewerOptions, STAFF, (ids) => ({ id: ids.assignment, search: "Member" })],
  ["cohorts.mentorOptions", api.cohorts.mentorOptions, STAFF, (ids) => ({ cohortId: ids.cohort, role: "hipster", search: "Member" })],
  ["gatherings.absent", api.gatherings.absent, STAFF, (ids) => ({ id: ids.gathering, search: "Anggota" })],
  ["gatherings.exportCheckIns", api.gatherings.exportCheckIns, STAFF, (ids) => ({ id: ids.gathering })],
  ["discordRoles.health", api.discordRoles.health, STAFF, () => ({})],
  ["gogo.overview", api.gogo.overview, GOGO, () => ({})],
  ["gogo.facts", api.gogo.facts, GOGO, () => ({ search: "", filter: "all" as const, page: 1, pageSize: 25 })],
  ["gogo.auditLog", api.gogo.auditLog, GOGO, () => ({ paginationOpts: page })],
  ["gogo.teachers", api.gogo.teachers, GOGO, () => ({ search: "", page: 1, pageSize: 25 })],
  ["gogo.teacherCandidates", api.gogo.teacherCandidates, GOGO_TEACHERS, () => ({ search: "Rania" })],
  ["gogo.channels", api.gogo.channels, GOGO, () => ({ search: "", show: "all", keep: [], now: 0, page: 1, pageSize: 25 })],
  ["gogo.activity", api.gogo.activity, GOGO, () => ({ days: 7 })],
  ["assignments.submissions", api.assignments.submissions, GRADERS, (ids) => ({ id: ids.assignment, search: "", review: "all", page: 1, pageSize: 10 })],
  ["assignments.exportPage", api.assignments.exportPage, GRADERS, (ids) => ({ id: ids.assignment, paginationOpts: page })],
  ["assignments.missing", api.assignments.missing, GRADERS, (ids) => ({ id: ids.assignment, page: 1, pageSize: 10 })],
  ["assignments.missingContacts", api.assignments.missingContacts, GRADERS, (ids) => ({ id: ids.assignment })],
  ["appreciations.queue", api.appreciations.queue, APRESIASI, () => ({ status: "submitted", paginationOpts: page })],
  ["appreciations.search", api.appreciations.search, APRESIASI, () => ({ status: "submitted", search: "", level: "", campus: "" })],
  ["appreciations.history", api.appreciations.history, APRESIASI, (ids) => ({ id: ids.appreciation })],
  ["techSupport.queue", api.techSupport.queue, HANDLERS, () => ({ search: "", status: "open", page: 1, pageSize: 25 })],
  ["gatherings.mine", api.gatherings.mine, MEMBERS, () => ({ page: 1, pageSize: 25 })],
  ["techSupport.mine", api.techSupport.mine, MEMBERS, () => ({ page: 1, pageSize: 25 })],
  ["assignments.list", api.assignments.list, MEMBERS, () => ({})],
  ["assignments.mine", api.assignments.mine, MEMBERS, () => ({ status: "published", page: 1, pageSize: 25 })],
  ["assignments.reviewing", api.assignments.reviewing, MEMBERS, () => ({})],
  ["cohorts.mentoring", api.cohorts.mentoring, MEMBERS, () => ({})],
  ["cohorts.myTeams", api.cohorts.myTeams, MEMBERS, () => ({})],
  ["cohorts.mine", api.cohorts.mine, MEMBERS, () => ({})],
  ["assignments.get", api.assignments.get, MEMBERS, (ids) => ({ id: ids.assignment })],
  ["bogorRun.board", api.bogorRun.board, MEMBERS, () => ({ period: "all" })],
  ["flags.board", api.flags.board, MEMBERS, () => ({})],
  ["league.invite", api.league.invite, LEAGUE, () => ({ code: "ABCD2345" })],
  ["roles.list", api.roles.list, OWNER, () => ({})],
  ["roles.get", api.roles.get, OWNER, (ids) => ({ id: ids.role })],
  ["roles.candidates", api.roles.candidates, OWNER, (ids) => ({ roleId: ids.role, search: "Rania" })],
  ["roles.memberRoles", api.roles.memberRoles, OWNER, (ids) => ({ ownerId: ids.member })],
  ["viewAs.targets", api.viewAs.targets, OWNER, () => ({ search: "Rania" })],
  ["viewAs.target", api.viewAs.target, OWNER, (ids) => ({ ownerId: ids.member })],
  ["viewAs.roles", api.viewAs.roles, OWNER, () => ({})],
];

const mutations: [string, Any, Role[], (ids: Ids) => object][] = [
  ["dashboard.deleteAccount", api.dashboard.deleteAccount, OWNER, (ids) => ({ ownerId: ids.member, confirmName: "Rania Putri" })],
  ["dashboard.setActive", api.dashboard.setActive, STAFF, (ids) => ({ ownerId: ids.member, active: false })],
  ["dashboard.setMemberType", api.dashboard.setMemberType, STAFF, (ids) => ({ ownerId: ids.member, memberType: "core", division: "Technical" })],
  ["dashboard.correctProfile", api.dashboard.correctProfile, STAFF, (ids) => ({ ownerId: ids.member, revision: 4, values: { fullName: "Rania Putri Lestari", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer", instagram: "rania" } })],
  ["assignments.create", api.assignments.create, STAFF, () => ({ values: { title: "Baru", description: "Isi.", dueAt: new Date(Date.now() + 99 * 3600000).toISOString().slice(0, 16) }, publish: false })],
  ["assignments.update", api.assignments.update, STAFF, (ids) => ({ id: ids.draft, revision: ids.draftRevision, values: { title: "Draft baru", description: "Belum.", dueAt: new Date(Date.now() + 99 * 3600000).toISOString().slice(0, 16) } })],
  ["assignments.setStatus", api.assignments.setStatus, STAFF, (ids) => ({ id: ids.draft, revision: ids.draftRevision, status: "published" })],
  ["assignments.remove", api.assignments.remove, STAFF, (ids) => ({ id: ids.draft, revision: ids.draftRevision })],
  ["assignments.setReviewer", api.assignments.setReviewer, STAFF, (ids) => ({ id: ids.assignment, ownerId: ids.member, reviewer: true })],
  ["bogorRun.setHidden", api.bogorRun.setHidden, STAFF, (ids) => ({ entryId: ids.entry, hidden: true })],
  ["cards.issueFor", api.cards.issueFor, STAFF, (ids) => ({ ownerIds: [ids.member] })],
  ["cards.setRevoked", api.cards.setRevoked, STAFF, (ids) => ({ ownerId: ids.member, revoked: true })],
  ["photos.removeFor", api.photos.removeFor, STAFF, (ids) => ({ ownerId: ids.member })],
  ["gatherings.create", api.gatherings.create, STAFF, (ids) => ({ values: ids.gatheringValues })],
  ["gatherings.update", api.gatherings.update, STAFF, (ids) => ({ id: ids.draftGathering, values: { ...ids.gatheringValues, title: "Rapat" } })],
  ["gatherings.setStatus", api.gatherings.setStatus, STAFF, (ids) => ({ id: ids.draftGathering, status: "open" })],
  ["gatherings.remove", api.gatherings.remove, STAFF, (ids) => ({ id: ids.draftGathering })],
  ["gatherings.setHelper", api.gatherings.setHelper, STAFF, (ids) => ({ id: ids.gathering, ownerId: ids.member, helper: true })],
  ["gatherings.checkIn", api.gatherings.checkIn, STAFF, (ids) => ({ id: ids.gathering, ownerId: ids.member })],
  ["gatherings.removeCheckIn", api.gatherings.removeCheckIn, STAFF, (ids) => ({ id: ids.checkIn })],
  ["cohorts.create", api.cohorts.create, STAFF, () => ({ values: { slug: "intake-2027", name: "Intake 2027", roles: [{ key: "member", name: "Member" }] } })],
  ["cohorts.importEnrolments", api.cohorts.importEnrolments, STAFF, (ids) => ({ cohortId: ids.cohort, rows: [{ email: "baru@example.com", name: "Peserta Baru", role: "hustler" }] })],
  ["cohorts.setRole", api.cohorts.setRole, STAFF, (ids) => ({ id: ids.enrolment, role: "hipster" })],
  ["cohorts.setStatus", api.cohorts.setStatus, STAFF, (ids) => ({ id: ids.enrolment, status: "withdrawn" })],
  ["cohorts.setEmail", api.cohorts.setEmail, STAFF, (ids) => ({ id: ids.enrolment, email: "peserta.baru@example.com" })],
  ["cohorts.setMentor", api.cohorts.setMentor, STAFF, (ids) => ({ cohortId: ids.cohort, ownerId: ids.member, role: "hipster", mentor: true })],
  ["cohorts.createTeam", api.cohorts.createTeam, STAFF, (ids) => ({ cohortId: ids.cohort, name: "Tim 2" })],
  ["cohorts.renameTeam", api.cohorts.renameTeam, STAFF, (ids) => ({ id: ids.team, name: "Tim Satu" })],
  ["cohorts.deleteTeam", api.cohorts.deleteTeam, STAFF, (ids) => ({ id: ids.team })],
  ["cohorts.setTeam", api.cohorts.setTeam, STAFF, (ids) => ({ id: ids.enrolment, teamId: ids.team })],
  ["cohorts.update", api.cohorts.update, STAFF, (ids) => ({ id: ids.cohort, values: { slug: "catalyst-2026", name: "GDGoC Catalyst 2026/27", roles: [{ key: "hacker", name: "Hacker" }, { key: "hipster", name: "Hipster" }, { key: "hustler", name: "Hustler" }] }, status: "active" })],
  ["assignments.review", api.assignments.review, GRADERS, (ids) => ({ submissionId: ids.submission, submissionRevision: ids.submissionRevision, score: 80, feedback: "Bagus." })],
  ["assignments.requestRevision", api.assignments.requestRevision, GRADERS, (ids) => ({ submissionId: ids.submission, submissionRevision: ids.submissionRevision, note: "Perbaiki bagian dua." })],
  ["assignments.cancelRevision", api.assignments.cancelRevision, GRADERS, (ids) => ({ submissionId: ids.submission })],
  ["appreciations.review", api.appreciations.review, APRESIASI, (ids) => ({ id: ids.appreciation, revision: 1, status: "reviewing", note: "", postUrl: "" })],
  ["discordRoles.resync", api.discordRoles.resync, OWNER, (ids) => ({ ownerId: ids.member })],
  ["memberOprec.set", api.memberOprec.set, OWNER, () => ({ open: true, message: "Batch 2 dibuka." })],
  ["gogo.addFact", api.gogo.addFact, GOGO, () => ({ kind: "fact", text: "Rapat Core Team tiap Senin malam", topic: "acara", triggers: [], pinned: false })],
  ["gogo.editFact", api.gogo.editFact, GOGO, (ids) => ({ id: ids.gogoFact, version: 1, kind: "fact", text: "Nongkrong tiap Jumat malam", topic: "acara", triggers: [] })],
  ["gogo.pinFact", api.gogo.pinFact, GOGO, (ids) => ({ id: ids.gogoFact, pinned: true })],
  ["gogo.removeFact", api.gogo.removeFact, GOGO, (ids) => ({ id: ids.gogoFact })],
  ["gogo.allowTeacher", api.gogo.allowTeacher, GOGO_TEACHERS, () => ({ discordId: "223456789012345678" })],
  ["gogo.removeTeacher", api.gogo.removeTeacher, GOGO_TEACHERS, () => ({ discordId: "123456789012345678" })],
  ["gogo.saveChannel", api.gogo.saveChannel, GOGO, () => ({ channelId: "1571107405788618853", reads: false, chimes: false, liveliness: "quiet", paused: false, pausedUntil: null })],
  ["gogo.resetChannels", api.gogo.resetChannels, GOGO, () => ({})],
  ["league.importRegistrations", api.league.importRegistrations, STAFF, () => ({ rows: [{ email: "kapten@example.com", paid: true }] })],
  ["leaguePayments.markPaid", api.leaguePayments.markPaid, STAFF, (ids) => ({ teamId: ids.leagueTeam, amount: 150000, reason: "Transfer BCA diterima" })],
  ["leaguePayments.exportPayments", api.leaguePayments.exportPayments, STAFF, () => ({})],
  ["leaguePayments.extendPayBy", api.leaguePayments.extendPayBy, STAFF, (ids) => ({ teamId: ids.leagueTeam, days: 1, reason: "Kendala bank kapten" })],
  ["leaguePayments.extendPayByAll", api.leaguePayments.extendPayByAll, STAFF, (ids) => ({ teamIds: [ids.leagueTeam], days: 1, reason: "Kendala Ngonlenin" })],
  ["assignments.submitFlag", api.assignments.submitFlag, SOLVERS, (ids) => ({ assignmentId: ids.flagTask, flag: "GDGOC{tebak}" })],
  ["league.create", api.league.create, LEAGUE, () => ({ name: "Tim Baru", track: "software" })],
  ["league.saveProfile", api.league.saveProfile, LEAGUE_ACCOUNTS, () => ({ fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" })],
  ["techSupport.handle", api.techSupport.handle, HANDLERS, (ids) => ({ id: ids.request, status: "matched", mentorName: "Dika Aprilio Wibowo", note: "" })],
  // A role without keys, so holding `roles.manage` alone is enough to change or give it (#701).
  ["roles.create", api.roles.create, OWNER, () => ({ name: "Humas", description: "", permissions: [], tagDivision: null })],
  ["roles.update", api.roles.update, OWNER, (ids) => ({ id: ids.role, name: "Humas", description: "", permissions: [], tagDivision: null })],
  ["roles.remove", api.roles.remove, OWNER, (ids) => ({ id: ids.role })],
  ["roles.assign", api.roles.assign, OWNER, (ids) => ({ roleId: ids.role, ownerId: ids.member })],
  ["roles.unassign", api.roles.unassign, OWNER, (ids) => ({ roleId: ids.role, ownerId: ids.member })],
  ["viewAs.start", api.viewAs.start, OWNER, (ids) => ({ target: { kind: "user", ownerId: ids.member }, reason: "Tiket uji: halaman lambat" })],
];

// Door helpers of one gathering also use gatherings.list, get, absent and checkIn; gatherings.test.ts covers them.

/**
 * The key each staff function checks (#699), then any other key the narrowest working call in the matrix needs: giving
 * a grant needs the keys it gives, and tagging someone Core Team Technical brings that division's tag role.
 */
const KEYS: Record<string, [Permission, ...Permission[]]> = {
  "dashboard.members": ["members.view"], "dashboard.member": ["members.view"], "dashboard.stats": ["members.view"], "discordRoles.health": ["members.view"],
  "dashboard.exportMembers": ["members.export"], "cohorts.exportBevy": ["members.export"],
  "dashboard.accessLog": ["accessLog.view"], "dashboard.deleteAccount": ["members.delete"],
  "dashboard.setActive": ["members.manage"], "dashboard.correctProfile": ["members.manage"], "photos.removeFor": ["members.manage"],
  "dashboard.setMemberType": ["members.manage", "techSupport.handle"],
  "memberOprec.panel": ["members.oprec"], "memberOprec.set": ["members.oprec"], "discordRoles.resync": ["discord.resync"],
  "cards.printSelection": ["cards.manage"], "cards.printCards": ["cards.manage"], "cards.issueFor": ["cards.manage"], "cards.setRevoked": ["cards.manage"],
  "assignments.adminList": ["assignments.manage"], "assignments.staffList": ["assignments.manage"], "assignments.slugPreview": ["assignments.manage"], "assignments.create": ["assignments.manage"],
  "assignments.update": ["assignments.manage"], "assignments.setStatus": ["assignments.manage"], "assignments.remove": ["assignments.manage"],
  "assignments.setReviewer": ["assignments.manage"], "assignments.reviewerOptions": ["assignments.manage"], "flags.solves": ["assignments.review"],
  "cohorts.list": ["programs.view"], "cohorts.roster": ["programs.view"], "cohorts.teamList": ["programs.view"], "cohorts.participants": ["programs.view"], "cohorts.importRoster": ["programs.manage"],
  ...Object.fromEntries(["create", "update", "importEnrolments", "setRole", "setStatus", "setEmail", "setMentor", "mentorOptions", "createTeam", "renameTeam", "deleteTeam", "setTeam"]
    .map((name) => [`cohorts.${name}`, ["programs.manage"]])),
  ...Object.fromEntries(["get", "exportCheckIns", "create", "update", "setStatus", "remove", "setHelper", "helperOptions", "removeCheckIn"].map((name) => [`gatherings.${name}`, ["gatherings.manage"]])),
  "bogorRun.setHidden": ["games.moderate"],
  "leagueStaff.teams": ["league.view"], "leagueStaff.summary": ["league.view"], "leagueStaff.exportTeams": ["league.view"],
  "leaguePayments.staffPayments": ["league.view"], "leaguePayments.exportAttempts": ["league.view"],
  "leaguePaymentLog.teams": ["league.view"], "leaguePaymentLog.events": ["league.view"], "leaguePaymentLog.timeline": ["league.view"], "leagueSubmissions.staffSubmissions": ["league.view"],
  "league.importRegistrations": ["league.manage"], "leaguePayments.markPaid": ["league.manage"], "leaguePayments.exportPayments": ["league.manage"],
  "leaguePayments.extendPayBy": ["league.manage"], "leaguePayments.extendPayByAll": ["league.manage"], "leaguePayments.payByExtendable": ["league.manage"],
  ...Object.fromEntries(["reviewTeams", "reviewTeam", "decide", "acceptMember"].map((name) => [`leagueDocuments.${name}`, ["league.documents.review"]])),
  "leagueWithdrawals.staffList": ["league.withdrawals.review"], "leagueWithdrawals.decide": ["league.withdrawals.review"],
  ...Object.fromEntries(["queue", "search", "history", "review"].map((name) => [`appreciations.${name}`, ["appreciations.review"]])),
  "techSupport.queue": ["techSupport.handle"], "techSupport.handle": ["techSupport.handle"],
  ...Object.fromEntries(["overview", "facts", "auditLog", "teachers", "channels", "activity", "addFact", "editFact", "pinFact", "removeFact", "saveChannel", "resetChannels"]
    .map((name) => [`gogo.${name}`, ["gogo.manage"]])),
  ...Object.fromEntries(["teacherCandidates", "allowTeacher", "removeTeacher"].map((name) => [`gogo.${name}`, ["gogo.teachers.manage"]])),
  ...Object.fromEntries(["list", "get", "candidates", "memberRoles", "create", "update", "remove", "assign", "unassign"].map((name) => [`roles.${name}`, ["roles.manage"]])),
  ...Object.fromEntries(["start", "targets", "target", "roles"].map((name) => [`viewAs.${name}`, ["impersonate.view"]])),
};

/** Other keys that open the same function, left out of the role holding "every other key". */
const ALSO: Record<string, Permission[]> = { "assignments.adminList": ["assignments.review"], "assignments.staffList": ["assignments.review"] };

/** An account holding one custom role with exactly these keys, stored as given (not normalised). */
async function customRole(t: Test, email: string, keys: string[]) {
  const caller = await account(t, email, "Peran Khusus");
  await t.run(async (ctx) => {
    const roleId = await ctx.db.insert("roles", { name: email, description: "", permissions: keys, updatedAt: 1, updatedBy: "test" });
    await ctx.db.insert("roleAssignments", { ownerId: caller.id, roleId, assignedBy: "test", assignedAt: 1 });
  });
  return caller;
}

/** Public functions outside the matrix: open to anyone, or acting only on the caller's own data (covered in their own tests). */
const OPEN: Record<string, string> = {
  "auth.configuration": "public: whether Google sign-in is configured",
  "auth.viewer": "the signed-in account itself, or null",
  "dashboard.viewer": "the signed-in account's own access, or null",
  "memberOprec.status": "public: whether the member oprec is open, and its message (memberOprec.test.ts)",
  "members.profile": "own profile", "members.saveStep": "own profile, its first completion gated by the member oprec (memberOprec.test.ts)", "members.registerAsMember": "own profile, Member only (members.test.ts)",
  "members.updateProfile": "own completed profile, active members (members.test.ts)",
  "appreciations.mine": "own drafts and submissions", "appreciations.get": "own", "appreciations.create": "own",
  "appreciations.save": "own", "appreciations.submit": "own", "appreciations.removeDraft": "own",
  "assignments.generateUploadUrl": "own submission, active members", "assignments.attachFile": "own submission, active members",
  "assignments.removeFile": "own submission, active members", "assignments.submit": "own submission, active members",
  "bogorRun.issueRun": "public: an unsigned-in player gets a ticket too", "bogorRun.submitRun": "own run; refusals are returned as codes",
  "bogorRun.leaderboard": "public board",
  "cohorts.claimMine": "own: enrolments for the caller's verified email",
  "cohorts.myInvitation": "own: the caller's active enrolment by verified email",
  "cards.mine": "own card, active members", "cards.ensure": "own card, active members", "cards.reissue": "own card, active members",
  "cards.verify": "public: a scanned card, with more for its holder, staff and door helpers (cards.test.ts, gatherings.test.ts)",
  "photos.uploadUrl": "own photo, active members", "photos.set": "own photo, active members (photos.test.ts)", "photos.remove": "own photo, active members",
  "league.mine": "own team, or why the caller can't take part yet",
  "league.opensEarly": "public: whether this deployment opens the league before registration does (staging's LEAGUE_TEAMS_OPEN)",
  "league.teamsRegistered": "public: how many teams the season has, one number for the league home (league.test.ts)",
  "league.maintenance": "public: the maintenance switch (LEAGUE_MAINTENANCE, its start, end and wording) for the league pages' popup and notice",
  "league.join": "own membership by invite, participants (league.test.ts)", "league.leave": "own membership, participants",
  "league.handOver": "own team, its captain (league.test.ts)", "league.removeMember": "own team, its captain",
  "league.rotateInvite": "own team, its captain", "league.rename": "own team, its captain", "league.changeTrack": "own team, its captain",
  "league.register": "own team, its captain (league.test.ts)",
  "leagueSubmissions.current": "own team's draft and submitted work, every member (leagueSubmissions.test.ts)",
  "leagueSubmissions.save": "own team, its captain, once registered (leagueSubmissions.test.ts)",
  "leagueUploads.request": "own team, its captain, once registered (leagueUploads.test.ts)", "leagueUploads.confirm": "own team's upload, its captain (leagueUploads.test.ts)",
  "leagueDocuments.current": "own team's document statuses, every member; files only for their owner and the captain (leagueDocuments.test.ts)",
  "leagueDocuments.request": "own team's member, its captain (leagueDocuments.test.ts)", "leagueDocuments.confirm": "own team's upload, its captain (leagueDocuments.test.ts)",
  "leagueDocuments.remove": "own team's document that is not accepted, its captain, inside the window (leagueDocuments.test.ts)",
  "leagueDocuments.decide": "holders of league.documents.review, never on their own team (leagueDocuments.test.ts)",
  "leagueDocuments.acceptMember": "holders of league.documents.review, never for their own team (leagueReview.test.ts)",
  "leagueDocuments.download": "the document's member, their captain, or a holder of league.documents.review with a log line; during a view, as the viewed account, logged under the staff account (leagueDocuments.test.ts)",
  "leagueWithdrawals.current": "own team's withdrawal requests, every member; the statement only for who asked (leagueWithdrawals.test.ts)",
  "leagueWithdrawals.request": "a member of a locked team, or its captain for the team (leagueWithdrawals.test.ts)", "leagueWithdrawals.confirm": "the one uploading the statement (leagueWithdrawals.test.ts)",
  "leagueWithdrawals.cancel": "the one who asked (leagueWithdrawals.test.ts)", "leagueWithdrawals.download": "the one who asked, or a holder of league.withdrawals.review with a log line; during a view, as the viewed account, logged under the staff account (leagueWithdrawals.test.ts)",
  "leagueWithdrawals.decide": "holders of league.withdrawals.review, never on their own team's request (leagueWithdrawals.test.ts)",
  "leagueUploads.download": "the file's own team, or a holder of league.view with a log line; during a view, as the viewed account, logged under the staff account (leagueUploads.test.ts)",
  "leaguePayments.pay": "own team, its captain (leaguePayments.test.ts)", "leaguePayments.current": "own team's latest attempt, its captain only (leaguePayments.test.ts)",
  "leaguePayments.banks": "public: the virtual account banks the deployment's Ngonlenin API takes (leaguePayments.test.ts)",
  "leaguePayments.clock": "public: the server's time, for the payment step's countdown (leaguePayments.test.ts)",
  "techSupport.submit": "own request, active members (techSupport.test.ts)",
  "discord.mine": "own Discord link, during onboarding too", "discord.unlink": "own Discord link, any signed-in account (discord.test.ts)",
  "discord.retryJoin": "own Discord link, active accounts (discord.test.ts)",
  "viewAs.current": "the caller's own session's view, or null (viewAs.test.ts)", "viewAs.stop": "ends the caller's own session's view (viewAs.test.ts)",
};

beforeEach(() => {
  vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
  // The matrix checks roles, not Tech League's registration window (#455, league.test.ts), so team forming stays open.
  vi.stubEnv("LEAGUE_TEAMS_OPEN", "true");
});
afterEach(() => vi.unstubAllEnvs());

describe("access matrix", () => {
  it("covers every public function, so a new one has to be placed in the matrix or on the open list", () => {
    const found = readdirSync(__dirname).filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts")).flatMap((file) =>
      [...readFileSync(`${__dirname}/${file}`, "utf8").matchAll(/^export const (\w+) = (?:query|pagedQuery|mutation|action|endViewMutation|fileOpenAction)\(/gm)].map((match) => `${file.slice(0, -3)}.${match[1]}`));
    const placed = [...queries, ...mutations].map(([name]) => name).concat(Object.keys(OPEN));
    expect(found.filter((name) => !placed.includes(name)), "not in the matrix or OPEN").toEqual([]);
    expect(placed.filter((name) => !found.includes(name)), "listed but gone").toEqual([]);
  });


  it("keys every function it opens to staff and grant holders only (#699)", () => {
    const staffOnly = [OWNER, STAFF, APRESIASI, HANDLERS, GOGO, GOGO_TEACHERS];
    // Door helpers of one gathering use these too: they check `gatherings.manage` with `can`, beside the gathering's helpers.
    const perObject = ["gatherings.list", "gatherings.absent", "gatherings.checkIn"];
    const unkeyed = [...queries, ...mutations].filter(([name, , allowed]) => staffOnly.includes(allowed) && !perObject.includes(name) && !(name in KEYS));
    expect(unkeyed.map(([name]) => name)).toEqual([]);
  });

  it("names a catalog key for every staff function it lists, in that function's own source (#699)", () => {
    for (const [name, [key]] of Object.entries(KEYS)) {
      const [file, fn] = name.split(".");
      const source = readFileSync(`${__dirname}/${file}.ts`, "utf8");
      const start = source.search(new RegExp(`^export const ${fn} = (?:query|pagedQuery|mutation|action)\\(`, "m"));
      expect(start, name).toBeGreaterThanOrEqual(0);
      const end = source.indexOf("\nexport const ", start + 1);
      expect(source.slice(start, end < 0 ? undefined : end), name).toContain(`"${key}"`);
    }
  });

  it.each(queries)("%s answers only its roles", async (_name, fn, allowed, args) => {
    const { callers, ids } = await fixture();
    for (const role of ROLES) {
      const call = callers[role].query(fn, args(ids));
      if (allowed.includes(role)) await expect(call, role).resolves.not.toThrow();
      else await expect(call, role).rejects.toThrow(DENIED);
    }
  });

  const paged = ["gatherings.mine", "techSupport.mine", "gogo.teachers", "gogo.channels", "leaguePayments.staffPayments", "leagueSubmissions.staffSubmissions", "leagueWithdrawals.staffList"];
  it.each(queries.filter(([name]) => paged.includes(name)))("%s accepts only a full page or authorized legacy read", async (_, fn, allowed, args) => {
    const { callers, ids } = await fixture();
    for (const role of ROLES.filter((role) => !allowed.includes(role))) await expect(callers[role].query(fn, {}), role).rejects.toThrow(DENIED);
    const full = Object.entries(args(ids));
    for (const [key] of full) {
      const partial = Object.fromEntries(full.filter(([field]) => field !== key));
      await expect(callers.owner.query(fn, partial)).rejects.toThrow(/Filter halaman tidak lengkap/);
    }
    await expect(callers.owner.query(fn, { ...args(ids), page: "1" })).rejects.toThrow(/Validator error/);
    await expect(callers.owner.query(fn, { ...args(ids), legacy: true })).rejects.toThrow(/Validator error/);
    await callers.owner.mutation(api.viewAs.start, { target: { kind: "user", ownerId: ids.member }, reason: "Pemeriksaan tampilan" });
    for (const input of [{}, args(ids)]) {
      if (allowed === MEMBERS) expect(await callers.owner.query(fn, input)).toEqual(await callers.member.query(fn, input));
      else await expect(callers.owner.query(fn, input)).rejects.toThrow(DENIED);
    }
    await callers.owner.mutation(api.viewAs.stop, {});
  });

  it.each(mutations)("%s turns away every other role", async (_name, fn, allowed, args) => {
    const { callers, ids } = await fixture();
    for (const role of ROLES.filter((role) => !allowed.includes(role))) await expect(callers[role].mutation(fn, args(ids)), role).rejects.toThrow(DENIED);
    // The narrowest allowed role, so a guard that only admits staff fails here for graders and Apresiasi reviewers.
    await expect(callers[allowed[0]].mutation(fn, args(ids)), allowed[0]).resolves.not.toThrow();
  });
});

describe("permission keys (#699)", () => {
  const keyed = <T extends [string, ...unknown[]]>(rows: T[]) => rows.filter(([name]) => name in KEYS);

  it.each(keyed(queries))("%s answers a custom role with only its key, and refuses one with every other key", async (name, fn, _allowed, args) => {
    const { t, ids } = await fixture();
    const [key, ...extra] = KEYS[name];
    const only = await customRole(t, "only@example.com", normalizePermissions([key, ...extra]));
    const allBut = await customRole(t, "allbut@example.com", permissions.filter((permission) => permission !== key && !ALSO[name]?.includes(permission)));
    await expect(only.query(fn, args(ids)), "only").resolves.not.toThrow();
    await expect(allBut.query(fn, args(ids)), "all but").rejects.toThrow(DENIED);
  });

  it.each(keyed(mutations))("%s accepts a custom role with only its key, and refuses one with every other key", async (name, fn, _allowed, args) => {
    const { t, ids } = await fixture();
    const [key, ...extra] = KEYS[name];
    const only = await customRole(t, "only@example.com", normalizePermissions([key, ...extra]));
    const allBut = await customRole(t, "allbut@example.com", permissions.filter((permission) => permission !== key && !ALSO[name]?.includes(permission)));
    await expect(allBut.mutation(fn, args(ids)), "all but").rejects.toThrow(DENIED);
    await expect(only.mutation(fn, args(ids)), "only").resolves.not.toThrow();
  });
});

describe("no escalation (#699)", () => {
  const holdsOut = "tidak kamu pegang";

  it("gives a system role only with every key it carries", async () => {
    const t = setup();
    const target = await account(t, "target@example.com", "Target");
    const rolesOnly = await customRole(t, "roles@example.com", ["roles.manage"]);
    await expect(giveRole(t, rolesOnly, target.id, "appreciationReviewer")).rejects.toThrow(`${holdsOut}: “Tinjau apresiasi”`);
    await expect(target.query(api.appreciations.queue, { status: "submitted", paginationOpts: page })).rejects.toThrow(DENIED);
    const reviewer = await customRole(t, "reviewer@example.com", ["roles.manage", "appreciations.review"]);
    await giveRole(t, reviewer, target.id, "appreciationReviewer");
    await expect(target.query(api.appreciations.queue, { status: "submitted", paginationOpts: page })).resolves.toBeTruthy();
    // Admin brings keys the reviewer doesn't hold, so they can't make anyone an admin.
    await expect(giveRole(t, reviewer, target.id, "admin")).rejects.toThrow(holdsOut);
  });

  it("confirms a tag that brings a tag role only with that role's keys", async () => {
    const t = setup();
    const target = await account(t, "target@example.com", "Target");
    const manager = await customRole(t, "manager@example.com", normalizePermissions(["members.manage"]));
    await expect(manager.mutation(api.dashboard.setMemberType, { ownerId: target.id, memberType: "core", division: "Technical" }))
      .rejects.toThrow(`${holdsOut}: “Kelola antrean Tech Support”`);
    // A division without a tag role brings nothing, so it needs no more than members.manage.
    await manager.mutation(api.dashboard.setMemberType, { ownerId: target.id, memberType: "core", division: "Community & External" });
    const technical = await customRole(t, "technical@example.com", normalizePermissions(["members.manage", "techSupport.handle"]));
    await technical.mutation(api.dashboard.setMemberType, { ownerId: target.id, memberType: "core", division: "Technical" });
    await expect(target.query(api.techSupport.queue, { search: "", status: "open", page: 1, pageSize: 25 })).resolves.toBeTruthy();
    // Taking it away ends the tag role's keys too, so it also needs them.
    await expect(manager.mutation(api.dashboard.setMemberType, { ownerId: target.id, memberType: "member", division: "" })).rejects.toThrow(holdsOut);
  });

  it("leaves an account holding a protected key by any role to owners, active or not", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", "Pemilik");
    const holder = await customRole(t, "holder@example.com", ["roles.manage"]);
    const plain = await account(t, "plain@example.com", "Biasa");
    const manager = await customRole(t, "manager@example.com", normalizePermissions(["members.manage"]));
    await expect(manager.mutation(api.dashboard.setActive, { ownerId: holder.id, active: false })).rejects.toThrow("Hanya pemilik");
    await manager.mutation(api.dashboard.setActive, { ownerId: plain.id, active: false });
    await owner.mutation(api.dashboard.setActive, { ownerId: holder.id, active: false });
    await expect(manager.mutation(api.dashboard.setActive, { ownerId: holder.id, active: true })).rejects.toThrow("Hanya pemilik");
    await owner.mutation(api.dashboard.setActive, { ownerId: holder.id, active: true });
  });

  it("refuses a per-object grant to someone whose role already gives it", async () => {
    const { t, callers, ids } = await fixture();
    const doorkeeper = await customRole(t, "door@example.com", ["gatherings.manage"]);
    await expect(callers.admin.mutation(api.gatherings.setHelper, { id: ids.gathering, ownerId: doorkeeper.id, helper: true })).rejects.toThrow("lewat perannya");
    await callers.admin.mutation(api.gatherings.setHelper, { id: ids.gathering, ownerId: ids.member, helper: true });
  });
});

describe("what the dashboard offers (#700)", () => {
  it("gives the viewer its keys in catalog order and the names of its roles", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", "Pemilik");
    const holder = await customRole(t, "holder@example.com", ["league.view", "members.view", "retired.key"]);
    expect(await holder.query(api.dashboard.viewer, {})).toMatchObject({ permissions: ["members.view", "league.view"], roles: ["holder@example.com"] });
    expect(await owner.query(api.dashboard.viewer, {})).toMatchObject({ permissions, roles: [] });
    await owner.mutation(api.dashboard.setActive, { ownerId: holder.id, active: false });
    expect(await holder.query(api.dashboard.viewer, {})).toMatchObject({ permissions: [], roles: [] });
  });

  it("lists every task for a role that only reviews them", async () => {
    const { t } = await fixture();
    const reviewer = await customRole(t, "review@example.com", ["assignments.review"]);
    expect((await reviewer.query(api.assignments.adminList, { paginationOpts: page })).page.length).toBeGreaterThan(0);
    expect((await reviewer.query(api.assignments.staffList, { search: "", status: "all", page: 1, pageSize: 25 })).rows.length).toBeGreaterThan(0);
    // Creating and changing tasks stays with assignments.manage: the keyed tests above refuse every other key.
  });
});
