/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { leagueSeason, teamsCsv } from "../src/lib/league-team";

// The Tech League staff page (#684): one page of the season's teams, the tab counts, and every team for the CSV.

const modules = import.meta.glob("./**/*.ts");
function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return t; }
type Test = ReturnType<typeof setup>;
const hour = 3_600_000;

async function account(t: Test, email: string, { participant = true, member = false, name = `Nama ${email.split("@")[0]}` } = {}) {
  const now = Date.now();
  const user = await t.mutation(components.betterAuth.adapter.create, { input: { model: "user", data: { name: email.split("@")[0], email, emailVerified: true, createdAt: now, updatedAt: now } } });
  const session = await t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: now + 90 * 86400000, createdAt: now, updatedAt: now } } });
  if (participant) await t.run((ctx) => ctx.db.insert("leagueParticipants", { ownerId: user._id, season: leagueSeason, fullName: name, institutionKind: "school", campus: "SMAN 1 Bogor", studyProgram: "IPA", completedAt: now, updatedAt: now }));
  if (member) await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: user._id, fullName: name, campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: now, memberType: "member", completedAt: now }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}

type TeamOptions = { size?: number; track?: "software" | "uiux" | "business"; captain?: boolean; payBy?: number; imported?: boolean; withdrawn?: boolean; submitted?: boolean };
/** A team of `size` participants named after `tag`, its captain the first; `payBy` gives it "Daftar"'s lock. */
async function team(t: Test, tag: string, { size = 2, track = "software", captain = true, payBy, imported, withdrawn, submitted }: TeamOptions = {}) {
  const people: Awaited<ReturnType<typeof account>>[] = [];
  for (let index = 0; index < size; index++) people.push(await account(t, `${tag}-${index}@example.com`));
  const now = Date.now();
  const teamId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("leagueTeams", {
      season: leagueSeason, name: `Tim ${tag}`, track, code: `C${tag.toUpperCase().padEnd(7, "X")}`, inviteToken: `I${tag.toUpperCase().padEnd(7, "X")}`,
      ...(captain ? { captainId: people[0].id } : {}), createdBy: people[0].id, createdAt: now, updatedAt: now,
      ...(payBy ? { registrationLock: { wave: "early" as const, price: 70000, payBy, lockedAt: now - hour, lockedBy: people[0].id, termsAcceptedAt: now - hour, guidebookAccepted: true } } : {}),
      ...(imported ? { registration: { paid: false, importedAt: now, importedBy: "staff" } } : {}),
      ...(withdrawn ? { withdrawnAt: now } : {}), ...(submitted ? { submittedAt: now } : {}),
    });
    for (const person of people) await ctx.db.insert("leagueTeamMembers", { teamId: id, season: leagueSeason, ownerId: person.id, joinedAt: now });
    return id;
  });
  return { teamId, people };
}

const pay = (t: Test, teamId: Id<"leagueTeams">, startedBy: string, reference: string, at = Date.now()) =>
  t.run((ctx) => ctx.db.insert("leaguePayments", { teamId, season: leagueSeason, reference, status: "paid", method: "qris", amount: 71000, wave: "early", startedBy, createdAt: at, updatedAt: at, paidAt: at }));
const removal = (t: Test, teamId: Id<"leagueTeams">, captainId: string, targetId: string, at: number) =>
  t.run((ctx) => ctx.db.insert("leagueWithdrawals", { teamId, season: leagueSeason, ownerId: captainId, kind: "removal", targetId, captainReason: "Tidak pernah hadir.", key: `r/${targetId}`, name: "keluar.pdf", size: 2048, state: "waiting", createdAt: at, checkedAt: at }));

