/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { createFunctionHandle } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { leagueSeason } from "../src/lib/league-team";

// Verified and the Tech League roles (#630): the league's team changes ask for a sync of the accounts they touch.

const modules = import.meta.glob("./**/*.ts");
const ids = {
  member: "1570000000000000001", verified: "1579309925639913643", league: "1570610827721973821",
  "league-software": "1579310192120692766", "league-uiux": "1579310297800507442", "league-business": "1579310354121359553",
};
const handGiven = "1579999999999999999";
const settings = {
  DISCORD_CLIENT_ID: "discord-client", DISCORD_CLIENT_SECRET: "discord-secret", DISCORD_BOT_TOKEN: "bot-token", DISCORD_GUILD_ID: "900000000000000001",
  DISCORD_ROLE_IDS: Object.entries(ids).map(([key, id]) => `${key}=${id}`).join(","), APPRECIATION_ADMIN_EMAILS: "owner@example.com",
};
const roles = (...keys: (keyof typeof ids)[]) => keys.map((key) => ids[key]).sort();

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return t; }
type T = ReturnType<typeof setup>;

/** An account with a verified Google email: an onboarded member unless `member: false`, with a participant profile unless `participant: false`. */
async function account(t: T, email: string, { member = true, participant = true } = {}) {
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name: email.split("@")[0], email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 3600000, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const fullName = `Nama ${email.split("@")[0]}`;
  if (member) await t.run((ctx) => ctx.db.insert("memberProfiles", {
    ownerId: user._id, fullName, campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 6, revision: 6, updatedAt: Date.now(), memberType: "member", completedAt: Date.now(),
  }));
  if (participant) await t.run((ctx) => ctx.db.insert("leagueParticipants", {
    ownerId: user._id, season: leagueSeason, fullName, institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer", completedAt: Date.now(), updatedAt: Date.now(),
  }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string, fullName });
}
type Account = Awaited<ReturnType<typeof account>>;

/** Better Auth's insert of a Discord account row at the end of a link, which runs the account trigger. */
function linkDiscord(t: T, userId: string, discordId: string) {
  return t.run(async (ctx) => ctx.runMutation(components.betterAuth.adapter.create, {
    input: { model: "account", data: { userId, providerId: "discord", accountId: discordId, accessToken: `token-${discordId}`, scope: "identify,guilds.join", createdAt: Date.now(), updatedAt: Date.now() } },
    onCreateHandle: await createFunctionHandle(internal.auth.onCreate),
  }));
}

/** A server in Discord: members by user ID with their role IDs. The join adds a member; each role call changes them. */
function fakeDiscord() {
  const members = new Map<string, Set<string>>();
  const calls: { method: string; path: string }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const path = new URL(String(input)).pathname.replace("/api/v10", "");
    const method = init.method ?? "GET";
    if (path === "/users/@me") {
      const id = new Headers(init.headers).get("authorization")!.replace("Bearer token-", "");
      return Response.json({ id, username: `user${id}` });
    }
    calls.push({ method, path });
    const [, user, role] = /^\/guilds\/\d+\/members\/(\d+)(?:\/roles\/(\d+))?$/.exec(path) ?? [];
    const held = members.get(user);
    if (!role && method === "PUT") {
      if (!held) members.set(user, new Set());
      return held ? new Response(null, { status: 204 }) : Response.json({}, { status: 201 });
    }
    if (!held) return Response.json({ message: "Unknown Member", code: 10007 }, { status: 404 });
    if (!role) return Response.json({ user: { id: user }, roles: [...held] });
    if (method === "PUT") held.add(role); else held.delete(role);
    return new Response(null, { status: 204 });
  }));
  return { members, calls, rolesOf: (user: string) => [...(members.get(user) ?? [])].sort() };
}

/** Runs the scheduled functions that are due now, and the ones they schedule to run at once. */
async function runDue(t: T) { for (let round = 0; round < 6; round++) { vi.advanceTimersByTime(0); await t.finishInProgressScheduledFunctions(); } }

