/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components } from "./_generated/api";
import schema from "./schema";
import { accessSentence } from "../src/lib/access-log";

const modules = import.meta.glob("./**/*.ts");
const values = { fullName: "Teman Baru", campus: "IPB University", studyProgram: "Ilmu Komputer", institutionKind: "campus" as const, instagram: "teman.baru" };

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return t; }
type Test = ReturnType<typeof setup>;

/** A signed-in account; `onboarded` gives it a completed profile, as a member from before the oprec closed. */
async function account(t: Test, email: string, name: string, onboarded = false) {
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name, email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 3600000, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  if (onboarded) await t.run((ctx) => ctx.db.insert("memberProfiles", {
    ownerId: user._id, fullName: name, campus: "IPB University", studyProgram: "Ilmu Komputer", institutionKind: "campus", instagram: "lama",
    nextStep: 6, revision: 6, updatedAt: Date.now(), completedAt: Date.now(), memberType: "member",
  }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}
type Account = Awaited<ReturnType<typeof account>>;

/** Saves screens 1–5, leaving the one that completes the kenalan. */
async function upToLastScreen(caller: Account, via?: "league") {
  for (const [revision, step] of ([1, 2, 3, 4, 5] as const).entries()) await caller.mutation(api.members.saveStep, { step, revision, values, via });
}
const finish = (caller: Account, via?: "league") => caller.mutation(api.members.saveStep, { step: 6, revision: 5, values, via });
const profileOf = async (caller: Account) => (await caller.query(api.members.profile))!;
const setOprec = (t: Test, open: boolean, message?: string) => t.run(async (ctx) => {
  const row = await ctx.db.query("memberOprec").first();
  const doc = { open, ...(message ? { message } : {}), updatedBy: "test", updatedAt: Date.now() };
  if (row) await ctx.db.replace(row._id, doc); else await ctx.db.insert("memberOprec", doc);
});

/** The refusal's code, so a test can tell OPREC_CLOSED from another error. */
async function refusal(call: Promise<unknown>) {
  try { await call; } catch (error) { if (error instanceof ConvexError) return error.data as { code: string; message: string }; throw error; }
  throw new Error("expected a refusal");
}

const at = (iso: string) => vi.setSystemTime(Date.parse(iso));
beforeEach(() => {
  vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
  vi.useFakeTimers({ toFake: ["Date"] });
  // Between the 2026/27 intake and Tech League's team registration.
  at("2026-12-01T10:00:00+07:00");
});
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("the member oprec setting", () => {
  it("is closed with no message on a deployment where no owner has set it", async () => {
    expect(await setup().query(api.memberOprec.status, {})).toEqual({ open: false, message: null, leagueOpenEarly: false });
  });

  it("is changed by owners only, and each change is logged like other staff changes", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", "Pemilik Satu", true);
    const admin = await account(t, "admin@example.com", "Admin Satu", true);
    await t.run(async (ctx) => {
      const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", admin.id)).unique();
      await ctx.db.patch(profile!._id, { role: "admin" });
    });
    expect(await refusal(admin.mutation(api.memberOprec.set, { open: true, message: "" }))).toMatchObject({ code: "FORBIDDEN" });
    expect(await refusal(admin.query(api.memberOprec.panel, {}))).toMatchObject({ code: "FORBIDDEN" });

    expect(await owner.query(api.memberOprec.panel, {})).toEqual({ open: false, message: null, updatedAt: null, updatedBy: null });
    await owner.mutation(api.memberOprec.set, { open: true, message: "  Batch 2 dibuka\n sampai 28 Februari.  " });
    expect(await t.query(api.memberOprec.status, {})).toEqual({ open: true, message: "Batch 2 dibuka sampai 28 Februari.", leagueOpenEarly: false });
    expect(await owner.query(api.memberOprec.panel, {})).toEqual({ open: true, message: "Batch 2 dibuka sampai 28 Februari.", updatedAt: Date.now(), updatedBy: "Pemilik Satu" });

    // Saving the same again writes nothing; closing with the message cleared logs both.
    await owner.mutation(api.memberOprec.set, { open: true, message: "Batch 2 dibuka sampai 28 Februari." });
    await owner.mutation(api.memberOprec.set, { open: false, message: " " });
    expect(await t.query(api.memberOprec.status, {})).toMatchObject({ open: false, message: null });
    const log = await owner.query(api.dashboard.accessLog, { paginationOpts: { numItems: 10, cursor: null } });
    expect(log.page.map((entry) => [entry.change, entry.from, entry.to, entry.targetId, entry.target])).toEqual([
      ["memberOprecMessage", "Batch 2 dibuka sampai 28 Februari.", "", "", null],
      ["memberOprec", "open", "closed", "", null],
      ["memberOprecMessage", "", "Batch 2 dibuka sampai 28 Februari.", "", null],
      ["memberOprec", "closed", "open", "", null],
    ]);
    expect(log.page.map(accessSentence)).toEqual([
      "Pemilik Satu menghapus pesan oprec member.",
      "Pemilik Satu menutup oprec member.",
      "Pemilik Satu mengubah pesan oprec member menjadi “Batch 2 dibuka sampai 28 Februari.”.",
      "Pemilik Satu membuka oprec member.",
    ]);
  });

  it("refuses a message over 200 characters", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", "Pemilik Satu", true);
    expect(await refusal(owner.mutation(api.memberOprec.set, { open: false, message: "x".repeat(201) }))).toMatchObject({ code: "VALIDATION", message: "Pesan maksimal 200 karakter." });
    await owner.mutation(api.memberOprec.set, { open: false, message: "x".repeat(200) });
    expect((await t.query(api.memberOprec.status, {})).message).toHaveLength(200);
  });
});

