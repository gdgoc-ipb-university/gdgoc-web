/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { leagueSeason } from "../src/lib/league-team";

// Reviewing registration documents team by team (#681): the team list (`reviewTeams`) and one team (`reviewTeam`).

const modules = import.meta.glob("./**/*.ts");
function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return t; }
type Test = ReturnType<typeof setup>;
const code = (promise: Promise<unknown>) => promise.then(() => "OK", (error) => error.data?.code as string);
const minute = 60_000;

async function account(t: Test, email: string, { participant = true, member = false } = {}) {
  const now = Date.now();
  const user = await t.mutation(components.betterAuth.adapter.create, { input: { model: "user", data: { name: email.split("@")[0], email, emailVerified: true, createdAt: now, updatedAt: now } } });
  const session = await t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: now + 90 * 86400000, createdAt: now, updatedAt: now } } });
  const fullName = `Nama ${email.split("@")[0]}`;
  if (participant) await t.run((ctx) => ctx.db.insert("leagueParticipants", { ownerId: user._id, season: leagueSeason, fullName, institutionKind: "school", campus: "SMAN 1 Bogor", studyProgram: "IPA", completedAt: now, updatedAt: now }));
  if (member) await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: user._id, fullName, campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: now, memberType: "member", completedAt: now }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}

/** A team of `size` participants named after `tag`, created `ago` minutes back. */
async function team(t: Test, tag: string, { size = 2, track = "software" as "software" | "uiux" | "business", withdrawn = false } = {}) {
  const people: Awaited<ReturnType<typeof account>>[] = [];
  for (let index = 0; index < size; index++) people.push(await account(t, `${tag}-${index}@example.com`));
  const now = Date.now();
  const teamId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("leagueTeams", {
      season: leagueSeason, name: `Tim ${tag}`, track, code: `C${tag.toUpperCase().padEnd(5, "X")}`, inviteToken: `INV${tag.toUpperCase().padEnd(5, "X")}`,
      captainId: people[0].id, createdBy: people[0].id, createdAt: now, updatedAt: now, ...(withdrawn ? { withdrawnAt: now } : {}),
    });
    for (const person of people) await ctx.db.insert("leagueTeamMembers", { teamId: id, season: leagueSeason, ownerId: person.id, joinedAt: now });
    return id;
  });
  return { teamId, people };
}

/** A stored document of one member, waiting unless `review` says otherwise, uploaded `at`. */
const stored = (t: Test, teamId: Id<"leagueTeams">, ownerId: string, kind: string, review: "waiting" | "accepted" | "again", at = Date.now(), reason?: string) =>
  t.run((ctx) => ctx.db.insert("leagueDocuments", {
    teamId, season: leagueSeason, ownerId, kind, format: "jpg", key: `k/${ownerId}/${kind}`, name: `${kind}.jpg`, type: "image/jpeg", size: 2048,
    status: "stored", sha256: "0".repeat(64), review, ...(reason ? { reason } : {}), createdBy: ownerId, createdAt: at, checkedAt: at,
  }));