/** Links Discord for an account and lets the join and the first sync run. */
async function linked(t: T, who: Account, discordId: string) {
  await linkDiscord(t, who.id, discordId);
  await runDue(t);
}

async function teamOf(caller: Account) {
  const result = await caller.query(api.league.mine, {});
  if (!result.eligible || !result.team) throw new Error("no team");
  return result.team;
}

/** A withdrawal request already read back and waiting for staff, as `leagueWithdrawals.request` leaves it. */
function waitingWithdrawal(t: T, teamId: Id<"leagueTeams">, ownerId: string, kind: "member" | "team" | "removal") {
  return t.run((ctx) => ctx.db.insert("leagueWithdrawals", {
    teamId, season: leagueSeason, ownerId, kind, key: `withdrawals/${kind}.pdf`, name: "surat.pdf", size: 1000, state: "waiting", createdAt: Date.now(),
  }));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  // Teams form only while registration is open (#455).
  vi.setSystemTime(Date.parse("2026-12-10T10:00:00+07:00"));
  vi.stubEnv("SITE_URL", "http://localhost:3104");
  vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-that-is-long-enough-for-better-auth");
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Tech League roles in Discord", () => {
  it("gives a participant who isn't a member Tech League and the category's role on creating a team, and never Verified", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const captain = await account(t, "peserta@example.com", { member: false });
    await linked(t, captain, "111");
    expect(discord.rolesOf("111")).toEqual([]);
    await captain.mutation(api.league.create, { name: "Tim Hujan", track: "software" });
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual(roles("league", "league-software"));
  });

  it("gives a member Member and Verified on linking, and the league roles on joining a team", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const captain = await account(t, "kapten@example.com", { member: false });
    await captain.mutation(api.league.create, { name: "Tim Hujan", track: "uiux" });
    const member = await account(t, "anggota@example.com");
    discord.members.set("222", new Set([handGiven]));
    await linked(t, member, "222");
    expect(discord.rolesOf("222")).toEqual([...roles("member", "verified"), handGiven].sort());
    await member.mutation(api.league.join, { code: (await teamOf(captain)).inviteCode! });
    await runDue(t);
    expect(discord.rolesOf("222")).toEqual([...roles("member", "verified", "league", "league-uiux"), handGiven].sort());
  });

  it("gives the league roles to someone already in a team as soon as they link Discord", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const captain = await account(t, "kapten@example.com", { member: false });
    await captain.mutation(api.league.create, { name: "Tim Hujan", track: "business" });
    await linked(t, captain, "111");
    expect(discord.rolesOf("111")).toEqual(roles("league", "league-business"));
  });

  it("takes them off on leaving, and when the team is deleted with its last member", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const captain = await account(t, "kapten@example.com", { member: false });
    const teamId = await captain.mutation(api.league.create, { name: "Tim Hujan", track: "software" });
    const member = await account(t, "anggota@example.com", { member: false });
    await member.mutation(api.league.join, { code: (await teamOf(captain)).inviteCode! });
    await linked(t, captain, "111");
    await linked(t, member, "222");
    expect(discord.rolesOf("222")).toEqual(roles("league", "league-software"));

    await member.mutation(api.league.leave, {});
    await runDue(t);
    expect(discord.rolesOf("222")).toEqual([]);
    expect(discord.rolesOf("111")).toEqual(roles("league", "league-software"));
    await captain.mutation(api.league.leave, {});
    await runDue(t);
    expect(await t.run((ctx) => ctx.db.get(teamId))).toBeNull();
    expect(discord.rolesOf("111")).toEqual([]);
  });

  it("takes them off a member the captain removes, and hands nothing over with the captaincy", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const captain = await account(t, "kapten@example.com");
    await captain.mutation(api.league.create, { name: "Tim Hujan", track: "software" });
    const member = await account(t, "anggota@example.com", { member: false });
    await member.mutation(api.league.join, { code: (await teamOf(captain)).inviteCode! });
    await linked(t, captain, "111");
    await linked(t, member, "222");
    const calls = discord.calls.length;
    const row = (await teamOf(captain)).members.find((item) => !item.you)!;
    await captain.mutation(api.league.handOver, { memberId: row._id });
    await runDue(t);
    expect(discord.calls.length).toBe(calls);

    await member.mutation(api.league.removeMember, { memberId: (await teamOf(member)).members.find((item) => !item.you)!._id });
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual(roles("member", "verified"));
    expect(discord.rolesOf("222")).toEqual(roles("league", "league-software"));
  });

  it("takes them off a member the captain removes before Daftar, and gives them back with another team's category (#672)", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const captain = await account(t, "kapten@example.com", { member: false });
    await captain.mutation(api.league.create, { name: "Tim Hujan", track: "software" });
    const member = await account(t, "anggota@example.com", { member: false });
    await member.mutation(api.league.join, { code: (await teamOf(captain)).inviteCode! });
    await linked(t, captain, "111");
    await linked(t, member, "222");
    expect(discord.rolesOf("222")).toEqual(roles("league", "league-software"));

    await captain.mutation(api.league.removeMember, { memberId: (await teamOf(captain)).members.find((item) => !item.you)!._id });
    await runDue(t);
    expect(discord.rolesOf("222")).toEqual([]);
    expect(discord.rolesOf("111")).toEqual(roles("league", "league-software"));

    const other = await account(t, "lain@example.com", { member: false });
    await other.mutation(api.league.create, { name: "Tim Lain", track: "business" });
    await member.mutation(api.league.join, { code: (await teamOf(other)).inviteCode! });
    await runDue(t);
    expect(discord.rolesOf("222")).toEqual(roles("league", "league-business"));
  });

  it("moves every member's category role when the captain changes the category", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const captain = await account(t, "kapten@example.com", { member: false });
    await captain.mutation(api.league.create, { name: "Tim Hujan", track: "software" });
    const member = await account(t, "anggota@example.com", { member: false });
    await member.mutation(api.league.join, { code: (await teamOf(captain)).inviteCode! });
    await linked(t, captain, "111");
    await linked(t, member, "222");
    await captain.mutation(api.league.changeTrack, { track: "uiux" });
    await runDue(t);
    for (const user of ["111", "222"]) expect(discord.rolesOf(user)).toEqual(roles("league", "league-uiux"));
  });

  it("takes them off on a confirmed member withdrawal, and off the whole team on a confirmed team withdrawal", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const owner = await account(t, "owner@example.com", { participant: false });
    const captain = await account(t, "kapten@example.com", { member: false });
    const teamId = await captain.mutation(api.league.create, { name: "Tim Hujan", track: "business" });
    const code = (await teamOf(captain)).inviteCode!;
    const [bima, citra] = [await account(t, "bima@example.com", { member: false }), await account(t, "citra@example.com", { member: false })];
    for (const who of [bima, citra]) await who.mutation(api.league.join, { code });
    for (const [who, id] of [[captain, "111"], [bima, "222"], [citra, "333"]] as const) await linked(t, who, id);

    await owner.mutation(api.leagueWithdrawals.decide, { withdrawalId: await waitingWithdrawal(t, teamId, bima.id, "member"), decision: "confirmed" });
    await runDue(t);
    expect(discord.rolesOf("222")).toEqual([]);
    expect(discord.rolesOf("333")).toEqual(roles("league", "league-business"));

    await owner.mutation(api.leagueWithdrawals.decide, { withdrawalId: await waitingWithdrawal(t, teamId, captain.id, "team"), decision: "confirmed" });
    await runDue(t);
    expect(await t.run((ctx) => ctx.db.get(teamId))).toMatchObject({ withdrawnAt: Date.now() });
    for (const user of ["111", "333"]) expect(discord.rolesOf(user)).toEqual([]);
  });

  it("takes them off a member once staff confirm the captain's request to remove them from a registered team (#672)", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const owner = await account(t, "owner@example.com", { participant: false });
    const captain = await account(t, "kapten@example.com", { member: false });
    const teamId = await captain.mutation(api.league.create, { name: "Tim Hujan", track: "uiux" });
    const bima = await account(t, "bima@example.com", { member: false });
    await bima.mutation(api.league.join, { code: (await teamOf(captain)).inviteCode! });
    for (const [who, id] of [[captain, "111"], [bima, "222"]] as const) await linked(t, who, id);
    const withdrawalId = await waitingWithdrawal(t, teamId, captain.id, "removal");
    await t.run((ctx) => ctx.db.patch(withdrawalId, { targetId: bima.id, captainReason: "Tidak aktif." }));

    await owner.mutation(api.leagueWithdrawals.decide, { withdrawalId, decision: "confirmed" });
    await runDue(t);
    expect(discord.rolesOf("222")).toEqual([]);
    expect(discord.rolesOf("111")).toEqual(roles("league", "league-uiux"));
  });

  it("takes every managed role off when an owner deletes the account of someone in a team", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const owner = await account(t, "owner@example.com", { participant: false });
    const member = await account(t, "anggota@example.com");
    await member.mutation(api.league.create, { name: "Tim Hujan", track: "software" });
    discord.members.set("222", new Set([handGiven]));
    await linked(t, member, "222");
    expect(discord.rolesOf("222")).toEqual([...roles("member", "verified", "league", "league-software"), handGiven].sort());
    await owner.mutation(api.dashboard.deleteAccount, { ownerId: member.id, confirmName: member.fullName });
    await runDue(t);
    expect(discord.rolesOf("222")).toEqual([handGiven]);
  });

  it("ignores a team from another season", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const old = await account(t, "lama@example.com", { member: false });
    await t.run(async (ctx) => {
      const teamId = await ctx.db.insert("leagueTeams", { season: "2025", name: "Tim Lama", track: "software", code: "ABCDEF", inviteToken: "GHJKMN", captainId: old.id, createdBy: old.id, createdAt: Date.now(), updatedAt: Date.now() });
      await ctx.db.insert("leagueTeamMembers", { teamId, season: "2025", ownerId: old.id, joinedAt: Date.now() });
    });
    await linked(t, old, "111");
    expect(discord.rolesOf("111")).toEqual([]);
  });
});

