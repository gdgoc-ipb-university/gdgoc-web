/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { createFunctionHandle } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import schema from "./schema";
import { withSeededRoles } from "./roles.testing";
import { retryDelays } from "./discordApi";
import { reconcilePage, reconcileSpacingMs } from "./discordRoles";

const modules = import.meta.glob("./**/*.ts");
const guild = "900000000000000001";
const ids = { member: "1570000000000000001", core: "1570000000000000002", bod: "1570000000000000003", technical: "1570000000000000004", "media-creative": "1570000000000000005" };
const handGiven = "1579999999999999999";
const settings = {
  DISCORD_CLIENT_ID: "discord-client", DISCORD_CLIENT_SECRET: "discord-secret", DISCORD_BOT_TOKEN: "bot-token", DISCORD_GUILD_ID: guild,
  DISCORD_ROLE_IDS: Object.entries(ids).map(([key, id]) => `${key}=${id}`).join(","), APPRECIATION_ADMIN_EMAILS: "owner@example.com",
};
const busy = expect.stringContaining("sibuk");

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return withSeededRoles(t); }
type T = ReturnType<typeof setup>;

type Profile = { onboarded?: boolean; memberType?: "member" | "core" | "bod"; division?: string; confirmed?: boolean };
async function account(t: T, email: string, { onboarded = true, memberType = "member", division, confirmed = false }: Profile = {}) {
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name: email.split("@")[0], email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 3600000, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  await t.run((ctx) => ctx.db.insert("memberProfiles", {
    ownerId: user._id, fullName: email.split("@")[0], campus: "IPB University", studyProgram: "Ilmu Komputer", institutionKind: "campus", instagram: "teman.uji",
    nextStep: onboarded ? 6 : 4, revision: onboarded ? 6 : 3, updatedAt: Date.now(), memberType, division,
    ...(onboarded ? { completedAt: Date.now() } : {}), ...(confirmed ? { tagConfirmedAt: Date.now() } : {}),
  }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}

/** Better Auth's insert of a Discord account row at the end of a link, which runs the account trigger. */
function linkDiscord(t: T, userId: string, discordId: string) {
  return t.run(async (ctx) => ctx.runMutation(components.betterAuth.adapter.create, {
    input: { model: "account", data: { userId, providerId: "discord", accountId: discordId, accessToken: `token-${discordId}`, scope: "identify,guilds.join", createdAt: Date.now(), updatedAt: Date.now() } },
    onCreateHandle: await createFunctionHandle(internal.auth.onCreate),
  }));
}
/** The member's link, with the role fields an unset value leaves out of the row present as undefined, for `toMatchObject`. */
const linkRow = (t: T, ownerId: string) => t.run((ctx) => ctx.db.query("discordLinks").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique())
  .then((row) => row && { roles: undefined, rolesSyncedAt: undefined, roleError: undefined, roleJobId: undefined, roleRerun: undefined, ...row });

type Reply = { status: number; body?: unknown };
type Call = { method: string; path: string };
/**
 * A server in Discord: members by user ID with their role IDs. The join adds a member; each role call changes them.
 * `onCall` may answer a call itself (a failure) or do something while it runs.
 */
function fakeDiscord() {
  const server = { members: new Map<string, Set<string>>(), calls: [] as Call[], onCall: undefined as undefined | ((call: Call) => Promise<Reply | void> | Reply | void) };
  const json = (reply: Reply) => reply.body === undefined ? new Response(null, { status: reply.status }) : Response.json(reply.body, { status: reply.status });
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const call = { method: init.method ?? "GET", path: url.pathname.replace("/api/v10", "") };
    if (call.path === "/users/@me") {
      const id = new Headers(init.headers).get("authorization")!.replace("Bearer token-", "");
      return Response.json({ id, username: `user${id}` });
    }
    server.calls.push(call);
    const injected = await server.onCall?.(call);
    if (injected) return json(injected);
    const [, user, role] = /^\/guilds\/\d+\/members\/(\d+)(?:\/roles\/(\d+))?$/.exec(call.path) ?? [];
    const roles = server.members.get(user);
    if (!role && call.method === "PUT") {
      if (!roles) server.members.set(user, new Set());
      return json({ status: roles ? 204 : 201, body: roles ? undefined : {} });
    }
    if (!roles) return json({ status: 404, body: { message: "Unknown Member", code: 10007 } });
    if (!role) return Response.json({ user: { id: user }, roles: [...roles] });
    if (call.method === "PUT") roles.add(role); else roles.delete(role);
    return json({ status: 204 });
  }));
  return Object.assign(server, {
    rolesOf: (user: string) => [...(server.members.get(user) ?? [])].sort(),
    roleCalls: () => server.calls.filter((call) => call.path.includes("/roles/")),
  });
}
const roles = (...keys: (keyof typeof ids)[]) => keys.map((key) => ids[key]).sort();