const list = { search: "", track: "all", standing: "all" as const, registration: "all" as const, page: 1, pageSize: 25 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.parse("2026-12-10T10:00:00+07:00"));
  vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("the season's teams for staff", () => {
  it("counts each registration state, filters by track, standing and registration, and pages", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", { participant: false, member: true });
    const now = Date.now();
    const paid = await team(t, "lunas", { size: 3, payBy: now + 24 * hour });
    await pay(t, paid.teamId, paid.people[0].id, "TL-1");
    await team(t, "tunggu", { payBy: now + 24 * hour });
    await team(t, "lewat", { payBy: now - hour });
    await team(t, "impor", { imported: true, track: "uiux" });
    await team(t, "sendiri", { size: 1 });
    await team(t, "yatim", { captain: false, track: "business" });

    const all = await owner.query(api.leagueStaff.teams, list);
    expect(all.counts).toEqual({ none: 2, pending: 2, lapsed: 1, paid: 1 });
    expect(all).toMatchObject({ all: 6, total: 6, page: 1, pageCount: 1 });
    // By track, then by name.
    expect(all.rows.map((row) => [row.name, row.registration, row.standing])).toEqual([
      ["Tim yatim", "none", "flagged"], ["Tim lewat", "lapsed", "complete"], ["Tim lunas", "paid", "complete"], ["Tim sendiri", "none", "forming"], ["Tim tunggu", "pending", "complete"], ["Tim impor", "pending", "complete"],
    ]);
    expect(all.season).toEqual({
      teams: 6, people: 12,
      tracks: [
        { track: "software", name: "Software Development", teams: 4, paid: 1, forming: 1 },
        { track: "uiux", name: "UI/UX Design", teams: 1, paid: 0, forming: 0 },
        { track: "business", name: "Business Plan", teams: 1, paid: 0, forming: 0 },
      ],
    });

    const pending = await owner.query(api.leagueStaff.teams, { ...list, registration: "pending" });
    expect(pending.rows.map((row) => row.name)).toEqual(["Tim tunggu", "Tim impor"]);
    expect(pending).toMatchObject({ all: 6, total: 2 });
    const software = await owner.query(api.leagueStaff.teams, { ...list, track: "software", standing: "complete" });
    expect(software.rows.map((row) => row.name)).toEqual(["Tim lewat", "Tim lunas", "Tim tunggu"]);
    // The counts follow the track and standing, not the registration tab.
    expect(software.counts).toEqual({ none: 0, pending: 1, lapsed: 1, paid: 1 });
    // Pages, and a page past the end comes back as the last one.
    const last = await owner.query(api.leagueStaff.teams, { ...list, page: 9, pageSize: 10 });
    expect(last).toMatchObject({ page: 1, pageCount: 1 });
    const small = await owner.query(api.leagueStaff.teams, { ...list, page: 9, pageSize: 2 });
    expect(small).toMatchObject({ page: 3, pageCount: 3, pageSize: 2 });
    expect(small.rows.map((row) => row.name)).toEqual(["Tim tunggu", "Tim impor"]);
  });

  it("gives a row's lock, documents, captain contact and members, linking only members", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", { participant: false, member: true });
    const now = Date.now();
    const done = await team(t, "rampung", { payBy: now + 24 * hour });
    await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: done.people[1].id, fullName: "Nama rampung-1", campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: now, memberType: "member", completedAt: now }));
    await pay(t, done.teamId, done.people[0].id, "TL-2");
    for (const person of done.people) for (const kind of ["pelajar", "instagram", "twibbon"]) {
      await t.run((ctx) => ctx.db.insert("leagueDocuments", {
        teamId: done.teamId, season: leagueSeason, ownerId: person.id, kind, format: "jpg", key: `k/${person.id}/${kind}`, name: `${kind}.jpg`, type: "image/jpeg", size: 2048,
        status: "stored", sha256: "0".repeat(64), review: "accepted", createdBy: person.id, createdAt: now, checkedAt: now,
      }));
    }
    const [row] = (await owner.query(api.leagueStaff.teams, list)).rows;
    expect(row).toMatchObject({
      name: "Tim rampung", code: "CRAMPUNG", trackName: "Software Development", registration: "paid", accepted: true, documents: { accepted: 6, needed: 6 }, withdrawnAt: null,
      lock: { wave: "early", price: 70000, payBy: now + 24 * hour, guidebookAccepted: true },
      captain: { name: "Nama rampung-0", email: "rampung-0@example.com" },
      members: [{ ownerId: done.people[0].id, name: "Nama rampung-0", captain: true, member: false }, { ownerId: done.people[1].id, name: "Nama rampung-1", captain: false, member: true }],
      pendingRemovals: [],
    });
  });

  it("searches team names, codes and members, and captains' emails when the search holds @", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", { participant: false, member: true });
    await team(t, "garuda");
    await team(t, "rimba", { track: "uiux" });
    const names = async (search: string) => (await owner.query(api.leagueStaff.teams, { ...list, search })).rows.map((row) => row.name);
    expect(await names("garu")).toEqual(["Tim garuda"]);
    expect(await names("crimba")).toEqual(["Tim rimba"]);
    expect(await names("nama rimba-1")).toEqual(["Tim rimba"]);
    expect(await names("garuda-0@example")).toEqual(["Tim garuda"]);
    // A teammate's email finds nothing: only the captain's is the team's contact.
    expect(await names("rimba-1@example.com")).toEqual([]);
  });

  it("puts a team whose captain asked to remove a member first, with the request", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", { participant: false, member: true });
    const now = Date.now();
    await team(t, "awal");
    const later = await team(t, "zebra", { size: 3 });
    const sooner = await team(t, "yoyo", { size: 3, track: "uiux" });
    await removal(t, later.teamId, later.people[0].id, later.people[2].id, now - hour);
    await removal(t, sooner.teamId, sooner.people[0].id, sooner.people[1].id, now - 2 * hour);
    const { rows } = await owner.query(api.leagueStaff.teams, list);
    expect(rows.map((row) => row.name)).toEqual(["Tim yoyo", "Tim zebra", "Tim awal"]);
    expect(rows[1].pendingRemovals).toEqual([{
      withdrawalId: expect.any(String), ownerId: later.people[2].id, member: "Nama zebra-2", captain: "Nama zebra-0", reason: "Tidak pernah hadir.", askedAt: now - hour, file: { name: "keluar.pdf", size: 2048 },
    }]);
  });
});