describe("the first completion of a kenalan", () => {
  it("is refused while the oprec is closed, with the owners' message; the earlier screens still save", async () => {
    const t = setup();
    await setOprec(t, false, "Batch berikutnya dibuka sekitar Februari.");
    const newcomer = await account(t, "baru@example.com", "Teman Baru");
    await upToLastScreen(newcomer);
    expect(await refusal(finish(newcomer))).toEqual({
      code: "OPREC_CLOSED", message: "Oprec member sedang ditutup, jadi perkenalan belum bisa diselesaikan. Batch berikutnya dibuka sekitar Februari.",
    });
    expect(await profileOf(newcomer)).toMatchObject({ nextStep: 6, revision: 5 });
    expect((await profileOf(newcomer)).completedAt).toBeUndefined();
  });

  it("is refused on a fresh deployment, where no owner has opened the oprec", async () => {
    const t = setup();
    const newcomer = await account(t, "baru@example.com", "Teman Baru");
    await upToLastScreen(newcomer);
    expect(await refusal(finish(newcomer))).toMatchObject({ code: "OPREC_CLOSED" });
  });

  it("goes through while the oprec is open, as a normal member", async () => {
    const t = setup();
    await setOprec(t, true);
    const newcomer = await account(t, "baru@example.com", "Teman Baru");
    await upToLastScreen(newcomer);
    const profile = await finish(newcomer);
    expect(profile).toMatchObject({ completedAt: Date.now(), memberType: "member" });
    expect(profile).not.toHaveProperty("joinedVia");
  });

  it("never touches members who completed it before: retries and profile edits work while closed", async () => {
    const t = setup();
    const existing = await account(t, "lama@example.com", "Member Lama", true);
    const before = await profileOf(existing);
    expect(await existing.mutation(api.members.saveStep, { step: 6, revision: 6, values })).toMatchObject({ completedAt: before.completedAt });
    const edited = await existing.mutation(api.members.updateProfile, { revision: 6, values: { ...values, fullName: "Member Lama Sekali", instagram: "lama" } });
    expect(edited).toMatchObject({ fullName: "Member Lama Sekali", completedAt: before.completedAt });
  });

  it("lets an owner in while closed, so the switch can't lock them out of the dashboard", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", "Pemilik Baru");
    await upToLastScreen(owner);
    expect(await finish(owner)).toMatchObject({ completedAt: Date.now() });
  });
});