/** Runs the scheduled functions that are due now, and the ones they schedule to run at once. */
async function runDue(t: T) { for (let round = 0; round < 6; round++) { vi.advanceTimersByTime(0); await t.finishInProgressScheduledFunctions(); } }
async function wait(t: T, ms: number) { vi.advanceTimersByTime(ms); await runDue(t); }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.stubEnv("SITE_URL", "http://localhost:3104");
  vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-that-is-long-enough-for-better-auth");
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Discord roles from the site", () => {
  it("gives a linked member the roles their confirmed tag calls for once they are in the server", async () => {
    const t = setup();
    const discord = fakeDiscord();
    discord.members.set("111", new Set([handGiven]));
    const member = await account(t, "core@example.com", { memberType: "core", division: "Technical", confirmed: true });
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual([...roles("member", "core", "technical"), handGiven].sort());
    expect(await linkRow(t, member.id)).toMatchObject({ joinStatus: "joined", roles: ["member", "core", "technical"], rolesSyncedAt: Date.now(), roleError: undefined, roleJobId: undefined });
  });

  it("follows staff setting and confirming a tag, and never touches a role given by hand", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const owner = await account(t, "owner@example.com");
    const member = await account(t, "anggota@example.com", { memberType: "core", division: "Technical" });
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    // A Core Team tag the member chose before #156 is not confirmed, so only Member.
    expect(discord.rolesOf("111")).toEqual(roles("member"));
    discord.members.get("111")!.add(handGiven);

    await owner.mutation(api.dashboard.setMemberType, { ownerId: member.id, memberType: "core", division: "Technical" });
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual([...roles("member", "core", "technical"), handGiven].sort());

    discord.calls.length = 0;
    await owner.mutation(api.dashboard.setMemberType, { ownerId: member.id, memberType: "bod", division: "Media & Creative" });
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual([...roles("member", "bod", "media-creative"), handGiven].sort());
    expect(discord.roleCalls().map((call) => `${call.method} ${call.path.split("/").pop()}`)).toEqual([`DELETE ${ids.core}`, `DELETE ${ids.technical}`, `PUT ${ids.bod}`, `PUT ${ids["media-creative"]}`]);

    await owner.mutation(api.dashboard.setMemberType, { ownerId: member.id, memberType: "member", division: "" });
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual([...roles("member"), handGiven].sort());
    expect(await linkRow(t, member.id)).toMatchObject({ roles: ["member"] });
  });

  it("takes every managed role away on deactivation and gives them back on reactivation", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const owner = await account(t, "owner@example.com");
    const member = await account(t, "core@example.com", { memberType: "core", division: "Technical", confirmed: true });
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    discord.members.get("111")!.add(handGiven);
    await owner.mutation(api.dashboard.setActive, { ownerId: member.id, active: false });
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual([handGiven]);
    expect(await linkRow(t, member.id)).toMatchObject({ roles: [] });
    await owner.mutation(api.dashboard.setActive, { ownerId: member.id, active: true });
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual([...roles("member", "core", "technical"), handGiven].sort());
  });

  it("gives Member once onboarding finishes, for a member who linked Discord on the community screen", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const member = await account(t, "baru@example.com", { onboarded: false });
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    expect(discord.members.has("111")).toBe(true);
    expect(discord.rolesOf("111")).toEqual([]);
    const values = { fullName: "baru", campus: "IPB University", studyProgram: "Ilmu Komputer", institutionKind: "campus" as const, instagram: "teman.uji" };
    await t.run((ctx) => ctx.db.insert("memberOprec", { open: true, updatedBy: "test", updatedAt: 0 }));
    for (const [revision, step] of ([[3, 4], [4, 5], [5, 6]] as const)) await member.mutation(api.members.saveStep, { step, revision, values });
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual(roles("member"));
  });

  it("waits as long as a 429 asks, backs off after Discord's own errors, and keeps the reason for staff meanwhile", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const member = await account(t, "anggota@example.com");
    let failures: Reply[] = [{ status: 429, body: { message: "You are being rate limited.", retry_after: 2.5 } }];
    discord.onCall = (call) => call.path.includes("/roles/") || call.method === "GET" ? failures.shift() : undefined;
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    expect(await linkRow(t, member.id)).toMatchObject({ roleError: busy, roles: undefined });
    await wait(t, 2499);
    expect(discord.rolesOf("111")).toEqual([]);
    await wait(t, 1);
    expect(discord.rolesOf("111")).toEqual(roles("member"));
    expect(await linkRow(t, member.id)).toMatchObject({ roleError: undefined, roles: ["member"] });

    // Discord down for good: each retry after the next delay, then the reason Discord gave.
    failures = Array.from({ length: retryDelays.length + 1 }, () => ({ status: 502 }));
    const owner = await account(t, "owner@example.com");
    await owner.mutation(api.dashboard.setActive, { ownerId: member.id, active: false });
    await runDue(t);
    for (const delay of retryDelays) {
      expect(await linkRow(t, member.id)).toMatchObject({ roleError: busy });
      await wait(t, delay);
    }
    expect(await linkRow(t, member.id)).toMatchObject({ roleError: expect.stringContaining("bermasalah"), roleJobId: undefined, roles: ["member"] });
    expect(discord.rolesOf("111")).toEqual(roles("member"));
  });

  it("stops calling Discord in a run once it is rate-limited, also after the last retry", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const member = await account(t, "core@example.com", { memberType: "core", division: "Technical", confirmed: true });
    discord.onCall = (call) => call.method === "PUT" && call.path.includes("/roles/") ? { status: 429, body: { message: "You are being rate limited.", retry_after: 1 } } : undefined;
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    for (let retry = 0; retry < retryDelays.length; retry++) await wait(t, 1000);
    // One role call per run, the first, and no more after the run that gave up.
    expect(discord.roleCalls()).toHaveLength(retryDelays.length + 1);
    expect(await linkRow(t, member.id)).toMatchObject({ roleError: expect.stringContaining("bermasalah"), roleJobId: undefined, roles: [] });
  });

  it("keeps a refusal for staff, still makes the other changes, and clears it once a sync succeeds", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const owner = await account(t, "owner@example.com");
    const member = await account(t, "core@example.com", { memberType: "core", division: "Technical", confirmed: true });
    let refuse = true;
    discord.onCall = (call) => refuse && call.method === "PUT" && call.path.endsWith(ids.core) ? { status: 403, body: { message: "Missing Permissions", code: 50013 } } : undefined;
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual(roles("member", "technical"));
    expect(await linkRow(t, member.id)).toMatchObject({
      roles: ["member", "technical"], roleJobId: undefined,
      roleError: expect.stringContaining("peran Core Team"),
    });
    refuse = false;
    await owner.mutation(api.dashboard.setMemberType, { ownerId: member.id, memberType: "core", division: "Technical" });
    await runDue(t);
    expect(await linkRow(t, member.id)).toMatchObject({ roles: ["member", "core", "technical"], roleError: undefined });
  });

  it("says so when the member has left the server, without retrying", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const owner = await account(t, "owner@example.com");
    const member = await account(t, "anggota@example.com");
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    discord.members.delete("111");
    discord.calls.length = 0;
    await owner.mutation(api.dashboard.setMemberType, { ownerId: member.id, memberType: "core", division: "Technical" });
    await wait(t, retryDelays.at(-1)!);
    expect(discord.calls).toEqual([{ method: "GET", path: `/guilds/${guild}/members/111` }]);
    expect(await linkRow(t, member.id)).toMatchObject({ roleError: expect.stringContaining("tidak ada di server"), roles: ["member"] });
  });

  it("never runs two syncs of a member at once: a change during a run gets one more run after it", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const owner = await account(t, "owner@example.com");
    const member = await account(t, "anggota@example.com", { memberType: "core", division: "Technical" });
    await linkDiscord(t, member.id, "111");
    let changed = false;
    discord.onCall = async (call) => {
      if (call.method !== "GET" || changed) return;
      changed = true;
      // Staff confirm the tag while the first run is reading the member's roles.
      await owner.mutation(api.dashboard.setMemberType, { ownerId: member.id, memberType: "core", division: "Technical" });
      const queued = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
      expect(queued.filter((job) => job.name.startsWith("discordRoles") && job.state.kind === "pending")).toEqual([]);
      expect(await linkRow(t, member.id)).toMatchObject({ roleRerun: true });
    };
    await runDue(t);
    expect(changed).toBe(true);
    expect(discord.calls.filter((call) => call.method === "GET")).toHaveLength(2);
    expect(discord.rolesOf("111")).toEqual(roles("member", "core", "technical"));
    expect(await linkRow(t, member.id)).toMatchObject({ roles: ["member", "core", "technical"], roleRerun: undefined, roleJobId: undefined });
  });

  it("does nothing until DISCORD_ROLE_IDS is set, and nothing while it is malformed", async () => {
    for (const value of ["", "member=1570000000000000001,core"]) {
      vi.stubEnv("DISCORD_ROLE_IDS", value);
      const t = setup();
      const discord = fakeDiscord();
      const member = await account(t, "anggota@example.com");
      await linkDiscord(t, member.id, "111");
      await runDue(t);
      expect(discord.members.has("111")).toBe(true);
      expect(discord.calls.filter((call) => call.method !== "PUT" || call.path.includes("/roles/"))).toEqual([]);
      expect(await linkRow(t, member.id)).toMatchObject({ joinStatus: "joined", roleJobId: undefined, roles: undefined });
    }
  });
});