describe("the tab counts", () => {
  it("counts teams, payments to check, works, and withdrawals for those who decide them", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", { participant: false, member: true });
    const twice = await team(t, "dua", { submitted: true });
    await pay(t, twice.teamId, twice.people[0].id, "TL-3");
    await pay(t, twice.teamId, twice.people[0].id, "TL-4");
    const other = await team(t, "satu", { size: 3 });
    await t.run((ctx) => ctx.db.insert("leaguePayments", { teamId: other.teamId, season: leagueSeason, reference: "TL-5", status: "expired", method: "qris", amount: 71000, wave: "early", startedBy: other.people[0].id, createdAt: 1, updatedAt: 1 }));
    await t.run((ctx) => ctx.db.insert("leaguePaymentEvents", { paymentTransactionId: "NG-9", receivedAt: Date.now(), outcome: "unmatched", amount: 71000 }));
    await removal(t, other.teamId, other.people[0].id, other.people[2].id, Date.now());
    await t.run((ctx) => ctx.db.insert("leagueWithdrawals", { teamId: twice.teamId, season: leagueSeason, ownerId: twice.people[1].id, kind: "member", key: "m", name: "surat.pdf", size: 100, state: "refused", createdAt: 1, checkedAt: 1 }));

    expect(await owner.query(api.leagueStaff.summary, {})).toEqual({
      teams: 2, payments: { attempts: 3, check: 2, log: 0 }, works: 1, withdrawals: { all: 2, waiting: 1, removals: 1 },
    });
    // Without league.withdrawals.review, no withdrawal counts.
    const viewer = await account(t, "lihat@example.com", { participant: false, member: true });
    await t.run(async (ctx) => {
      const roleId = await ctx.db.insert("roles", { name: "Lihat Tech League", description: "", permissions: ["league.view"], updatedAt: 1, updatedBy: "test" });
      await ctx.db.insert("roleAssignments", { ownerId: viewer.id, roleId, assignedBy: "test", assignedAt: 1 });
    });
    expect(await viewer.query(api.leagueStaff.summary, {})).toMatchObject({ teams: 2, withdrawals: null });
  });
});

describe("every team for the CSV and the import", () => {
  it("gives each team with its members' names and the captain's email", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", { participant: false, member: true });
    const garuda = await team(t, "garuda", { payBy: Date.now() + hour });
    // A member who has not confirmed a participant profile is named from their member profile.
    const late = await account(t, "baru@example.com", { participant: false, member: true, name: "Bima Baru" });
    await t.run((ctx) => ctx.db.insert("leagueTeamMembers", { teamId: garuda.teamId, season: leagueSeason, ownerId: late.id, joinedAt: Date.now() }));
    await team(t, "yatim", { captain: false });
    const rows = await owner.query(api.leagueStaff.exportTeams, {});
    expect(rows.find((row) => row.name === "Tim garuda")).toMatchObject({
      code: "CGARUDAX", registration: null, paid: null, lock: { wave: "early" }, captain: { name: "Nama garuda-0", email: "garuda-0@example.com" },
      members: [{ name: "Nama garuda-0", captain: true }, { name: "Nama garuda-1", captain: false }, { name: "Bima Baru", captain: false }],
    });
    expect(rows.find((row) => row.name === "Tim yatim")).toMatchObject({ captain: null, standing: "flagged" });
    expect(teamsCsv(rows, Date.now()).split("\r\n")[1]).toContain("CGARUDAX,Tim garuda,Software Development,Anggota cukup,Menunggu pembayaran");
  });
});
