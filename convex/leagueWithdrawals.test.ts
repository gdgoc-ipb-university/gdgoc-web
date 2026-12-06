/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { leagueSeason } from "../src/lib/league-team";

const modules = import.meta.glob("./**/*.ts");
function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return t; }
type Test = ReturnType<typeof setup>;

/** A participant with a verified email and a session. */
async function account(t: Test, email: string) {
  const now = Date.now();
  const user = await t.mutation(components.betterAuth.adapter.create, { input: { model: "user", data: { name: email.split("@")[0], email, emailVerified: true, createdAt: now, updatedAt: now } } });
  const session = await t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: now + 90 * 86400000, createdAt: now, updatedAt: now } } });
  await t.run((ctx) => ctx.db.insert("leagueParticipants", {
    ownerId: user._id, season: leagueSeason, fullName: `Nama ${email.split("@")[0]}`, institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer", completedAt: now, updatedAt: now,
  }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}
type Account = Awaited<ReturnType<typeof account>>;

/** A team of a captain and two teammates: paid (so locked) unless `paid` is false. */
export async function team(t: Test, { tag = "a", paid = true } = {}) {
  const people = [await account(t, `kapten-${tag}@example.com`), await account(t, `bima-${tag}@example.com`), await account(t, `citra-${tag}@example.com`)];
  const now = Date.now();
  const teamId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("leagueTeams", { season: leagueSeason, name: `Tim ${tag}`, track: "software", code: `K7M2Q9X${tag.toUpperCase()}`, inviteToken: `INVITE2${tag}`, captainId: people[0].id, createdBy: people[0].id, createdAt: now, updatedAt: now });
    for (const owner of people) await ctx.db.insert("leagueTeamMembers", { teamId: id, season: leagueSeason, ownerId: owner.id, joinedAt: now });
    if (paid) await ctx.db.insert("leaguePayments", { teamId: id, season: leagueSeason, reference: `TL${tag}23456789ABCDEFGH`, status: "paid", method: "qris", amount: 79000, wave: "regular", startedBy: people[0].id, createdAt: now, updatedAt: now, paidAt: now });
    return id;
  });
  const [captain, bima, citra] = people;
  return { captain, bima, citra, teamId };
}