const removals = (t: T) => t.run((ctx) => ctx.db.query("discordRoleRemovals").collect());

describe("Discord roles after a link goes", () => {
  it("takes the managed roles off when a member unlinks, and leaves a role given by hand", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const member = await account(t, "core@example.com", { memberType: "core", division: "Technical", confirmed: true });
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    discord.members.get("111")!.add(handGiven);
    await member.mutation(api.discord.unlink, {});
    expect(await removals(t)).toMatchObject([{ discordId: "111", attempts: 0 }]);
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual([handGiven]);
    expect(discord.members.has("111")).toBe(true);
    expect(await removals(t)).toEqual([]);
  });

  it("takes them off when an owner deletes the account", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const owner = await account(t, "owner@example.com");
    const member = await account(t, "core@example.com", { memberType: "core", division: "Technical", confirmed: true });
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    await owner.mutation(api.dashboard.deleteAccount, { ownerId: member.id, confirmName: "core" });
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual([]);
    expect(await removals(t)).toEqual([]);
  });

  it("has nothing to take off from someone who left the server", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const member = await account(t, "anggota@example.com");
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    discord.members.delete("111");
    await member.mutation(api.discord.unlink, {});
    await runDue(t);
    expect(await removals(t)).toEqual([]);
  });

  it("keeps a failed removal with its reason, and the daily reconcile tries it again", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const member = await account(t, "anggota@example.com");
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    let refuse = true;
    discord.onCall = (call) => refuse && call.method === "DELETE" ? { status: 403, body: { message: "Missing Permissions", code: 50013 } } : undefined;
    await member.mutation(api.discord.unlink, {});
    await wait(t, retryDelays.at(-1)!);
    expect(await removals(t)).toMatchObject([{ discordId: "111", attempts: 1, lastError: expect.stringContaining("Bot belum boleh mengatur peran Member") }]);
    expect(discord.rolesOf("111")).toEqual(roles("member"));
    refuse = false;
    await t.mutation(internal.discordRoles.reconcile, {});
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual([]);
    expect(await removals(t)).toEqual([]);
  });

  it("syncs the new link instead when the same Discord account is linked again before the removal runs", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const member = await account(t, "core@example.com", { memberType: "core", division: "Technical", confirmed: true });
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    await member.mutation(api.discord.unlink, {});
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual(roles("member", "core", "technical"));
    expect(await removals(t)).toEqual([]);
    expect(await linkRow(t, member.id)).toMatchObject({ roles: ["member", "core", "technical"] });
  });

  it("keeps a removal while DISCORD_ROLE_IDS is malformed, with the reason, and does it once the value is fixed", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const member = await account(t, "anggota@example.com");
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    vi.stubEnv("DISCORD_ROLE_IDS", "member = 1570000000000000001");
    await member.mutation(api.discord.unlink, {});
    await runDue(t);
    expect(await removals(t)).toMatchObject([{ discordId: "111", lastError: expect.stringContaining("isian ke-1") }]);
    expect(discord.rolesOf("111")).toEqual(roles("member"));
    vi.stubEnv("DISCORD_ROLE_IDS", settings.DISCORD_ROLE_IDS);
    await t.mutation(internal.discordRoles.reconcile, {});
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual([]);
    expect(await removals(t)).toEqual([]);
  });

  it("still takes the old roles off when the account is linked again but never joins", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const owner = await account(t, "owner@example.com");
    const member = await account(t, "core@example.com", { memberType: "core", division: "Technical", confirmed: true });
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    let refuse = true;
    discord.onCall = (call) => refuse && call.method === "DELETE" ? { status: 403, body: { message: "Missing Permissions", code: 50013 } } : undefined;
    await member.mutation(api.discord.unlink, {});
    await runDue(t);
    expect(await removals(t)).toHaveLength(1);
    // Deactivated, then linked again: the join refuses, so the new link never syncs.
    await owner.mutation(api.dashboard.setActive, { ownerId: member.id, active: false });
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    expect(await linkRow(t, member.id)).toMatchObject({ joinStatus: "failed" });
    refuse = false;
    await t.mutation(internal.discordRoles.reconcile, {});
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual([]);
    expect(await removals(t)).toEqual([]);
  });

  it("takes roles off again when a sync gave them while the member was unlinking", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const member = await account(t, "anggota@example.com");
    let unlinked = false;
    discord.onCall = async (call) => {
      if (call.method !== "GET" || unlinked) return;
      unlinked = true;
      // The member unlinks while the first sync reads their roles; its removal runs before the sync gives Member.
      await member.mutation(api.discord.unlink, {});
      return undefined;
    };
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    expect(unlinked).toBe(true);
    expect(discord.rolesOf("111")).toEqual([]);
    expect(await removals(t)).toEqual([]);
  });
});