describe("Hubungkan Discord for a participant who isn't a member", () => {
  it("lets them link and joins them to the server, and says whether the site gives the league roles", async () => {
    const t = setup();
    fakeDiscord();
    const participant = await account(t, "peserta@example.com", { member: false });
    expect(await t.query(internal.discord.linkProblem, { userId: participant.id })).toBeNull();
    expect(await participant.query(api.discord.mine, {})).toMatchObject({ configured: true, leagueRoles: true, link: null });
    await linked(t, participant, "111");
    expect(await participant.query(api.discord.mine, {})).toMatchObject({ link: { username: "user111", joinStatus: "joined" } });
    vi.stubEnv("DISCORD_ROLE_IDS", `member=${ids.member}`);
    expect(await participant.query(api.discord.mine, {})).toMatchObject({ leagueRoles: false });
  });
});

describe("before a key is turned on", () => {
  it("lists the linked accounts in the server that hold the role but wouldn't keep it, and changes nothing", async () => {
    vi.stubEnv("DISCORD_ROLE_IDS", "");
    const t = setup();
    const discord = fakeDiscord();
    const captain = await account(t, "kapten@example.com", { member: false });
    await captain.mutation(api.league.create, { name: "Tim Hujan", track: "software" });
    const judge = await account(t, "juri@example.com", { participant: false });
    const staff = await account(t, "panitia@example.com", { participant: false });
    for (const [who, id] of [[captain, "111"], [judge, "222"], [staff, "333"]] as const) {
      discord.members.set(id, new Set(id === "333" ? [] : [ids.league]));
      await linked(t, who, id);
    }
    const before = discord.calls.length;
    const result = await t.action(internal.discordRoles.preview, { key: "league", roleId: ids.league });
    expect(result).toEqual({ key: "league", checked: 2, wouldLose: [{ discordId: "222", username: "user222" }], unread: [] });
    expect(discord.calls.slice(before).every((call) => call.method === "GET")).toBe(true);
    expect(discord.rolesOf("222")).toEqual([ids.league]);
  });
});
