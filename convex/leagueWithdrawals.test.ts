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
/** Every team on one page of the staff list (`leagueStaff.teams`, #684). */
const allTeams = { search: "", track: "all", standing: "all" as const, registration: "all" as const, page: 1, pageSize: 100 };
/** Every request on one page of the staff list (#787). */
const allRequests = { search: "", state: "all" as const, page: 1, pageSize: 100 };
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

  /** An owner with a member profile, who is staff. */
  async function staff(t: Test, email = "owner@example.com") {
    vi.stubEnv("APPRECIATION_ADMIN_EMAILS", email);
    const who = await account(t, email);
    await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: who.id, fullName: "Nama owner", campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: Date.now(), memberType: "member", completedAt: Date.now() }));
    return who;
  }
  /** A stored registration document for one member, so a confirmed leave has something to delete. */
  const documentFor = (t: Test, teamId: Id<"leagueTeams">, ownerId: string) => t.run((ctx) => ctx.db.insert("leagueDocuments", {
    teamId, season: leagueSeason, ownerId, kind: "pelajar", format: "jpg", key: `2026-27/K7M2Q9XA/dokumen/${ownerId}/pelajar/x.jpg`, name: "ktm.jpg", type: "image/jpeg", size: 2048, status: "stored", review: "waiting", sha256: "a".repeat(64), createdBy: ownerId, createdAt: Date.now(), checkedAt: Date.now(),
  }));

  it("lets staff confirm a member's request, which takes them out of the team with their documents, and logs it", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, bima, citra, teamId } = await team(t);
    await documentFor(t, teamId, bima.id);
    const { withdrawalId } = await ask(store, bima, "member");
    const owner = await staff(t);
    // Only staff see the list, decide and open the statement; opening it is logged under the team's code.
    expect(await code(captain.query(api.leagueWithdrawals.staffList, allRequests))).not.toBe("OK");
    expect(await code(citra.mutation(api.leagueWithdrawals.decide, { withdrawalId, decision: "confirmed" }))).not.toBe("OK");
    expect((await owner.query(api.leagueWithdrawals.staffList, allRequests)).rows).toMatchObject([{ _id: withdrawalId, kind: "member", state: "waiting", member: "Nama bima-a", team: { name: "Tim a", code: "K7M2Q9XA", paid: true, members: 3 } }]);
    expect(new URL(await owner.action(api.leagueWithdrawals.download, { withdrawalId })).searchParams.get("response-content-disposition")).toContain("K7M2Q9XA_PENGUNDURAN-ANGGOTA_Nama-bima-a.pdf");
    await owner.mutation(api.leagueWithdrawals.decide, { withdrawalId, decision: "confirmed" });
    await settle(t);
    // Bima is out, the documents went with them, and the team keeps its captain.
    expect((await t.run((ctx) => ctx.db.query("leagueTeamMembers").collect())).map((row) => row.ownerId).sort()).toEqual([captain.id, citra.id].sort());
    expect(await t.run((ctx) => ctx.db.query("leagueDocuments").collect())).toEqual([]);
    expect(store.deleted).toContain(`/league-submissions/2026-27/K7M2Q9XA/dokumen/${bima.id}/pelajar/x.jpg`);
    expect(await bima.query(api.leagueWithdrawals.current, {})).toBeNull();
    expect((await t.run((ctx) => ctx.db.get(teamId)))!.captainId).toBe(captain.id);
    // Decided once: a second decision is refused, and the one who asked can no longer take it back.
    expect(await code(owner.mutation(api.leagueWithdrawals.decide, { withdrawalId, decision: "refused", reason: "Terlambat." }))).toBe("DECIDED");
    expect(await code(bima.mutation(api.leagueWithdrawals.cancel, { withdrawalId }))).toBe("DECIDED");
    expect((await t.run((ctx) => ctx.db.query("accessLog").collect())).map((row) => [row.change, row.actorId, row.targetId, row.from, row.to])).toEqual([
      ["leagueWithdrawalDownload", owner.id, bima.id, "Pengunduran diri anggota · Nama bima-a, tim “Tim a”", "K7M2Q9XA_PENGUNDURAN-ANGGOTA_Nama-bima-a.pdf"],
      ["leagueWithdrawalDecision", owner.id, bima.id, "Pengunduran diri anggota · Nama bima-a, tim “Tim a”", "confirmed"],
    ]);
  });

  it("gives staff a page of requests by state, found by team, code or name, with counts after the search (#787)", async () => {
    const t = setup();
    const store = fakeBucket();
    const asked: Id<"leagueWithdrawals">[] = [];
    for (const tag of ["a", "b", "c"]) asked.push((await ask(store, (await team(t, { tag })).bima, "member")).withdrawalId);
    // Asked a minute apart, team a first.
    await t.run(async (ctx) => { for (const [index, id] of asked.entries()) await ctx.db.patch(id, { checkedAt: Date.now() + index * 60_000 }); });
    const owner = await staff(t);
    await owner.mutation(api.leagueWithdrawals.decide, { withdrawalId: asked[1], decision: "refused", reason: "Surat belum ditandatangani." });
    const list = { search: "", state: "all" as "all" | "waiting" | "confirmed" | "refused", page: 1, pageSize: 2 };
    const page = (args: Partial<typeof list>) => owner.query(api.leagueWithdrawals.staffList, { ...list, ...args });
    const ids = (result: { rows: { _id: string }[] }) => result.rows.map((row) => row._id);
    // The waiting ones first, the oldest at the top, then the decided ones.
    const first = await page({});
    expect(first).toMatchObject({ requests: 3, waiting: 2, counts: { all: 3, waiting: 2, confirmed: 0, refused: 1 }, total: 3, page: 1, pageSize: 2, pageCount: 2 });
    expect(ids(first)).toEqual([asked[0], asked[2]]);
    // @ts-expect-error Only the old Convex client sends {}.
    expect(await owner.query(api.leagueWithdrawals.staffList, {})).toEqual([...first.rows, ...(await page({ page: 2 })).rows]);
    expect(await page({ page: 2 })).toMatchObject({ page: 2, rows: [{ _id: asked[1], state: "refused", decidedBy: "Nama owner", team: { name: "Tim b", members: 3, paid: true } }] });
    // A page past the end comes back as the last one.
    expect(await page({ page: 7 })).toMatchObject({ page: 2, pageCount: 2 });
    expect(await page({ state: "waiting", page: 2 })).toMatchObject({ total: 2, page: 1, pageCount: 1 });
    // The search narrows before the page is cut and the counts follow it; `requests` and `waiting` do not.
    expect(await page({ search: "Tim c" })).toMatchObject({ requests: 3, waiting: 2, total: 1, counts: { all: 1, waiting: 1, refused: 0 }, rows: [{ _id: asked[2] }] });
    expect(ids(await page({ search: "k7m2q9xb" }))).toEqual([asked[1]]);
    expect(await page({ search: "bima-a" })).toMatchObject({ rows: [{ _id: asked[0], member: "Nama bima-a" }] });
    expect(await page({ state: "refused", search: "bima-a" })).toMatchObject({ total: 0, rows: [], counts: { all: 1, refused: 0 } });
    // A member without "Putuskan pengunduran diri" is refused.
    const member = await account(t, "member@example.com");
    await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: member.id, fullName: "Nama member", campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: Date.now(), memberType: "member", completedAt: Date.now() }));
    expect(await code(member.query(api.leagueWithdrawals.staffList, list))).toBe("FORBIDDEN");
  });

  it("refuses with a reason the one who asked reads, and they may ask again", async () => {
    const t = setup();
    const store = fakeBucket();
    const { bima } = await team(t);
    const { withdrawalId } = await ask(store, bima, "member");
    const owner = await staff(t);
    expect(await code(owner.mutation(api.leagueWithdrawals.decide, { withdrawalId, decision: "refused", reason: "  " }))).toBe("VALIDATION");
    expect(await code(owner.mutation(api.leagueWithdrawals.decide, { withdrawalId, decision: "refused", reason: "x".repeat(301) }))).toBe("VALIDATION");
    await owner.mutation(api.leagueWithdrawals.decide, { withdrawalId, decision: "refused", reason: "Surat belum   ditandatangani." });
    expect(await bima.query(api.leagueWithdrawals.current, {})).toMatchObject({ member: { state: "refused", reason: "Surat belum ditandatangani." } });
    expect(await t.run((ctx) => ctx.db.query("leagueTeamMembers").collect())).toHaveLength(3);
    const again = await ask(store, bima, "member");
    expect(await bima.query(api.leagueWithdrawals.current, {})).toMatchObject({ member: { _id: again.withdrawalId, state: "waiting" } });
    expect((await owner.query(api.leagueWithdrawals.staffList, allRequests)).rows.map((row) => row.state)).toEqual(["waiting", "refused"]);
  });

  it("marks a team withdrawn on confirm: it keeps its record, cannot hand in works, and is not Diterima", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, bima, teamId } = await team(t);
    const member = await ask(store, bima, "member");
    const { withdrawalId } = await ask(store, captain, "team");
    const owner = await staff(t);
    await owner.mutation(api.leagueWithdrawals.decide, { withdrawalId, decision: "confirmed" });
    const kept = (await t.run((ctx) => ctx.db.get(teamId)))!;
    expect(kept.withdrawnAt).toBe(Date.now());
    expect(await t.run((ctx) => ctx.db.query("leagueTeamMembers").collect())).toHaveLength(3);
    // The member's own waiting request closes with the team's.
    expect((await t.run((ctx) => ctx.db.get(member.withdrawalId)))!.state).toBe("cancelled");
    const mine = await bima.query(api.league.mine, {});
    expect(mine.eligible && mine.team).toMatchObject({ withdrawnAt: kept.withdrawnAt, accepted: false });
    expect((await owner.query(api.leagueStaff.teams, allTeams)).rows.find((row) => row._id === teamId)).toMatchObject({ withdrawnAt: kept.withdrawnAt });
    vi.setSystemTime(Date.parse("2026-12-22T10:00:00+07:00"));
    expect(await code(captain.mutation(api.leagueSubmissions.save, { base: 0, links: [], files: [], accepted: true }))).toBe("WITHDRAWN");
    expect(await code(captain.action(api.leagueWithdrawals.request, statement("team")))).toBe("WITHDRAWN");
  });

  it("keeps staff from deciding on their own team's request", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, bima, teamId } = await team(t);
    const { withdrawalId } = await ask(store, bima, "member");
    vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "kapten-a@example.com");
    await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: captain.id, fullName: "Nama kapten", campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: Date.now(), memberType: "member", completedAt: Date.now() }));
    expect(await code(captain.mutation(api.leagueWithdrawals.decide, { withdrawalId, decision: "confirmed" }))).toBe("FORBIDDEN");
    expect((await t.run((ctx) => ctx.db.get(teamId)))!.withdrawnAt).toBeUndefined();
  });
});