describe("the daily reconcile", () => {
  it("heals managed roles changed by hand in Discord, one member a second, and skips links not in the server", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const first = await account(t, "satu@example.com");
    const second = await account(t, "dua@example.com", { memberType: "core", division: "Technical", confirmed: true });
    const outside = await account(t, "luar@example.com");
    await linkDiscord(t, first.id, "111");
    await linkDiscord(t, second.id, "222");
    await runDue(t);
    discord.onCall = (call) => call.method === "PUT" && !call.path.includes("/roles/") ? { status: 403, body: { message: "Missing Access", code: 50001 } } : undefined;
    await linkDiscord(t, outside.id, "333");
    await runDue(t);
    discord.onCall = undefined;
    // By hand in Discord: Member taken from one, Core Team given to the other and Technical taken.
    discord.members.get("111")!.delete(ids.member);
    discord.members.get("111")!.add(ids.core);
    discord.members.get("222")!.delete(ids.technical);
    discord.members.get("222")!.add(handGiven);
    discord.calls.length = 0;

    await t.mutation(internal.discordRoles.reconcile, {});
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual(roles("member"));
    expect(discord.rolesOf("222")).toEqual([...roles("member", "core"), handGiven].sort());
    await wait(t, 1000);
    expect(discord.rolesOf("222")).toEqual([...roles("member", "core", "technical"), handGiven].sort());
    expect(discord.calls.filter((call) => call.method === "GET").map((call) => call.path.split("/").pop())).toEqual(["111", "222"]);
  });

  it("reaches every linked member across pages, each page small enough for one mutation (#667)", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const count = reconcilePage + 1;
    for (let index = 0; index < count; index++) {
      const member = await account(t, `anggota${index}@example.com`);
      await linkDiscord(t, member.id, String(1000 + index));
    }
    await runDue(t);
    // By hand in Discord: Member taken from everyone.
    for (let index = 0; index < count; index++) discord.members.get(String(1000 + index))!.delete(ids.member);

    await t.mutation(internal.discordRoles.reconcile, {});
    expect(await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((job) => job.state.kind === "pending" && job.name.includes("sync")).length)).toBe(reconcilePage);
    await wait(t, (count + 1) * reconcileSpacingMs);
    await wait(t, (count + 1) * reconcileSpacingMs);
    for (let index = 0; index < count; index++) expect(discord.rolesOf(String(1000 + index))).toEqual(roles("member"));
  });

  it("moves a member's waiting run up when the site changes them", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const owner = await account(t, "owner@example.com");
    const first = await account(t, "satu@example.com");
    const second = await account(t, "dua@example.com");
    await linkDiscord(t, first.id, "111");
    await linkDiscord(t, second.id, "222");
    await runDue(t);
    await t.mutation(internal.discordRoles.reconcile, {});
    await owner.mutation(api.dashboard.setMemberType, { ownerId: second.id, memberType: "bod", division: "" });
    await runDue(t);
    expect(discord.rolesOf("222")).toEqual(roles("member", "bod"));
  });

  it("does nothing until DISCORD_ROLE_IDS is set", async () => {
    vi.stubEnv("DISCORD_ROLE_IDS", "");
    const t = setup();
    const discord = fakeDiscord();
    const member = await account(t, "anggota@example.com");
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    await member.mutation(api.discord.unlink, {});
    await t.mutation(internal.discordRoles.reconcile, {});
    await runDue(t);
    expect(discord.calls.filter((call) => call.method !== "PUT" || call.path.includes("/roles/"))).toEqual([]);
    expect(await removals(t)).toEqual([]);
  });
});