const list = { search: "", state: "all" as const, track: "all", page: 1, pageSize: 25 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.parse("2026-12-10T10:00:00+07:00"));
  vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("documents reviewed per team", () => {
  it("lists each team once, by where its documents stand, the longest wait first, and counts each state", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", { participant: false, member: true });
    const start = Date.now();
    const late = await team(t, "late");
    const early = await team(t, "early", { track: "uiux" });
    const asked = await team(t, "asked");
    const done = await team(t, "done");
    await team(t, "empty", { size: 3 }); // nothing uploaded yet
    const gone = await team(t, "gone", { withdrawn: true });
    await stored(t, late.teamId, late.people[0].id, "pelajar", "waiting", start + 30 * minute);
    await stored(t, early.teamId, early.people[1].id, "twibbon", "waiting", start + 10 * minute);
    await stored(t, early.teamId, early.people[0].id, "pelajar", "accepted", start);
    await stored(t, asked.teamId, asked.people[0].id, "instagram", "again", start, "Terpotong.");
    for (const person of done.people) for (const kind of ["pelajar", "instagram", "twibbon"]) await stored(t, done.teamId, person.id, kind, "accepted");
    await stored(t, gone.teamId, gone.people[0].id, "pelajar", "waiting", start);
    // A paid team: "Diterima" once every document is accepted too.
    await t.run((ctx) => ctx.db.insert("leaguePayments", { teamId: done.teamId, season: leagueSeason, reference: "TL-1", status: "paid", method: "qris", amount: 71000, wave: "early", startedBy: done.people[0].id, createdAt: start, updatedAt: start, paidAt: start }));

    const all = await owner.query(api.leagueDocuments.reviewTeams, list);
    expect(all.counts).toEqual({ waiting: 2, again: 1, missing: 1, accepted: 1, withdrawn: 1 });
    expect(all).toMatchObject({ all: 6, total: 6, page: 1, pageCount: 1 });
    // What waits longest first, then by name.
    expect(all.rows.map((row) => [row.name, row.state])).toEqual([
      ["Tim early", "waiting"], ["Tim late", "waiting"], ["Tim asked", "again"], ["Tim done", "accepted"], ["Tim empty", "missing"], ["Tim gone", "withdrawn"],
    ]);
    expect(all.rows.find((row) => row.name === "Tim early")).toMatchObject({ trackName: "UI/UX Design", members: 2, documents: { needed: 6, accepted: 1, waiting: 1, again: 0, missing: 4 }, waitingSince: start + 10 * minute, paid: false, accepted: false });
    expect(all.rows.find((row) => row.name === "Tim done")).toMatchObject({ paid: true, accepted: true, waitingSince: null });

    const waiting = await owner.query(api.leagueDocuments.reviewTeams, { ...list, state: "waiting" });
    expect(waiting.rows.map((row) => row.name)).toEqual(["Tim early", "Tim late"]);
    expect(waiting.total).toBe(2);
    expect((await owner.query(api.leagueDocuments.reviewTeams, { ...list, track: "uiux" })).rows.map((row) => row.name)).toEqual(["Tim early"]);
    // Pages, and a page past the end comes back as the last one.
    const second = await owner.query(api.leagueDocuments.reviewTeams, { ...list, page: 9, pageSize: 10 });
    expect(second).toMatchObject({ page: 1, pageCount: 1 });
    expect((await owner.query(api.leagueDocuments.reviewTeams, { ...list, pageSize: 10 })).rows).toHaveLength(6);
  });

  it("finds a team by its name, its code or a member's name", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", { participant: false, member: true });
    await team(t, "rimba");
    const kopi = await team(t, "kopi");
    const find = async (search: string) => (await owner.query(api.leagueDocuments.reviewTeams, { ...list, search })).rows.map((row) => row.name);
    expect(await find("RIMBA")).toEqual(["Tim rimba"]);
    expect(await find("ckopi")).toEqual(["Tim kopi"]);
    expect(await find("Nama kopi-1")).toEqual(["Tim kopi"]);
    expect(await find("tidak ada")).toEqual([]);
    expect(kopi.people).toHaveLength(2);
  });

  it("shows one team's members with their own documents, the team's papers, and the next team waiting", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", { participant: false, member: true });
    const start = Date.now();
    const first = await team(t, "satu", { size: 3 });
    const next = await team(t, "dua");
    const [captain, bima] = first.people;
    const card = await stored(t, first.teamId, bima.id, "pelajar", "again", start, "Buram.");
    await stored(t, first.teamId, captain.id, "twibbon", "waiting", start);
    await stored(t, next.teamId, next.people[0].id, "pelajar", "waiting", start + minute);
    await t.run((ctx) => ctx.db.insert("leagueWithdrawals", { teamId: first.teamId, season: leagueSeason, ownerId: bima.id, kind: "member", key: "w", name: "surat.pdf", size: 100, state: "waiting", createdAt: start, checkedAt: start }));
    // The captain asking to remove a member (#672) names that member.
    await t.run((ctx) => ctx.db.insert("leagueWithdrawals", { teamId: first.teamId, season: leagueSeason, ownerId: captain.id, kind: "removal", targetId: first.people[2].id, captainReason: "Tidak aktif.", key: "r", name: "keluar.pdf", size: 100, state: "waiting", createdAt: start, checkedAt: start }));

    const seen = (await owner.query(api.leagueDocuments.reviewTeam, { code: "csatux" }))!;
    expect(seen).toMatchObject({ name: "Tim satu", code: "CSATUX", trackName: "Software Development", own: false, paid: false, accepted: false, state: "waiting", next: "CDUAXX" });
    expect(seen.progress).toMatchObject({ needed: 9, waiting: 1, again: 1, missing: 7 });
    expect(seen.members.map((member) => [member.name, member.captain, member.memberPage])).toEqual([["Nama satu-0", true, false], ["Nama satu-1", false, false], ["Nama satu-2", false, false]]);
    expect(seen.members[1].documents).toEqual([
      { kind: "pelajar", label: "Bukti pelajar atau mahasiswa aktif", file: { _id: card, name: "pelajar.jpg", size: 2048, format: "jpg", review: "again", reason: "Buram.", uploadedAt: start, reviewedAt: null, reviewedBy: null } },
      { kind: "instagram", label: "Bukti mengikuti Instagram @gdgoc.ipb", file: null },
      { kind: "twibbon", label: "Bukti unggahan twibbon", file: null },
    ]);
    expect(seen.papers).toEqual([
      { _id: expect.any(String), kind: "member", state: "waiting", member: "Nama satu-1", target: null, askedAt: start, decidedAt: null, reason: null },
      { _id: expect.any(String), kind: "removal", state: "waiting", member: "Nama satu-0", target: "Nama satu-2", askedAt: start, decidedAt: null, reason: null },
    ]);
    expect(await owner.query(api.leagueDocuments.reviewTeam, { code: "NOPE00" })).toBeNull();
    // The last team waiting has no next one.
    expect((await owner.query(api.leagueDocuments.reviewTeam, { code: "CDUAXX" }))!.next).toBe("CSATUX");
  });

  it("accepts one member's waiting documents at once, leaving one asked again, and logs each", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", { participant: false, member: true });
    const member = await account(t, "biasa@example.com", { participant: false, member: true });
    const { teamId, people } = await team(t, "terima", { size: 2 });
    const [captain, bima] = people;
    const first = await stored(t, teamId, bima.id, "pelajar", "waiting");
    const second = await stored(t, teamId, bima.id, "instagram", "waiting");
    const asked = await stored(t, teamId, bima.id, "twibbon", "again", Date.now(), "Buram.");
    const captains = await stored(t, teamId, captain.id, "pelajar", "waiting");
    expect(await code(member.mutation(api.leagueDocuments.acceptMember, { teamId, ownerId: bima.id }))).toBe("FORBIDDEN");
    expect(await owner.mutation(api.leagueDocuments.acceptMember, { teamId, ownerId: bima.id })).toBe(2);
    const review = async (id: Id<"leagueDocuments">) => (await t.run((ctx) => ctx.db.get(id)))!.review;
    expect([await review(first), await review(second), await review(asked), await review(captains)]).toEqual(["accepted", "accepted", "again", "waiting"]);
    expect((await t.run((ctx) => ctx.db.query("accessLog").collect())).map((row) => [row.targetId, row.change, row.to])).toEqual([[bima.id, "leagueDocumentReview", "accepted"], [bima.id, "leagueDocumentReview", "accepted"]]);
    // Someone not in the team, and the reviewer's own team, are refused.
    expect(await code(owner.mutation(api.leagueDocuments.acceptMember, { teamId, ownerId: member.id }))).toBe("NOT_FOUND");
    await t.run((ctx) => ctx.db.insert("leagueTeamMembers", { teamId, season: leagueSeason, ownerId: owner.id, joinedAt: Date.now() }));
    expect(await code(owner.mutation(api.leagueDocuments.acceptMember, { teamId, ownerId: captain.id }))).toBe("FORBIDDEN");
  });

  it("is for reviewers only, and tells a reviewer which team is their own", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", { member: true });
    const member = await account(t, "biasa@example.com", { participant: false, member: true });
    const mine = await team(t, "milik");
    expect(await code(member.query(api.leagueDocuments.reviewTeams, list))).toBe("FORBIDDEN");
    expect(await code(member.query(api.leagueDocuments.reviewTeam, { code: "CMILIK" }))).toBe("FORBIDDEN");
    await t.run((ctx) => ctx.db.insert("leagueTeamMembers", { teamId: mine.teamId, season: leagueSeason, ownerId: owner.id, joinedAt: Date.now() }));
    const seen = (await owner.query(api.leagueDocuments.reviewTeam, { code: "CMILIK" }))!;
    expect(seen.own).toBe(true);
    expect(seen.members.find((row) => row.you)?.memberPage).toBe(true);
  });
});