/** A bucket in memory: it keeps what the browser puts, answers the server's signed GET, and records each DELETE. */
export function fakeBucket() {
  const objects = new Map<string, Uint8Array>();
  const deleted: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = decodeURIComponent(new URL(String(input)).pathname);
    if (init?.method === "DELETE") { deleted.push(path); objects.delete(path); return new Response(null, { status: 204 }); }
    const body = objects.get(path);
    return body ? new Response(body as BodyInit, { headers: { "content-length": String(body.length) } }) : new Response("NoSuchKey", { status: 404 });
  }));
  return { objects, deleted, put: (url: string, bytes: Uint8Array) => { objects.set(decodeURIComponent(new URL(url).pathname), bytes); } };
}
const pdf = (size = 4096) => { const bytes = new Uint8Array(size).fill(0x20); bytes.set([0x25, 0x50, 0x44, 0x46, 0x2d]); return bytes; };
const code = (promise: Promise<unknown>) => promise.then(() => "OK", (error) => error.data?.code as string);
const statement = (kind: "member" | "team", extra: object = {}) => ({ kind, name: "pernyataan.pdf", type: "application/pdf", size: 4096, ...extra });
/** Lets the deletes a mutation scheduled run. */
export const settle = async (t: Test) => { await new Promise((resolve) => setTimeout(resolve, 0)); await t.finishInProgressScheduledFunctions(); };
/** One finished request by `who`. */
export async function ask(store: ReturnType<typeof fakeBucket>, who: Account, kind: "member" | "team", bytes = pdf()) {
  const { url, withdrawalId } = await who.action(api.leagueWithdrawals.request, statement(kind, { size: bytes.length }));
  store.put(url, bytes);
  expect(await who.action(api.leagueWithdrawals.confirm, { withdrawalId })).toEqual({});
  return { url, withdrawalId: withdrawalId as Id<"leagueWithdrawals"> };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.parse("2026-12-20T10:00:00+07:00"));
  for (const [name, value] of Object.entries({ R2_ACCOUNT_ID: "acct123", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret", LEAGUE_SUBMISSIONS_BUCKET: "league-submissions" })) vi.stubEnv(name, value);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Tech League withdrawals", () => {
  it("takes a member's signed statement under the team's code, and the request then waits for staff", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, bima, citra } = await team(t);
    const { url, withdrawalId } = await ask(store, bima, "member");
    expect(decodeURIComponent(new URL(url).pathname)).toMatch(/^\/league-submissions\/2026-27\/K7M2Q9XA\/pengunduran\/anggota\/[0-9a-f-]{36}\.pdf$/);
    // The one who asked sees the request and its file; teammates do not see a member's request.
    expect(await bima.query(api.leagueWithdrawals.current, {})).toMatchObject({ locked: true, captain: false, withdrawnAt: null, member: { _id: withdrawalId, state: "waiting", own: true, file: { name: "pernyataan.pdf", size: 4096 } }, team: null });
    expect(await citra.query(api.leagueWithdrawals.current, {})).toMatchObject({ member: null, team: null });
    expect(await captain.query(api.leagueWithdrawals.current, {})).toMatchObject({ captain: true, member: null });
    // Asking does not take the member out: that waits for staff.
    expect(await t.run((ctx) => ctx.db.query("leagueTeamMembers").collect())).toHaveLength(3);
    // One waiting request at a time, and only its owner opens the statement.
    expect(await code(bima.action(api.leagueWithdrawals.request, statement("member")))).toBe("OPEN");
    expect(new URL(await bima.action(api.leagueWithdrawals.download, { withdrawalId })).searchParams.get("X-Amz-Expires")).toBe("300");
    expect(await code(captain.action(api.leagueWithdrawals.download, { withdrawalId }))).toBe("NOT_FOUND");
  });

  it("is for a locked team: the captain hands over first, only the captain withdraws the team, and an unregistered team just leaves", async () => {
    const t = setup();
    fakeBucket();
    const { captain, bima } = await team(t);
    expect(await code(captain.action(api.leagueWithdrawals.request, statement("member")))).toBe("CAPTAIN");
    expect(await code(bima.action(api.leagueWithdrawals.request, statement("team")))).toBe("FORBIDDEN");
    expect(await code(bima.mutation(api.league.leave, {}))).toBe("LOCKED");
    const loose = await team(t, { tag: "b", paid: false });
    expect(await loose.bima.query(api.leagueWithdrawals.current, {})).toMatchObject({ locked: false });
    expect(await code(loose.bima.action(api.leagueWithdrawals.request, statement("member")))).toBe("NOT_LOCKED");
    await loose.bima.mutation(api.league.leave, {});
    expect(await loose.bima.query(api.leagueWithdrawals.current, {})).toBeNull();
  });

  it("takes only a PDF up to 2 MB, by its bytes, and needs the bucket", async () => {
    const t = setup();
    const store = fakeBucket();
    const { bima } = await team(t);
    expect(await code(bima.action(api.leagueWithdrawals.request, statement("member", { type: "image/png", name: "surat.png" })))).toBe("VALIDATION");
    expect(await code(bima.action(api.leagueWithdrawals.request, statement("member", { size: 2 * 1024 * 1024 + 1 })))).toBe("VALIDATION");
    // A picture renamed to .pdf is refused once the server reads it, and no request exists.
    const { url, withdrawalId } = await bima.action(api.leagueWithdrawals.request, statement("member"));
    const fake = new Uint8Array(4096).fill(0x20); fake.set([0x89, 0x50, 0x4e, 0x47]);
    store.put(url, fake);
    expect((await bima.action(api.leagueWithdrawals.confirm, { withdrawalId })).error).toContain("bukan PDF");
    expect(await bima.query(api.leagueWithdrawals.current, {})).toMatchObject({ member: null });
    vi.stubEnv("LEAGUE_SUBMISSIONS_BUCKET", undefined);
    expect(await bima.query(api.leagueWithdrawals.current, {})).toMatchObject({ uploadsReady: false });
    expect(await code(bima.action(api.leagueWithdrawals.request, statement("member")))).toBe("UPLOADS_OFF");
  });

  it("lets the one who asked take a waiting request back, which deletes the statement", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, bima, citra } = await team(t);
    const { url, withdrawalId } = await ask(store, captain, "team");
    // Every member sees that the team asked to withdraw, and who asked; the file is the captain's.
    expect(await citra.query(api.leagueWithdrawals.current, {})).toMatchObject({ team: { state: "waiting", own: false, file: null, by: "Nama kapten-a" } });
    expect(await code(bima.mutation(api.leagueWithdrawals.cancel, { withdrawalId }))).toBe("NOT_FOUND");
    await captain.mutation(api.leagueWithdrawals.cancel, { withdrawalId });
    await settle(t);
    expect(store.deleted).toEqual([decodeURIComponent(new URL(url).pathname)]);
    expect(await captain.query(api.leagueWithdrawals.current, {})).toMatchObject({ team: null });
    // Taken back, the captain may ask again.
    await ask(store, captain, "team");
    await settle(t);
  });
});
