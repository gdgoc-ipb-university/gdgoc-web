/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { formatInviteCode, inviteCodePattern, leagueSeason, leagueTeamSize, teamCodePattern } from "../src/lib/league-team";
import { techLeague, techLeagueFees } from "../src/lib/tech-league";

const modules = import.meta.glob("./**/*.ts");
const hour = 3600000;

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return t; }
type Test = ReturnType<typeof setup>;
/**
 * An account with a verified Google email. By default it is an onboarded member with a participant profile (#458);
 * `member: false` leaves out the member profile and `participant: false` the participant profile.
 */
async function account(t: Test, email: string, { member = true, participant = true, deactivated = false } = {}) {
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name: email.split("@")[0], email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 7 * 24 * hour, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const fullName = `Nama ${email.split("@")[0]}`;
  if (member) await t.run((ctx) => ctx.db.insert("memberProfiles", {
    ownerId: user._id, fullName, campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: Date.now(), memberType: "member",
    completedAt: Date.now(), ...(deactivated ? { deactivatedAt: Date.now() } : {}),
  }));
  if (participant) await t.run((ctx) => ctx.db.insert("leagueParticipants", {
    ownerId: user._id, season: leagueSeason, fullName, institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer", completedAt: Date.now(), updatedAt: Date.now(),
  }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}
type Account = Awaited<ReturnType<typeof account>>;
const teamOf = async (caller: Account) => {
  const result = await caller.query(api.league.mine, {});
  if (!result.eligible || !result.team) throw new Error("no team");
  return result.team;
};
const profileValues = { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" } as const;
const rowsOf = (t: Test, teamId: Id<"leagueTeams">) => t.run((ctx) => ctx.db.query("leagueTeamMembers").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect());

// Teams form only while registration is open (#455), so every test runs on a fixed clock inside the window unless it moves it.
const at = (iso: string) => vi.setSystemTime(Date.parse(iso));
/** Every team on one page of the staff list (`leagueStaff.teams`, #684). */
const allTeams = { search: "", track: "all", standing: "all" as const, registration: "all" as const, page: 1, pageSize: 100 };
beforeEach(() => {
  vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2026-12-10T10:00:00+07:00");
});
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

async function world() {
  const t = setup();
  const captain = await account(t, "kapten@example.com");
  const teamId = await captain.mutation(api.league.create, { name: "  Tim   Hujan ", track: "software" });
  const { inviteCode } = await teamOf(captain);
  return { t, captain, teamId, code: inviteCode! };
}

describe("league teams", () => {
  it("creates a team with the creator as captain, a team code for staff and an invite code only the captain sees", async () => {
    const { t, captain, teamId, code } = await world();
    const team = await t.run((ctx) => ctx.db.get(teamId));
    expect(team).toMatchObject({ name: "Tim Hujan", track: "software", captainId: captain.id });
    expect(team!.code).toMatch(teamCodePattern);
    expect(code).toMatch(inviteCodePattern);
    expect(await teamOf(captain)).toMatchObject({ captain: true, standing: "forming", members: [{ name: "Nama kapten", captain: true, you: true }] });

    const member = await account(t, "anggota@example.com");
    expect(await member.query(api.league.invite, { code })).toMatchObject({ name: "Tim Hujan", captain: "Nama kapten", members: 1, full: false, joined: false });
    // A code typed in lower case with its dash opens the same team.
    await member.mutation(api.league.join, { code: formatInviteCode(code).toLowerCase() });
    expect(await teamOf(member)).toMatchObject({ captain: false, inviteCode: null, standing: "complete" });
    // Participants never receive the team code, which is for staff and judges only.
    for (const sent of [await teamOf(captain), await teamOf(member), await member.query(api.league.invite, { code })]) {
      expect(sent).not.toHaveProperty("code");
      expect(JSON.stringify(sent)).not.toContain(team!.code);
    }
    // Joining twice changes nothing.
    await member.mutation(api.league.join, { code });
    expect(await rowsOf(t, teamId)).toHaveLength(2);
  });

  it("takes participants, members or not, and refuses a guest, an account without a profile and a deactivated member", async () => {
    const { t, code } = await world();
    const fresh = await account(t, "baru@example.com", { member: false, participant: false });
    const outsider = await account(t, "luar@example.com", { member: false });
    const member = await account(t, "anggota@example.com");
    const off = await account(t, "nonaktif@example.com", { deactivated: true });
    const refused = (code: string) => ({ data: { code } });

    expect(await t.query(api.league.mine, {})).toEqual({ eligible: false, reason: "signedOut", openEarly: false });
    await expect(t.mutation(api.league.join, { code })).rejects.toMatchObject(refused("UNAUTHENTICATED"));
    await expect(t.mutation(api.league.saveProfile, profileValues)).rejects.toMatchObject(refused("UNAUTHENTICATED"));

    expect(await fresh.query(api.league.mine, {})).toEqual({ eligible: false, reason: "profile", openEarly: false, prefill: { fromMember: false, values: { fullName: "baru", campus: "", studyProgram: "" } }, teamName: null });
    for (const call of [fresh.mutation(api.league.create, { name: "Tim Lain", track: "uiux" }), fresh.mutation(api.league.join, { code }), fresh.query(api.league.invite, { code }), fresh.mutation(api.league.leave, {})]) {
      await expect(call).rejects.toMatchObject(refused("PROFILE"));
    }

    expect(await off.query(api.league.mine, {})).toEqual({ eligible: false, reason: "deactivated" });
    await expect(off.mutation(api.league.join, { code })).rejects.toMatchObject(refused("DEACTIVATED"));
    await expect(off.mutation(api.league.saveProfile, profileValues)).rejects.toMatchObject(refused("DEACTIVATED"));

    await outsider.mutation(api.league.join, { code });
    await member.mutation(api.league.join, { code });
    expect(await teamOf(outsider)).toMatchObject({ members: [{ name: "Nama kapten" }, { name: "Nama luar", you: true }, { name: "Nama anggota" }] });
    expect(await outsider.query(api.league.mine, {})).toMatchObject({ eligible: true, member: false, profile: { fullName: "Nama luar", institutionKind: "campus" } });
    expect(await member.query(api.league.mine, {})).toMatchObject({ eligible: true, member: true });
  });

  it("saves a participant profile from the minute registration opens, without making the account a member", async () => {
    at("2026-12-07T14:00:00+07:00");
    const t = setup();
    const fresh = await account(t, "baru@example.com", { member: false, participant: false });
    await expect(fresh.mutation(api.league.saveProfile, { fullName: " ", institutionKind: "school", campus: "", studyProgram: "IPA" }))
      .rejects.toMatchObject({ data: { code: "VALIDATION", fields: { fullName: expect.any(String), campus: expect.stringMatching(/sekolah/) } } });
    await fresh.mutation(api.league.saveProfile, { fullName: "  Rania   Putri ", institutionKind: "school", campus: "SMAN 1 Bogor", studyProgram: "IPA" });
    const profile = { fullName: "Rania Putri", institutionKind: "school", campus: "SMAN 1 Bogor", studyProgram: "IPA" } as const;
    expect(await fresh.query(api.league.mine, {})).toMatchObject({ eligible: true, member: false, profile, team: null });
    await fresh.mutation(api.league.create, { name: "Tim Baru", track: "uiux" });
    const [saved] = await t.run((ctx) => ctx.db.query("leagueParticipants").collect());
    expect(saved).toMatchObject({ ...profile, ownerId: fresh.id, season: leagueSeason, completedAt: Date.parse("2026-12-07T14:00:00+07:00") });
    // Editing keeps when it was completed.
    at("2026-12-08T09:00:00+07:00");
    await fresh.mutation(api.league.saveProfile, { ...profile, studyProgram: "IPS" });
    expect(await t.run((ctx) => ctx.db.get(saved._id))).toMatchObject({ studyProgram: "IPS", completedAt: saved.completedAt, updatedAt: Date.parse("2026-12-08T09:00:00+07:00") });
    // Nothing a member has: no member profile (so no roster entry or member count), no member card, no Discord link.
    for (const table of ["memberProfiles", "memberCards", "discordLinks"] as const) expect(await t.run((ctx) => ctx.db.query(table).collect())).toEqual([]);
  });

  it("prefills a member's form from their member profile, and confirming it leaves the member profile as it was", async () => {
    const { t, captain, teamId, code } = await world();
    const member = await account(t, "anggota@example.com", { participant: false });
    const memberProfile = () => t.run((ctx) => ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", member.id)).unique());
    const before = await memberProfile();
    await expect(member.mutation(api.league.join, { code })).rejects.toMatchObject({ data: { code: "PROFILE" } });
    const prefill = { fullName: "Nama anggota", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" } as const;
    expect(await member.query(api.league.mine, {})).toEqual({ eligible: false, reason: "profile", openEarly: false, prefill: { fromMember: true, values: prefill }, teamName: null });
    await member.mutation(api.league.saveProfile, { ...prefill, fullName: "Anggota Lengkap" });
    expect(await memberProfile()).toEqual(before);
    await member.mutation(api.league.join, { code });
    expect(await teamOf(captain)).toMatchObject({ members: [{ name: "Nama kapten" }, { name: "Anggota Lengkap" }] });

    // A member already in a team keeps their place and is named from the member profile until they confirm theirs.
    const earlier = await account(t, "lama@example.com", { participant: false });
    await t.run((ctx) => ctx.db.insert("leagueTeamMembers", { teamId, season: leagueSeason, ownerId: earlier.id, joinedAt: Date.now() }));
    expect(await earlier.query(api.league.mine, {})).toMatchObject({ eligible: false, reason: "profile", teamName: "Tim Hujan" });
    expect((await teamOf(captain)).members.map((row) => row.name)).toEqual(["Nama kapten", "Anggota Lengkap", "Nama lama"]);
  });

  it("keeps a member in one team per season and team names unique", async () => {
    const { t, code } = await world();
    const other = await account(t, "lain@example.com");
    await expect(other.mutation(api.league.create, { name: "tim hujan", track: "business" })).rejects.toThrow("sudah dipakai");
    await other.mutation(api.league.create, { name: "Tim Lain", track: "business" });
    await expect(other.mutation(api.league.join, { code })).rejects.toThrow("sudah punya tim");
    await expect(other.mutation(api.league.create, { name: "Tim Ketiga", track: "business" })).rejects.toThrow("sudah punya tim");
    expect(await other.query(api.league.invite, { code })).toMatchObject({ otherTeam: "Tim Lain", joined: false });
  });

  it(`stops at ${leagueTeamSize.max} members, and two joins racing for the last place cannot both get in`, async () => {
    const { t, teamId, code } = await world();
    for (let i = 1; i < leagueTeamSize.max - 1; i++) await (await account(t, `a${i}@example.com`)).mutation(api.league.join, { code });
    expect(await rowsOf(t, teamId)).toHaveLength(leagueTeamSize.max - 1);
    const [first, second] = [await account(t, "cepat@example.com"), await account(t, "lambat@example.com")];
    const results = await Promise.allSettled([first.mutation(api.league.join, { code }), second.mutation(api.league.join, { code })]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(String((results.find((result) => result.status === "rejected") as PromiseRejectedResult).reason)).toContain("sudah penuh");
    expect(await rowsOf(t, teamId)).toHaveLength(leagueTeamSize.max);
    expect(await (await account(t, "telat@example.com")).query(api.league.invite, { code })).toMatchObject({ full: true });
  });

  it("refuses an old or wrong invite code once the captain replaces it, and takes the new one in a link", async () => {
    const { t, captain, code } = await world();
    const fresh = await captain.mutation(api.league.rotateInvite, {});
    expect(fresh).not.toBe(code);
    const member = await account(t, "anggota@example.com");
    expect(await member.query(api.league.invite, { code })).toBeNull();
    expect(await member.query(api.league.invite, { code: "not a code" })).toBeNull();
    expect(await member.query(api.league.invite, { code: "abcdefghijABCDEFGHIJ_-" })).toBeNull();
    await expect(member.mutation(api.league.join, { code })).rejects.toThrow("tidak berlaku");
    await member.mutation(api.league.join, { code: `https://league.gdgocipb.com/daftar?undangan=${fresh}` });
    await expect(member.mutation(api.league.rotateInvite, {})).rejects.toThrow("Hanya kapten");
  });

  it("replaces the invite code with one that no other team holds", async () => {
    const { t, code } = await world();
    const other = await account(t, "lain@example.com");
    await other.mutation(api.league.create, { name: "Tim Lain", track: "uiux" });
    // The first draw repeats the other team's code, so the rotation draws again.
    const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
    const draws = [code, "ABCD2345"];
    const random = vi.spyOn(crypto, "getRandomValues").mockImplementation(((array: Uint8Array) => {
      array.set([...draws.shift()!].map((char) => alphabet.indexOf(char)));
      return array;
    }) as typeof crypto.getRandomValues);
    expect(await other.mutation(api.league.rotateInvite, {})).toBe("ABCD2345");
    expect(random).toHaveBeenCalledTimes(2);
    random.mockRestore();
  });

  it("gives teams from before invite codes a fresh one once, and their old links stop working", async () => {
    const { t, captain, teamId } = await world();
    const old = "abcdefghijABCDEFGHIJ_-";
    await t.run((ctx) => ctx.db.patch(teamId, { inviteToken: old }));
    // Between the release and the migration, the captain has no code to share, and the old link opens nothing.
    expect(await teamOf(captain)).toMatchObject({ captain: true, inviteCode: null });
    const member = await account(t, "anggota@example.com");
    expect(await member.query(api.league.invite, { code: `https://league.gdgocipb.com/daftar?undangan=${old}` })).toBeNull();
    // A captain who makes a code in that gap keeps it.
    const early = await account(t, "awal@example.com");
    const earlyId = await early.mutation(api.league.create, { name: "Tim Awal", track: "uiux" });
    await t.run((ctx) => ctx.db.patch(earlyId, { inviteToken: "zyxwvutsrqZYXWVUTSRQ-_" }));
    const made = await early.mutation(api.league.rotateInvite, {});

    expect(await t.mutation(internal.league.assignInviteCodes, {})).toEqual({ assigned: 1, unchanged: 1 });
    const codes = await t.run(async (ctx) => (await ctx.db.query("leagueTeams").collect()).map((team) => team.inviteToken));
    for (const code of codes) expect(code).toMatch(inviteCodePattern);
    expect(new Set(codes).size).toBe(2);
    expect(codes).toContain(made);
    expect(await t.mutation(internal.league.assignInviteCodes, {})).toEqual({ assigned: 0, unchanged: 2 });
    expect(await t.run(async (ctx) => (await ctx.db.query("leagueTeams").collect()).map((team) => team.inviteToken))).toEqual(codes);

    const { inviteCode } = await teamOf(captain);
    expect(codes).toContain(inviteCode);
    await member.mutation(api.league.join, { code: inviteCode! });
    expect(await rowsOf(t, teamId)).toHaveLength(2);
  });

  it("lets only the captain hand over, remove, rename and change the track, and locks the track after a submission", async () => {
    const { t, captain, teamId, code } = await world();
    const member = await account(t, "anggota@example.com");
    const third = await account(t, "ketiga@example.com");
    for (const caller of [member, third]) await caller.mutation(api.league.join, { code });
    const rows = await rowsOf(t, teamId);
    const rowOf = (id: string) => rows.find((row) => row.ownerId === id)!._id;

    await expect(member.mutation(api.league.rename, { name: "Bukan Kapten" })).rejects.toThrow("Hanya kapten");
    await expect(member.mutation(api.league.removeMember, { memberId: rowOf(third.id) })).rejects.toThrow("Hanya kapten");
    await expect(member.mutation(api.league.changeTrack, { track: "uiux" })).rejects.toThrow("Hanya kapten");
    await expect(member.mutation(api.league.handOver, { memberId: rowOf(member.id) })).rejects.toThrow("Hanya kapten");
    await expect(captain.mutation(api.league.handOver, { memberId: rowOf(captain.id) })).rejects.toThrow("anggota lain");

    await captain.mutation(api.league.rename, { name: "Tim Pelangi" });
    await captain.mutation(api.league.changeTrack, { track: "uiux" });
    const before = await t.run((ctx) => ctx.db.get(teamId));
    expect(before).toMatchObject({ name: "Tim Pelangi", track: "uiux" });
    await captain.mutation(api.league.removeMember, { memberId: rowOf(third.id) });
    expect(await third.query(api.league.mine, {})).toMatchObject({ eligible: true, openEarly: false, team: null });

    // Removing a member replaced the invite code (#672); handing over passes the new one on.
    const { inviteCode: replaced } = await teamOf(captain);
    await captain.mutation(api.league.handOver, { memberId: rowOf(member.id) });
    expect(await teamOf(member)).toMatchObject({ captain: true, inviteCode: replaced });
    expect(await teamOf(captain)).toMatchObject({ captain: false, inviteCode: null });

    await t.run((ctx) => ctx.db.patch(teamId, { submittedAt: Date.now() }));
    await expect(member.mutation(api.league.changeTrack, { track: "business" })).rejects.toThrow("setelah timmu mengumpulkan");
    expect((await t.run((ctx) => ctx.db.get(teamId)))!.code).toBe(before!.code);
  });

  it("passes captaincy to the earliest member when the captain leaves, and deletes the team when the last one goes", async () => {
    const { t, captain, teamId, code } = await world();
    const second = await account(t, "kedua@example.com");
    const third = await account(t, "ketiga@example.com");
    await second.mutation(api.league.join, { code });
    await third.mutation(api.league.join, { code });
    await captain.mutation(api.league.leave, {});
    expect(await t.run((ctx) => ctx.db.get(teamId))).toMatchObject({ captainId: second.id });
    await third.mutation(api.league.leave, {});
    await second.mutation(api.league.leave, {});
    expect(await t.run((ctx) => ctx.db.get(teamId))).toBeNull();
    expect(await rowsOf(t, teamId)).toHaveLength(0);
    await expect(second.mutation(api.league.leave, {})).rejects.toThrow("belum punya tim");
  });

  it("shows staff every team with members by name and only the captain's email", async () => {
    const { t, captain, code } = await world();
    const owner = await account(t, "owner@example.com");
    const member = await account(t, "anggota@example.com");
    await member.mutation(api.league.join, { code });
    const [team] = (await owner.query(api.leagueStaff.teams, allTeams)).rows;
    expect(team).toMatchObject({
      name: "Tim Hujan", standing: "complete", registration: "none",
      captain: { name: "Nama kapten", email: "kapten@example.com" },
      members: [{ ownerId: captain.id, name: "Nama kapten", captain: true }, { ownerId: member.id, name: "Nama anggota", captain: false }],
    });
    expect(JSON.stringify(team)).not.toContain("anggota@example.com");
  });

  it("imports registrations by the captain's email, keeps payment without a column, and returns unmatched emails", async () => {
    const { t, teamId } = await world();
    const owner = await account(t, "owner@example.com");
    expect(await owner.mutation(api.league.importRegistrations, { rows: [{ email: " Kapten@Example.com ", paid: false }, { email: "orang@example.com", paid: true }] }))
      .toEqual({ registered: 1, updated: 0, unchanged: 0, unmatched: ["orang@example.com"] });
    expect((await t.run((ctx) => ctx.db.get(teamId)))!.registration).toMatchObject({ paid: false, importedBy: owner.id });
    expect(await owner.mutation(api.league.importRegistrations, { rows: [{ email: "kapten@example.com" }] })).toMatchObject({ unchanged: 1 });
    expect(await owner.mutation(api.league.importRegistrations, { rows: [{ email: "kapten@example.com", paid: true }] })).toMatchObject({ updated: 1 });
    expect((await owner.query(api.leagueStaff.teams, allTeams)).rows[0].registration).toBe("paid");
  });

  it("takes a deleted member out of their team: a deleted captain's team gets a new captain, a registered empty team is flagged", async () => {
    const { t, captain, teamId, code } = await world();
    const owner = await account(t, "owner@example.com");
    const member = await account(t, "anggota@example.com");
    await member.mutation(api.league.join, { code });
    expect(await owner.mutation(api.dashboard.deleteAccount, { ownerId: captain.id, confirmName: "Nama kapten" })).toMatchObject({ leagueTeams: 1, leagueParticipants: 1 });
    expect(await t.run((ctx) => ctx.db.query("leagueParticipants").withIndex("by_owner", (q) => q.eq("ownerId", captain.id)).collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.get(teamId))).toMatchObject({ captainId: member.id });
    expect(await rowsOf(t, teamId)).toHaveLength(1);

    await owner.mutation(api.league.importRegistrations, { rows: [{ email: "anggota@example.com", paid: true }] });
    await owner.mutation(api.dashboard.deleteAccount, { ownerId: member.id, confirmName: "Nama anggota" });
    const [flagged] = (await owner.query(api.leagueStaff.teams, allTeams)).rows;
    expect(flagged).toMatchObject({ captain: null, members: [], standing: "flagged", registration: "paid" });

    // Whoever joins a flagged team with its link becomes its captain.
    const back = await account(t, "kembali@example.com");
    await back.mutation(api.league.join, { code });
    expect(await teamOf(back)).toMatchObject({ captain: true, standing: "forming" });

    // An unregistered team whose last member is deleted goes.
    const solo = await account(t, "sendiri@example.com");
    const soloTeam = await solo.mutation(api.league.create, { name: "Tim Sendiri", track: "business" });
    await owner.mutation(api.dashboard.deleteAccount, { ownerId: solo.id, confirmName: "Nama sendiri" });
    expect(await t.run((ctx) => ctx.db.get(soloTeam))).toBeNull();
  });
});

describe("a captain removes a member (#672)", () => {
  /** A captain with two teammates, all with participant profiles. */
  async function three() {
    const { t, captain, teamId, code } = await world();
    const [member, third] = [await account(t, "anggota@example.com"), await account(t, "ketiga@example.com")];
    for (const caller of [member, third]) await caller.mutation(api.league.join, { code });
    const rowOf = async (id: string) => (await rowsOf(t, teamId)).find((row) => row.ownerId === id)!._id;
    return { t, captain, member, third, teamId, code, rowOf };
  }
  const participantOf = (t: Test, ownerId: string) => t.run((ctx) => ctx.db.query("leagueParticipants").withIndex("by_owner", (q) => q.eq("ownerId", ownerId).eq("season", leagueSeason)).unique());

  it("takes the member out before Daftar, replaces the invite code, and tells the member who removed them", async () => {
    const { t, captain, third, teamId, code, rowOf } = await three();
    await captain.mutation(api.league.removeMember, { memberId: await rowOf(third.id) });

    expect((await rowsOf(t, teamId)).map((row) => row.ownerId)).not.toContain(third.id);
    expect(await teamOf(captain)).toMatchObject({ members: [{ name: "Nama kapten" }, { name: "Nama anggota" }] });
    expect(await third.query(api.league.mine, {})).toMatchObject({ eligible: true, team: null, removal: { teamName: "Tim Hujan", captainName: "Nama kapten", at: Date.now() } });
    // The code they joined with no longer opens the team, so the removal is not one click from undone.
    const { inviteCode } = await teamOf(captain);
    expect(inviteCode).toMatch(inviteCodePattern);
    expect(inviteCode).not.toBe(code);
    expect(await third.query(api.league.invite, { code })).toBeNull();
    await expect(third.mutation(api.league.join, { code })).rejects.toThrow("tidak berlaku");
  });

  it("lets the removed member form a team or join one while registration is open, and the note goes once they do", async () => {
    const { t, captain, member, third, rowOf } = await three();
    await captain.mutation(api.league.removeMember, { memberId: await rowOf(third.id) });
    await captain.mutation(api.league.removeMember, { memberId: await rowOf(member.id) });

    await third.mutation(api.league.create, { name: "Tim Baru", track: "uiux" });
    expect(await third.query(api.league.mine, {})).toMatchObject({ removal: null, team: { name: "Tim Baru", captain: true } });
    expect(await participantOf(t, third.id)).not.toHaveProperty("removal");
    // The captain may still invite someone back, with the new code.
    await member.mutation(api.league.join, { code: (await teamOf(captain)).inviteCode! });
    expect(await member.query(api.league.mine, {})).toMatchObject({ removal: null, team: { name: "Tim Hujan" } });
    expect(await participantOf(t, member.id)).not.toHaveProperty("removal");
  });

  it("refuses once the team is registered, where the captain asks the committee instead (D28), and changes nothing", async () => {
    const { t, captain, third, teamId, code, rowOf } = await three();
    await captain.mutation(api.league.register, { accepted: true });
    const refused = captain.mutation(api.league.removeMember, { memberId: await rowOf(third.id) });
    await expect(refused).rejects.toMatchObject({ data: { code: "LOCKED", message: expect.stringContaining("surat pernyataan yang dikonfirmasi panitia") } });
    expect(await rowsOf(t, teamId)).toHaveLength(3);
    expect(await teamOf(captain)).toMatchObject({ inviteCode: code });
    expect(await participantOf(t, third.id)).not.toHaveProperty("removal");

    // A team that staff imported as paid is registered too.
    await t.run((ctx) => ctx.db.patch(teamId, { registrationLock: undefined, registration: { paid: true, importedAt: Date.now(), importedBy: captain.id } }));
    await expect(captain.mutation(api.league.removeMember, { memberId: await rowOf(third.id) })).rejects.toMatchObject({ data: { code: "LOCKED" } });
  });

  it("is the captain's alone, and no one can remove the captain", async () => {
    const { t, captain, member, third, teamId, rowOf } = await three();
    const other = await account(t, "lain@example.com");
    await other.mutation(api.league.create, { name: "Tim Lain", track: "business" });
    const otherRow = (await t.run((ctx) => ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", other.id).eq("season", leagueSeason)).first()))!._id;

    for (const target of [third.id, captain.id]) {
      await expect(member.mutation(api.league.removeMember, { memberId: await rowOf(target) })).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    }
    await expect(captain.mutation(api.league.removeMember, { memberId: await rowOf(captain.id) })).rejects.toThrow("Pilih anggota lain");
    await expect(captain.mutation(api.league.removeMember, { memberId: otherRow })).rejects.toMatchObject({ data: { code: "NOT_FOUND" } });
    await expect(other.mutation(api.league.removeMember, { memberId: await rowOf(captain.id) })).rejects.toMatchObject({ data: { code: "NOT_FOUND" } });
    expect(await rowsOf(t, teamId)).toHaveLength(3);
    expect(await t.run((ctx) => ctx.db.get(teamId))).toMatchObject({ captainId: captain.id });
  });
});

describe("league team registration window", () => {
  const closed = (message: RegExp) => ({ data: { code: "CLOSED", message: expect.stringMatching(message) } });

  it("refuses to form or join a team before registration opens at 14.00 WIB on 7 December", async () => {
    const { t, code } = await world();
    const early = await account(t, "awal@example.com");
    at("2026-12-07T13:59:59+07:00");
    await expect(early.mutation(api.league.create, { name: "Tim Awal", track: "uiux" })).rejects.toMatchObject(closed(/dibuka/));
    await expect(early.mutation(api.league.join, { code })).rejects.toMatchObject(closed(/dibuka/));
    expect(await early.query(api.league.mine, {})).toMatchObject({ eligible: true, openEarly: false, team: null });
    at("2026-12-07T14:00:00+07:00");
    await early.mutation(api.league.join, { code });
    expect(await teamOf(early)).toMatchObject({ name: "Tim Hujan", standing: "complete" });
  });

  it("refuses to save a participant profile before registration opens at 14.00 WIB, except where staging opens it early", async () => {
    const t = setup();
    const early = await account(t, "awal@example.com", { participant: false });
    at("2026-12-07T13:59:59+07:00");
    const refusal = { data: { code: "PROFILE_CLOSED", message: "Pendaftaran Tech League dibuka Senin, 7 Desember 2026, 14.00 WIB. Profil peserta bisa diisi mulai saat itu." } };
    await expect(early.mutation(api.league.saveProfile, profileValues)).rejects.toMatchObject(refusal);
    expect(await t.query(api.league.opensEarly, {})).toBe(false);
    expect(await early.query(api.league.mine, {})).toMatchObject({ eligible: false, reason: "profile", openEarly: false });
    vi.stubEnv("LEAGUE_TEAMS_OPEN", "true");
    expect(await t.query(api.league.opensEarly, {})).toBe(true);
    expect(await t.query(api.league.mine, {})).toEqual({ eligible: false, reason: "signedOut", openEarly: true });
    await early.mutation(api.league.saveProfile, profileValues);
    expect(await early.query(api.league.mine, {})).toMatchObject({ eligible: true, openEarly: true });
    vi.unstubAllEnvs();
    // At 14.00.00 anyone can.
    const later = await account(t, "nanti@example.com", { participant: false });
    await expect(later.mutation(api.league.saveProfile, profileValues)).rejects.toMatchObject(refusal);
    at("2026-12-07T14:00:00+07:00");
    await later.mutation(api.league.saveProfile, profileValues);
    expect(await later.query(api.league.mine, {})).toMatchObject({ eligible: true, team: null });
  });

  it("refuses to form or join a team once registration closes at the end of 4 January, WIB", async () => {
    at("2027-01-04T23:00:00+07:00");
    const { t, code } = await world();
    const late = await account(t, "telat@example.com");
    at("2027-01-05T00:00:00+07:00");
    await expect(late.mutation(api.league.create, { name: "Tim Telat", track: "business" })).rejects.toMatchObject(closed(/ditutup/));
    await expect(late.mutation(api.league.join, { code })).rejects.toMatchObject(closed(/ditutup/));
    expect(await late.query(api.league.mine, {})).toMatchObject({ eligible: true, openEarly: false, team: null });
  });

  it("refuses to form, join or register a team while LEAGUE_MAINTENANCE pauses registration", async () => {
    at("2026-12-10T12:00:00+07:00");
    const { t, code } = await world();
    const late = await account(t, "telat@example.com");
    vi.stubEnv("LEAGUE_MAINTENANCE", "registration");
    const paused = { data: { code: "MAINTENANCE", message: "Pendaftaran tim Tech League sedang dalam pemeliharaan. Coba lagi nanti." } };
    await expect(late.mutation(api.league.create, { name: "Tim Jeda", track: "business" })).rejects.toMatchObject(paused);
    await expect(late.mutation(api.league.join, { code })).rejects.toMatchObject(paused);
    await expect(late.mutation(api.league.saveProfile, profileValues)).rejects.toMatchObject(paused);
    vi.stubEnv("LEAGUE_MAINTENANCE", "payment");
    await late.mutation(api.league.join, { code });
  });

  it("keeps teams that exist manageable while registration is closed", async () => {
    at("2027-01-04T12:00:00+07:00");
    const { t, captain, teamId, code } = await world();
    const [member, third] = [await account(t, "anggota@example.com"), await account(t, "ketiga@example.com")];
    for (const caller of [member, third]) await caller.mutation(api.league.join, { code });
    const rowOf = async (id: string) => (await rowsOf(t, teamId)).find((row) => row.ownerId === id)!._id;
    at("2027-01-08T12:00:00+07:00");

    await captain.mutation(api.league.rename, { name: "Tim Pelangi" });
    await captain.mutation(api.league.changeTrack, { track: "uiux" });
    expect(await captain.mutation(api.league.rotateInvite, {})).not.toBe(code);
    await captain.mutation(api.league.removeMember, { memberId: await rowOf(third.id) });
    await captain.mutation(api.league.handOver, { memberId: await rowOf(member.id) });
    expect(await teamOf(member)).toMatchObject({ name: "Tim Pelangi", track: "uiux", captain: true, members: [{ name: "Nama kapten" }, { name: "Nama anggota" }] });
    await captain.mutation(api.league.leave, {});
    expect(await teamOf(member)).toMatchObject({ captain: true, members: [{ name: "Nama anggota" }] });
    // Someone who left cannot come back, since that is joining.
    const { inviteCode } = await teamOf(member);
    await expect(captain.mutation(api.league.join, { code: inviteCode! })).rejects.toMatchObject({ data: { code: "CLOSED" } });
  });

  it("opens team forming early where the deployment sets LEAGUE_TEAMS_OPEN to true, and only that value", async () => {
    at("2026-11-29T12:00:00+07:00");
    const t = setup();
    const captain = await account(t, "kapten@example.com");
    vi.stubEnv("LEAGUE_TEAMS_OPEN", "1");
    await expect(captain.mutation(api.league.create, { name: "Tim Uji", track: "software" })).rejects.toMatchObject({ data: { code: "CLOSED" } });
    expect(await captain.query(api.league.mine, {})).toMatchObject({ openEarly: false });

    vi.stubEnv("LEAGUE_TEAMS_OPEN", "true");
    await captain.mutation(api.league.create, { name: "Tim Uji", track: "software" });
    const team = await teamOf(captain);
    const member = await account(t, "anggota@example.com");
    await member.mutation(api.league.join, { code: team.inviteCode! });
    expect(await captain.query(api.league.mine, {})).toMatchObject({ openEarly: true, team: { members: [{ name: "Nama kapten" }, { name: "Nama anggota" }] } });
  });
});

describe("league registration, Daftar (#459)", () => {
  const wib = (iso: string) => Date.parse(iso);
  const payByOn = (day: string) => wib(`${day}T23:59:59.999+07:00`);
  /** Moves the payment settings in `techLeagueFees`, as an edit there and a deploy would; put back after each test. */
  const planned = { ...techLeagueFees.payment };
  const payment = (values: Partial<typeof planned>) => Object.assign(techLeagueFees.payment, values);
  afterEach(() => { payment(planned); });
  /** A captain and a teammate, both with participant profiles, in a team formed at `iso`. */
  async function team(iso: string) {
    at(iso);
    const t = setup();
    const captain = await account(t, "kapten@example.com");
    const teamId = await captain.mutation(api.league.create, { name: "Tim Hujan", track: "software" });
    const member = await account(t, "anggota@example.com");
    await member.mutation(api.league.join, { code: (await teamOf(captain)).inviteCode! });
    return { t, captain, member, teamId };
  }

  it("locks the early wave on 7 December at its price, Rp69.000, and stores the deadline, three WIB days counting that day", async () => {
    const { t, captain, member, teamId } = await team("2026-12-07T14:30:00+07:00");
    const lock = { wave: "early", price: 69000, payBy: payByOn("2026-12-09"), lockedAt: Date.now() };
    expect(await captain.mutation(api.league.register, { accepted: true })).toEqual(lock);
    const stored = (await t.run((ctx) => ctx.db.get(teamId)))!.registrationLock;
    expect(stored).toMatchObject({ wave: "early", price: 69000, payBy: payByOn("2026-12-09"), lockedAt: Date.now(), lockedBy: captain.id, termsAcceptedAt: Date.now() });
    expect(await teamOf(member)).toMatchObject({ lock, registration: null, members: [{ profile: true }, { profile: true }] });
    const owner = await account(t, "owner@example.com");
    expect((await owner.query(api.leagueStaff.teams, allTeams)).rows[0].lock).toMatchObject(lock);
  });

  it("asks the captain to accept their category's guidebook too once its link is set, and keeps whether it was part of it", async () => {
    const { t, captain, teamId } = await team("2026-12-07T15:00:00+07:00");
    const books = { ...techLeague.guidebooks };
    try {
      Object.assign(techLeague.guidebooks, { general: null, software: null, uiux: null, business: null });
      await expect(captain.mutation(api.league.register, { accepted: false })).rejects.toMatchObject({ data: { code: "VALIDATION", message: expect.not.stringMatching(/guidebook/) } });
      // Another category's guidebook is not this Software Development team's (#512).
      Object.assign(techLeague.guidebooks, { uiux: "https://example.com/uiux.pdf" });
      await expect(captain.mutation(api.league.register, { accepted: false })).rejects.toMatchObject({ data: { code: "VALIDATION", message: expect.not.stringMatching(/guidebook/) } });
      Object.assign(techLeague.guidebooks, { software: "https://example.com/software.pdf" });
      await expect(captain.mutation(api.league.register, { accepted: false })).rejects.toMatchObject({ data: { code: "VALIDATION", message: expect.stringMatching(/guidebook/) } });
      await captain.mutation(api.league.register, { accepted: true });
    } finally {
      Object.assign(techLeague.guidebooks, books);
    }
    expect(await t.run((ctx) => ctx.db.get(teamId))).toMatchObject({ registrationLock: { guidebookAccepted: true } });
    const owner = await account(t, "owner@example.com");
    expect((await owner.query(api.leagueStaff.teams, allTeams)).rows[0].lock).toMatchObject({ guidebookAccepted: true });
    // A lock from before this was kept reads as unknown.
    await t.run(async (ctx) => {
      const older = { ...(await ctx.db.get(teamId))!.registrationLock! };
      delete older.guidebookAccepted;
      await ctx.db.patch(teamId, { registrationLock: older });
    });
    expect((await owner.query(api.leagueStaff.teams, allTeams)).rows[0].lock).toMatchObject({ guidebookAccepted: null });
  });

  it.each([
    ["2026-12-09T23:59:59+07:00", "early", 69000, "2026-12-11"],
    ["2026-12-10T10:00:00+07:00", "regular", 79000, "2026-12-12"],
    ["2027-01-04T23:59:59+07:00", "regular", 79000, "2027-01-06"],
  ])("at %s WIB locks the %s wave at %i, to pay by the end of %s", async (iso, wave, price, day) => {
    const { captain } = await team(iso);
    expect(await captain.mutation(api.league.register, { accepted: true })).toMatchObject({ wave, price, payBy: payByOn(day) });
  });

  it("waits in the break between waves, from 00.00 to 10.00 WIB on 10 December, naming the opening (#825)", async () => {
    const { t, captain, member, teamId } = await team("2026-12-09T20:00:00+07:00");
    const message = "Gelombang awal sudah ditutup. Registrasi reguler dibuka Kamis, 10 Desember 2026, pukul 10.00 WIB.";
    for (const iso of ["2026-12-10T00:00:00+07:00", "2026-12-10T09:59:59+07:00"]) {
      at(iso);
      await expect(captain.mutation(api.league.register, { accepted: true })).rejects.toMatchObject({ data: { code: "CLOSED", message } });
    }
    // Forming, joining and profiles carry on in the break; only Daftar waits.
    const other = await account(t, "lain@example.com");
    await other.mutation(api.league.create, { name: "Tim Lain", track: "uiux" });
    await member.mutation(api.league.saveProfile, profileValues);
    expect(await t.run((ctx) => ctx.db.get(teamId))).not.toHaveProperty("registrationLock");
    at("2026-12-10T10:00:00+07:00");
    expect(await captain.mutation(api.league.register, { accepted: true })).toEqual({ wave: "regular", price: 79000, payBy: payByOn("2026-12-12"), lockedAt: Date.now() });
  });

  it("keeps an early lock's price and deadline through the break (#825)", async () => {
    const { captain, member } = await team("2026-12-09T23:00:00+07:00");
    const first = await captain.mutation(api.league.register, { accepted: true });
    expect(first).toMatchObject({ wave: "early", price: 69000, payBy: payByOn("2026-12-11") });
    for (const iso of ["2026-12-10T00:00:00+07:00", "2026-12-10T10:00:00+07:00", "2026-12-11T23:59:59+07:00"]) {
      at(iso);
      expect(await captain.mutation(api.league.register, { accepted: true })).toEqual(first);
      expect((await teamOf(member)).lock).toEqual(first);
    }
  });

  it("keeps 12 December for a team that registered before payment opened, which has no deadline stored", async () => {
    const { t, captain, member, teamId } = await team("2026-12-07T14:30:00+07:00");
    const first = await captain.mutation(api.league.register, { accepted: true });
    // A lock made before payment opened on 7 December stored no deadline.
    await t.run(async (ctx) => {
      const older = { ...(await ctx.db.get(teamId))!.registrationLock! };
      delete older.payBy;
      await ctx.db.patch(teamId, { registrationLock: older });
    });
    const kept = { ...first, payBy: payByOn("2026-12-12") };
    expect((await teamOf(member)).lock).toEqual(kept);
    const owner = await account(t, "owner@example.com");
    expect((await owner.query(api.leagueStaff.teams, allTeams)).rows[0]).toMatchObject({ lock: kept });
    // On 11 December the team still waits for payment instead of lapsing, so Daftar changes nothing.
    at("2026-12-11T08:00:00+07:00");
    expect(await captain.mutation(api.league.register, { accepted: true })).toEqual(kept);
  });

  it("keeps the deadline of a team that registered once payment was open", async () => {
    const { t, captain, member, teamId } = await team("2026-12-11T10:00:00+07:00");
    const lock = await captain.mutation(api.league.register, { accepted: true });
    expect(lock).toMatchObject({ wave: "regular", payBy: payByOn("2026-12-13") });
    expect(await t.run((ctx) => ctx.db.get(teamId))).toMatchObject({ registrationLock: { payBy: payByOn("2026-12-13") } });
    payment({ opensAt: "2026-12-15", windowDays: 5 });
    expect((await teamOf(member)).lock).toEqual(lock);
  });

  it("refuses once registration closes at the end of 4 January, WIB, though works are due on 6 January", async () => {
    const { captain } = await team("2027-01-04T20:00:00+07:00");
    for (const iso of ["2027-01-05T00:00:00+07:00", "2027-01-06T12:00:00+07:00"]) {
      at(iso);
      await expect(captain.mutation(api.league.register, { accepted: true })).rejects.toMatchObject({ data: { code: "CLOSED" } });
    }
  });

  it("changes nothing when pressed again while the lock holds, and locks the day's wave once it lapsed unpaid", async () => {
    const { captain, member } = await team("2026-12-08T10:00:00+07:00");
    const first = await captain.mutation(api.league.register, { accepted: true });
    at("2026-12-10T23:00:00+07:00");
    expect(await captain.mutation(api.league.register, { accepted: true })).toEqual(first);
    expect((await teamOf(member)).lock).toEqual(first);
    at("2026-12-11T08:00:00+07:00");
    expect(await captain.mutation(api.league.register, { accepted: true })).toEqual({ wave: "regular", price: 79000, payBy: payByOn("2026-12-13"), lockedAt: Date.now() });
  });

  it("is the captain's, with the terms accepted, and needs every teammate's profile and the minimum size", async () => {
    const { t, captain, member, teamId } = await team("2026-12-07T15:00:00+07:00");
    await expect(member.mutation(api.league.register, { accepted: true })).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
    await expect(captain.mutation(api.league.register, { accepted: false })).rejects.toMatchObject({ data: { code: "VALIDATION" } });
    // A member already in a team who has not confirmed their participant profile holds the team back.
    const earlier = await account(t, "lama@example.com", { participant: false });
    await t.run((ctx) => ctx.db.insert("leagueTeamMembers", { teamId, season: leagueSeason, ownerId: earlier.id, joinedAt: Date.now() }));
    expect((await teamOf(captain)).members.map((row) => row.profile)).toEqual([true, true, false]);
    await expect(captain.mutation(api.league.register, { accepted: true })).rejects.toMatchObject({ data: { code: "INCOMPLETE", message: expect.stringContaining("Nama lama") } });
    await member.mutation(api.league.leave, {});
    await earlier.mutation(api.league.saveProfile, profileValues);
    await earlier.mutation(api.league.leave, {});
    await expect(captain.mutation(api.league.register, { accepted: true })).rejects.toMatchObject({ data: { code: "INCOMPLETE" } });
    expect(await t.run((ctx) => ctx.db.get(teamId))).not.toHaveProperty("registrationLock");
  });

  it("locks the first wave before 7 December only where the deployment opens teams early, and keeps a locked team that empties", async () => {
    vi.stubEnv("LEAGUE_TEAMS_OPEN", "true");
    const { t, captain, member, teamId } = await team("2026-12-02T10:00:00+07:00");
    expect(await captain.mutation(api.league.register, { accepted: true })).toMatchObject({ wave: "early", payBy: payByOn("2026-12-12") });
    const kept0 = (await t.run((ctx) => ctx.db.get(teamId)))!;
    // A locked team's members leave only by a confirmed withdrawal (#589): neither leaving nor the captain's removal works.
    const rows = await t.run((ctx) => ctx.db.query("leagueTeamMembers").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect());
    const refused = (promise: Promise<unknown>) => promise.then(() => "OK", (error) => error.data?.code as string);
    expect(await refused(member.mutation(api.league.leave, {}))).toBe("LOCKED");
    expect(await refused(captain.mutation(api.league.removeMember, { memberId: rows.find((row) => row.ownerId !== kept0.captainId)!._id }))).toBe("LOCKED");
    // Once the deadline to pay passes unpaid the lock has lapsed, and leaving works again; the emptied team is kept for staff.
    await t.run((ctx) => ctx.db.patch(teamId, { registrationLock: { ...kept0.registrationLock!, payBy: Date.now() - 1 } }));
    await member.mutation(api.league.leave, {});
    await captain.mutation(api.league.leave, {});
    const kept = await t.run((ctx) => ctx.db.get(teamId));
    expect(kept).toMatchObject({ registrationLock: { wave: "early" } });
    expect(kept!.captainId).toBeUndefined();
  });
});

describe("the count of registered teams (#854)", () => {
  /** A team of the season with no members; `paid` puts a paid attempt on it, `imported` the import's paid record, `season` another season. */
  async function row(t: Test, name: string, { paid = false, status = "paid" as "paid" | "pending", imported = false, withdrawn = false, season = leagueSeason as string } = {}) {
    return t.run(async (ctx) => {
      const now = Date.now();
      const teamId = await ctx.db.insert("leagueTeams", {
        season, name, track: "software", code: name.toUpperCase().slice(0, 6), inviteToken: name, createdBy: "x", createdAt: now, updatedAt: now,
        ...(imported ? { registration: { paid: true, importedAt: now, importedBy: "staff" } } : {}),
        ...(withdrawn ? { withdrawnAt: now } : {}),
      });
      if (paid) await ctx.db.insert("leaguePayments", { teamId, season, reference: `TL${name}`, status, method: "qris", amount: 71281, price: 69000, fee: 2281, wave: "early", startedBy: "x", createdAt: now, updatedAt: now });
      return teamId;
    });
  }

  it("counts the season's teams that paid or were imported as paid, without those that withdrew, never twice, and gives only the number", async () => {
    const t = setup();
    await row(t, "lunas", { paid: true });
    await row(t, "impor", { imported: true });
    // Paid twice is still one team; paying and being imported is one too.
    const twice = await row(t, "ganda", { paid: true, imported: true });
    await t.run((ctx) => ctx.db.insert("leaguePayments", { teamId: twice, season: leagueSeason, reference: "TLganda2", status: "paid", method: "va", amount: 71281, wave: "early", startedBy: "x", createdAt: Date.now(), updatedAt: Date.now() }));
    await row(t, "mundur", { paid: true, withdrawn: true });
    await row(t, "menunggu", { paid: true, status: "pending" });
    await row(t, "belum");
    await row(t, "lama", { paid: true, season: "2025/26" });
    // No sign-in is needed, and what comes back is a bare number: no names, no split by category.
    expect(await t.query(api.league.teamsRegistered, {})).toBe(3);
  });

  it("is 0 before any team has paid", async () => {
    const t = setup();
    await row(t, "belum");
    expect(await t.query(api.league.teamsRegistered, {})).toBe(0);
  });
});