describe("a captain's request to remove a member of a registered team (#672, D28)", () => {
  async function staff(t: Test) {
    vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
    const who = await account(t, "owner@example.com");
    await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: who.id, fullName: "Nama owner", campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: Date.now(), memberType: "member", completedAt: Date.now() }));
    return who;
  }
  const rowOf = async (t: Test, ownerId: string) => (await t.run((ctx) => ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", ownerId).eq("season", leagueSeason)).first()))!._id;
  const removal = (memberId: Id<"leagueTeamMembers">, reason = "Tidak pernah ikut mengerjakan karya.") => statement("member", { kind: "removal", memberId, reason });
  async function askRemoval(store: ReturnType<typeof fakeBucket>, captain: Account, memberId: Id<"leagueTeamMembers">, reason?: string) {
    const { url, withdrawalId } = await captain.action(api.leagueWithdrawals.request, removal(memberId, reason));
    store.put(url, pdf());
    expect(await captain.action(api.leagueWithdrawals.confirm, { withdrawalId })).toEqual({});
    return { url, withdrawalId: withdrawalId as Id<"leagueWithdrawals"> };
  }

  it("takes the captain's reason and statement, shows it waiting to the captain and the member, and pins it for staff", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, bima, citra, teamId } = await team(t);
    const bimaRow = await rowOf(t, bima.id);
    expect(await code(citra.action(api.leagueWithdrawals.request, removal(bimaRow)))).toBe("FORBIDDEN");
    expect(await code(captain.action(api.leagueWithdrawals.request, removal(bimaRow, "  ")))).toBe("VALIDATION");
    expect(await code(captain.action(api.leagueWithdrawals.request, removal(bimaRow, "x".repeat(301))))).toBe("VALIDATION");
    expect(await code(captain.action(api.leagueWithdrawals.request, removal(await rowOf(t, captain.id))))).toBe("NOT_FOUND");
    const { withdrawalId } = await askRemoval(store, captain, bimaRow);
    expect(await code(captain.action(api.leagueWithdrawals.request, removal(bimaRow)))).toBe("OPEN");

    // Asking changes nothing yet: Bima stays until staff confirm.
    expect(await t.run((ctx) => ctx.db.query("leagueTeamMembers").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect())).toHaveLength(3);
    expect((await captain.query(api.leagueWithdrawals.current, {}))!.removals).toMatchObject([
      { _id: withdrawalId, state: "waiting", member: "Nama bima-a", memberId: bimaRow, captainReason: "Tidak pernah ikut mengerjakan karya.", own: true, file: { name: "pernyataan.pdf" } },
    ]);
    expect((await bima.query(api.leagueWithdrawals.current, {}))!.removals).toMatchObject([{ state: "waiting", member: "Nama bima-a", captainReason: null, file: null }]);
    expect((await citra.query(api.leagueWithdrawals.current, {}))!.removals).toEqual([]);

    const owner = await staff(t);
    expect((await owner.query(api.leagueStaff.teams, allTeams)).rows.find((row) => row._id === teamId)!.pendingRemovals).toEqual([{
      withdrawalId, ownerId: bima.id, member: "Nama bima-a", captain: "Nama kapten-a", reason: "Tidak pernah ikut mengerjakan karya.", askedAt: Date.now(), file: { name: "pernyataan.pdf", size: 4096 },
    }]);
    expect((await owner.query(api.leagueWithdrawals.staffList, allRequests)).rows).toMatchObject([{ _id: withdrawalId, kind: "removal", state: "waiting", member: "Nama kapten-a", target: "Nama bima-a", captainReason: "Tidak pernah ikut mengerjakan karya." }]);
  });

  it("takes the member out once staff confirm, as the captain's own removal does, and unpins the team", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, bima, teamId } = await team(t);
    const { withdrawalId } = await askRemoval(store, captain, await rowOf(t, bima.id));
    const owner = await staff(t);
    await owner.mutation(api.leagueWithdrawals.decide, { withdrawalId, decision: "confirmed" });
    expect(await bima.query(api.league.mine, {})).toMatchObject({ team: null, removal: { teamName: "Tim a", captainName: "Nama kapten-a", at: Date.now() } });
    const kept = (await t.run((ctx) => ctx.db.get(teamId)))!;
    expect(kept.inviteToken).not.toBe("INVITE2a");
    expect(kept.captainId).toBe(captain.id);
    expect((await owner.query(api.leagueStaff.teams, allTeams)).rows.find((row) => row._id === teamId)!.pendingRemovals).toEqual([]);
    expect((await owner.query(api.leagueWithdrawals.staffList, allRequests)).rows).toMatchObject([{ _id: withdrawalId, state: "confirmed", decidedBy: "Nama owner" }]);
  });

  it("changes nothing when staff refuse, tells the captain why, and lets the captain take a request back", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, bima, citra, teamId } = await team(t);
    const bimaRow = await rowOf(t, bima.id);
    const { withdrawalId } = await askRemoval(store, captain, bimaRow);
    const owner = await staff(t);
    await owner.mutation(api.leagueWithdrawals.decide, { withdrawalId, decision: "refused", reason: "Surat belum ditandatangani." });
    expect(await t.run((ctx) => ctx.db.query("leagueTeamMembers").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect())).toHaveLength(3);
    expect((await t.run((ctx) => ctx.db.get(teamId)))!.inviteToken).toBe("INVITE2a");
    expect((await captain.query(api.leagueWithdrawals.current, {}))!.removals).toMatchObject([{ state: "refused", reason: "Surat belum ditandatangani.", member: "Nama bima-a" }]);
    // The member sees nothing once it is refused.
    expect((await bima.query(api.leagueWithdrawals.current, {}))!.removals).toEqual([]);

    const again = await askRemoval(store, captain, await rowOf(t, citra.id));
    await captain.mutation(api.leagueWithdrawals.cancel, { withdrawalId: again.withdrawalId });
    await settle(t);
    expect(store.deleted).toEqual([decodeURIComponent(new URL(again.url).pathname)]);
  });

  it("is for registered teams only, waits on a member's own request, and goes stale when the member or the captain changes", async () => {
    const t = setup();
    const store = fakeBucket();
    const open = await team(t, { tag: "b", paid: false });
    expect(await code(open.captain.action(api.leagueWithdrawals.request, removal(await rowOf(t, open.bima.id))))).toBe("NOT_LOCKED");

    const { captain, bima, citra } = await team(t);
    const own = await ask(store, bima, "member");
    expect(await code(captain.action(api.leagueWithdrawals.request, removal(await rowOf(t, bima.id))))).toBe("OPEN");
    // Confirming one request about a member closes any other about them.
    const owner = await staff(t);
    const removeCitra = await askRemoval(store, captain, await rowOf(t, citra.id));
    await citra.action(api.leagueWithdrawals.request, statement("member")).then(({ url, withdrawalId }) => { store.put(url, pdf()); return citra.action(api.leagueWithdrawals.confirm, { withdrawalId }); });
    await owner.mutation(api.leagueWithdrawals.decide, { withdrawalId: removeCitra.withdrawalId, decision: "confirmed" });
    expect((await owner.query(api.leagueWithdrawals.staffList, allRequests)).rows.filter((row) => row.state === "waiting").map((row) => row._id)).toEqual([own.withdrawalId]);

    // A request from someone who handed the captaincy over is stale.
    await owner.mutation(api.leagueWithdrawals.decide, { withdrawalId: own.withdrawalId, decision: "refused", reason: "Diganti kapten." });
    const stale = await askRemoval(store, captain, await rowOf(t, bima.id));
    await captain.mutation(api.league.handOver, { memberId: await rowOf(t, bima.id) });
    expect(await code(owner.mutation(api.leagueWithdrawals.decide, { withdrawalId: stale.withdrawalId, decision: "confirmed" }))).toBe("STALE");
  });
});