describe("the Tech League path while the oprec is closed", () => {
  it("goes through from 00:00 WIB on 7 December to the end of 6 January, marked joinedVia league", async () => {
    const t = setup();
    // Test sessions last an hour, so each account signs in at its own moment.
    const newcomerAt = async (iso: string, email: string) => {
      at(iso);
      const caller = await account(t, email, "Peserta League");
      await upToLastScreen(caller, "league");
      return caller;
    };
    expect(await refusal(finish(await newcomerAt("2026-12-06T23:59:59+07:00", "awal@example.com"), "league"))).toMatchObject({ code: "OPREC_CLOSED" });
    expect(await finish(await newcomerAt("2026-12-07T00:00:00+07:00", "pertama@example.com"), "league")).toMatchObject({ joinedVia: "league", memberType: "member", completedAt: Date.now() });
    expect(await finish(await newcomerAt("2027-01-06T23:59:59+07:00", "terakhir@example.com"), "league")).toMatchObject({ joinedVia: "league" });
    expect(await refusal(finish(await newcomerAt("2027-01-07T00:00:00+07:00", "telat@example.com"), "league"))).toMatchObject({ code: "OPREC_CLOSED" });
  });

  it("is only for the league path: a plain kenalan during the window is still refused", async () => {
    const t = setup();
    at("2026-12-10T10:00:00+07:00");
    const newcomer = await account(t, "baru@example.com", "Teman Baru");
    await upToLastScreen(newcomer);
    expect(await refusal(finish(newcomer))).toMatchObject({ code: "OPREC_CLOSED" });
  });

  it("outside the window is a normal kenalan: refused while closed, a normal member while open", async () => {
    const t = setup();
    const closed = await account(t, "tutup@example.com", "Saat Tutup");
    const open = await account(t, "buka@example.com", "Saat Buka");
    for (const caller of [closed, open]) await upToLastScreen(caller, "league");
    expect(await refusal(finish(closed, "league"))).toMatchObject({ code: "OPREC_CLOSED" });
    await setOprec(t, true);
    const profile = await finish(open, "league");
    expect(profile.completedAt).toBe(Date.now());
    expect(profile).not.toHaveProperty("joinedVia");
  });

  it("is still marked while the oprec is open, so staff can see who came for the league", async () => {
    const t = setup();
    await setOprec(t, true);
    at("2026-12-10T10:00:00+07:00");
    const newcomer = await account(t, "baru@example.com", "Teman Baru");
    await upToLastScreen(newcomer, "league");
    expect(await finish(newcomer, "league")).toMatchObject({ joinedVia: "league" });
  });

  it("is shown to staff on Anggota, with a filter and a count (#464)", async () => {
    const t = setup();
    at("2026-12-10T10:00:00+07:00");
    const owner = await account(t, "owner@example.com", "Pemilik Satu", true);
    await account(t, "lama@example.com", "Member Lama", true);
    const newcomer = await account(t, "baru@example.com", "Peserta League");
    await upToLastScreen(newcomer, "league");
    await finish(newcomer, "league");
    const all = await owner.query(api.dashboard.members, { search: "", filters: {}, sort: "name-asc", page: 1, pageSize: 25 });
    expect(all.rows.map((row) => [row.fullName, row.joinedVia])).toEqual([["Member Lama", null], ["Pemilik Satu", null], ["Teman Baru", "league"]]);
    const league = await owner.query(api.dashboard.members, { search: "", filters: { league: true }, page: 1, pageSize: 25 });
    expect(league.rows.map((row) => row.fullName)).toEqual(["Teman Baru"]);
    expect(await owner.query(api.dashboard.stats, {})).toMatchObject({ members: 3, league: 1 });
    expect(await owner.query(api.dashboard.member, { ownerId: newcomer.id })).toMatchObject({ joinedVia: "league" });
  });

  it("opens early where LEAGUE_TEAMS_OPEN is set, as team forming does on staging", async () => {
    vi.stubEnv("LEAGUE_TEAMS_OPEN", "true");
    const t = setup();
    expect((await t.query(api.memberOprec.status, {})).leagueOpenEarly).toBe(true);
    const newcomer = await account(t, "baru@example.com", "Teman Baru");
    await upToLastScreen(newcomer, "league");
    expect(await finish(newcomer, "league")).toMatchObject({ joinedVia: "league" });
  });
});