describe("Discord roles for staff", () => {
  async function staff(t: T) {
    const owner = await account(t, "owner@example.com");
    const admin = await account(t, "admin@example.com");
    await owner.mutation(api.dashboard.setRole, { ownerId: admin.id, role: "admin" });
    return { owner, admin };
  }

  it("shows staff each member's roles, last sync and error, and lets owners sync again", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const { owner, admin } = await staff(t);
    const member = await account(t, "core@example.com", { memberType: "core", division: "Technical", confirmed: true });
    let refuse = true;
    discord.onCall = (call) => refuse && call.method === "PUT" && call.path.endsWith(ids.technical) ? { status: 404, body: { message: "Unknown Role", code: 10011 } } : undefined;
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    const page = await admin.query(api.dashboard.member, { ownerId: member.id });
    expect(page?.discordRoleSync).toEqual({ configured: true, problem: null });
    expect(page?.discord).toMatchObject({ roles: ["member", "core"], rolesSyncedAt: Date.now(), roleError: expect.stringContaining("Peran Technical tidak ada") });
    expect(await admin.query(api.discordRoles.health, {})).toEqual({ configured: true, problem: null, failing: 1, failingMembers: [{ ownerId: member.id, name: "core" }], removals: 0, removalError: null });

    await expect(admin.mutation(api.discordRoles.resync, { ownerId: member.id })).rejects.toThrow("“Sinkronkan ulang peran Discord”");
    refuse = false;
    expect(await owner.mutation(api.discordRoles.resync, { ownerId: member.id })).toMatchObject({ started: true });
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual(roles("member", "core", "technical"));
    expect(await admin.query(api.dashboard.member, { ownerId: member.id })).toMatchObject({ discord: { roles: ["member", "core", "technical"], roleError: null } });
    expect(await admin.query(api.discordRoles.health, {})).toMatchObject({ failing: 0, failingMembers: [] });

    // A member who can't be synced yet gets a message, not an error.
    const other = await account(t, "lain@example.com");
    expect(await owner.mutation(api.discordRoles.resync, { ownerId: other.id })).toEqual({ started: false, message: expect.stringContaining("belum menghubungkan") });
  });

  it("runs a sync waiting on Discord's backoff at once when an owner asks", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const { owner } = await staff(t);
    const member = await account(t, "anggota@example.com");
    let down = true;
    discord.onCall = (call) => down && call.method === "GET" ? { status: 503 } : undefined;
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    expect(await linkRow(t, member.id)).toMatchObject({ roleError: busy });
    down = false;
    await owner.mutation(api.discordRoles.resync, { ownerId: member.id });
    await runDue(t);
    expect(discord.rolesOf("111")).toEqual(roles("member"));
  });

  it("tells staff about removals Discord keeps refusing, and about a malformed DISCORD_ROLE_IDS", async () => {
    const t = setup();
    const discord = fakeDiscord();
    const { owner, admin } = await staff(t);
    const member = await account(t, "anggota@example.com");
    await linkDiscord(t, member.id, "111");
    await runDue(t);
    discord.onCall = (call) => call.method === "DELETE" ? { status: 403, body: { message: "Missing Permissions", code: 50013 } } : undefined;
    await member.mutation(api.discord.unlink, {});
    await runDue(t);
    expect(await admin.query(api.discordRoles.health, {})).toMatchObject({ failing: 0, removals: 1, removalError: expect.stringContaining("Bot belum boleh mengatur peran Member") });

    vi.stubEnv("DISCORD_ROLE_IDS", "member=1570000000000000001,admin=1570000000000000009");
    const problem = expect.stringContaining('peran "admin" tidak dikenal');
    expect(await admin.query(api.discordRoles.health, {})).toEqual({ configured: false, problem, failing: 0, failingMembers: [], removals: 0, removalError: null });
    expect(await owner.mutation(api.discordRoles.resync, { ownerId: member.id })).toEqual({ started: false, message: problem });
  });
});
