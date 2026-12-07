/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import schema from "./schema";
import { withSeededRoles } from "./roles.testing";
import { ownerIds, scanStats } from "./dashboard";
import { audienceCounts, countedStats, deleteProfile, insertProfile, patchProfile } from "./memberCounts";

const modules = import.meta.glob("./**/*.ts");
const values = { fullName: "Teman Pengujian", campus: "IPB University", studyProgram: "Ilmu Komputer", instagram: "teman.uji" };

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return withSeededRoles(t); }
type Test = ReturnType<typeof setup>;

/** A signed-in account; `onboarded` gives it a completed profile written straight to the table, as before #471. */
async function account(t: Test, email: string, { onboarded = true, joinedAt = Date.now() } = {}) {
  const name = email.split("@")[0];
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name, email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 3600000, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  if (onboarded) await t.run((ctx) => ctx.db.insert("memberProfiles", {
    ownerId: user._id, fullName: name, campus: "IPB University", studyProgram: "Ilmu Komputer",
    nextStep: 6, revision: 6, updatedAt: Date.now(), memberType: "member", completedAt: joinedAt,
  }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}

/** The stored counts and a full count of the same profiles, which must agree after every write. */
async function both(t: Test) {
  return t.run(async (ctx) => {
    const owners = await ownerIds(ctx);
    return { counted: await countedStats(ctx, owners), scanned: await scanStats(ctx, owners) };
  });
}
async function expectAgree(t: Test) {
  const { counted, scanned } = await both(t);
  expect(counted).toEqual(scanned);
  return scanned;
}
const profileOf = (t: Test, ownerId: string) => t.run((ctx) => ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique());

beforeEach(() => vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com"));
afterEach(() => vi.unstubAllEnvs());

describe("member counts (#471)", () => {
  it("counts existing profiles once rebuilt, and `stats` scans until then", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    await account(t, "a@example.com");
    await account(t, "b@example.com");
    await account(t, "fresh@example.com", { onboarded: false });
    expect((await both(t)).counted).toBeNull();
    expect(await owner.query(api.dashboard.stats)).toMatchObject({ members: 3, owners: 1 });

    expect(await t.mutation(internal.memberCounts.rebuild, {})).toEqual({ members: 3, drift: [] });
    expect(await expectAgree(t)).toMatchObject({ members: 3, owners: 1 });
    expect(await owner.query(api.dashboard.stats)).toMatchObject({ members: 3, owners: 1 });
    // Running it again changes nothing.
    expect(await t.mutation(internal.memberCounts.rebuild, {})).toEqual({ members: 3, drift: [] });
    expect(await t.run((ctx) => ctx.db.query("memberStats").collect())).toHaveLength(1);
  });

  it("keeps the counts through onboarding, staff changes and account deletion", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    const admin = await account(t, "admin@example.com");
    const member = await account(t, "member@example.com");
    const leaver = await account(t, "leaver@example.com");
    await t.mutation(internal.memberCounts.rebuild, {});

    // A new member through every onboarding screen, as `saveStep` creates and completes the profile.
    await t.run(async (ctx) => { await ctx.db.insert("memberOprec", { open: true, updatedBy: "test", updatedAt: 0 }); });
    const fresh = await account(t, "fresh@example.com", { onboarded: false });
    for (const [index, step] of ([1, 2, 3, 4, 5, 6] as const).entries()) {
      await fresh.mutation(api.members.saveStep, { step, revision: index, values });
      expect((await expectAgree(t)).members).toBe(step === 6 ? 5 : 4);
    }

    // Roles are counted from their assignments when read (#702), so giving one changes no stored count.
    await owner.mutation(api.dashboard.setRole, { ownerId: admin.id, role: "admin" });
    await owner.mutation(api.dashboard.setReviewer, { ownerId: member.id, reviewer: true });
    await expectAgree(t);
    const held = (name: string) => expect.objectContaining({ name, members: 1 });
    expect(await owner.query(api.dashboard.stats)).toMatchObject({ withRoles: 2, roles: expect.arrayContaining([held("Admin"), held("Peninjau Apresiasi")]) });
    await admin.mutation(api.dashboard.setActive, { ownerId: member.id, active: false });
    expect((await expectAgree(t)).deactivated).toBe(1);
    await admin.mutation(api.dashboard.setActive, { ownerId: member.id, active: true });
    expect((await expectAgree(t)).deactivated).toBe(0);
    await admin.mutation(api.dashboard.setMemberType, { ownerId: member.id, memberType: "core", division: "Media & Creative" });
    expect(await expectAgree(t)).toMatchObject({ core: 1, unconfirmed: 0, divisions: expect.objectContaining({ "Media & Creative": 1 }) });
    await admin.mutation(api.dashboard.setMemberType, { ownerId: member.id, memberType: "bod", division: "Technical" });
    expect(await expectAgree(t)).toMatchObject({ core: 0, bod: 1, divisions: expect.objectContaining({ "Media & Creative": 0, Technical: 1 }) });
    await owner.mutation(api.dashboard.setRole, { ownerId: admin.id, role: "member" });
    expect(await owner.query(api.dashboard.stats)).toMatchObject({ withRoles: 1 });

    await owner.mutation(api.dashboard.deleteAccount, { ownerId: leaver.id, confirmName: "leaver" });
    expect((await expectAgree(t)).members).toBe(4);
    expect(await t.mutation(internal.memberCounts.rebuild, {})).toEqual({ members: 4, drift: [] });
  });

  it("follows every counted fact through the write helpers", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    await t.mutation(internal.memberCounts.rebuild, {});
    const base = { fullName: "Dibuat Langsung", campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 6 as const, revision: 1, updatedAt: 0 };

    const id = await t.run((ctx) => insertProfile(ctx, { ...base, ownerId: "direct", memberType: "core", division: "Technical" }));
    expect((await expectAgree(t)).members).toBe(1); // not onboarded yet: no count
    await t.run((ctx) => patchProfile(ctx, id, { completedAt: 1, joinedVia: "league" }));
    expect(await expectAgree(t)).toMatchObject({ members: 2, core: 1, unconfirmed: 1, league: 1 });
    await t.run((ctx) => patchProfile(ctx, id, { tagConfirmedAt: 2, division: "Media & Creative" }));
    expect(await expectAgree(t)).toMatchObject({ unconfirmed: 0 });
    await t.run((ctx) => patchProfile(ctx, id, { deactivatedAt: 3 }));
    expect(await expectAgree(t)).toMatchObject({ deactivated: 1 });
    await t.run((ctx) => patchProfile(ctx, id, { division: undefined, memberType: "member", deactivatedAt: undefined }));
    expect(await expectAgree(t)).toMatchObject({ core: 0, deactivated: 0 });

    // An owner's deactivation never counts: the allowlist makes them owner and active.
    const ownerProfile = (await profileOf(t, owner.id))!;
    await t.run((ctx) => patchProfile(ctx, ownerProfile._id, { deactivatedAt: 4 }));
    expect(await expectAgree(t)).toMatchObject({ owners: 1, deactivated: 0 });

    // A name or photo edit touches no count, so it leaves the row alone.
    const before = await t.run((ctx) => ctx.db.query("memberStats").first());
    await t.run((ctx) => patchProfile(ctx, id, { fullName: "Ganti Nama", revision: 2 }));
    expect(await t.run((ctx) => ctx.db.query("memberStats").first())).toEqual(before);

    await t.run((ctx) => deleteProfile(ctx, id));
    expect(await expectAgree(t)).toMatchObject({ members: 1, league: 0 });
  });

  it("corrects counts a write around the helpers left wrong, and says which", async () => {
    const t = setup();
    await account(t, "owner@example.com");
    const member = await account(t, "member@example.com");
    await t.mutation(internal.memberCounts.rebuild, {});
    const profile = (await profileOf(t, member.id))!;
    await t.run((ctx) => ctx.db.patch(profile._id, { joinedVia: "league" }));
    expect((await both(t)).counted).toMatchObject({ league: 0 });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await t.mutation(internal.memberCounts.rebuild, {})).toEqual({ members: 2, drift: ["league"] });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("league"));
    warn.mockRestore();
    await expectAgree(t);
  });

  it("counts each community tag's active members for gathering audiences, from the first rebuild that adds them (#685)", async () => {
    const t = setup();
    await account(t, "owner@example.com");
    const member = await account(t, "member@example.com");
    await account(t, "other@example.com");
    await t.mutation(internal.memberCounts.rebuild, {});
    expect(await t.run((ctx) => audienceCounts(ctx))).toEqual({ member: 3, core: 0, bod: 0 });

    // A row stored before these counts: writes leave them out until the rebuild adds them whole.
    await t.run(async (ctx) => {
      const row = (await ctx.db.query("memberStats").first())!;
      await ctx.db.patch(row._id, { counts: row.counts.filter(({ key }) => !key.startsWith("audience:")) });
    });
    expect(await t.run((ctx) => audienceCounts(ctx))).toBeNull();
    const profile = (await profileOf(t, member.id))!;
    await t.run((ctx) => patchProfile(ctx, profile._id, { deactivatedAt: 1 }));
    expect(await t.run((ctx) => audienceCounts(ctx))).toBeNull();
    expect((await expectAgree(t)).deactivated).toBe(1);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await t.mutation(internal.memberCounts.rebuild, {})).drift).toEqual(["audience:member"]);
    warn.mockRestore();
    expect(await t.run((ctx) => audienceCounts(ctx))).toEqual({ member: 2, core: 0, bod: 0 });

    await t.run((ctx) => patchProfile(ctx, profile._id, { deactivatedAt: undefined, memberType: "core", division: "Technical" }));
    expect(await t.run((ctx) => audienceCounts(ctx))).toEqual({ member: 2, core: 1, bod: 0 });
    expect(await t.mutation(internal.memberCounts.rebuild, {})).toEqual({ members: 3, drift: [] });
  });
});

describe("member list pages (#471)", () => {
  it("reads the plain list a page at a time from either end, as the full sort would order it", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", { joinedAt: 1000 });
    for (let index = 1; index <= 6; index++) await account(t, `m${index}@example.com`, { joinedAt: 1000 + index * 10 });
    await account(t, "fresh@example.com", { onboarded: false });
    const args = { search: "", filters: {}, pageSize: 2 };
    const names = async (sort: "joined-desc" | "joined-asc", page: number) => (await owner.query(api.dashboard.members, { ...args, sort, page }));

    // Before the first rebuild the list reads every profile; after it, the index. Both give the same pages.
    const before = await Promise.all([1, 2, 3, 4].map((page) => names("joined-desc", page)));
    await t.mutation(internal.memberCounts.rebuild, {});
    for (const sort of ["joined-desc", "joined-asc"] as const) {
      const pages = await Promise.all([1, 2, 3, 4].map((page) => names(sort, page)));
      const order = pages.flatMap((page) => page.rows.map((row) => row.fullName));
      const expected = ["owner", "m1", "m2", "m3", "m4", "m5", "m6"];
      expect(order).toEqual(sort === "joined-asc" ? expected : [...expected].reverse());
      expect(pages.map((page) => [page.total, page.pageCount, page.page])).toEqual([[7, 4, 1], [7, 4, 2], [7, 4, 3], [7, 4, 4]]);
      if (sort === "joined-desc") expect(pages).toEqual(before);
    }
    // A page past the end is the last page; the default sort is newest first.
    expect((await owner.query(api.dashboard.members, { ...args, page: 9 })).rows.map((row) => row.fullName)).toEqual(["owner"]);
    expect((await owner.query(api.dashboard.members, { ...args, page: 1 })).rows.map((row) => row.fullName)).toEqual(["m6", "m5"]);
  });

  it("still filters, sorts by name and searches across every member", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", { joinedAt: 1000 });
    const member = await account(t, "zaki@example.com", { joinedAt: 1010 });
    await account(t, "budi@example.com", { joinedAt: 1020 });
    await t.mutation(internal.memberCounts.rebuild, {});
    await owner.mutation(api.dashboard.setActive, { ownerId: member.id, active: false });
    const args = { search: "", filters: {}, page: 1, pageSize: 10 };
    expect((await owner.query(api.dashboard.members, { ...args, filters: { status: "deactivated" as const } })).rows.map((row) => row.fullName)).toEqual(["zaki"]);
    expect((await owner.query(api.dashboard.members, { ...args, sort: "name-asc" })).rows.map((row) => row.fullName)).toEqual(["budi", "owner", "zaki"]);
    expect((await owner.query(api.dashboard.members, { ...args, search: "budi" })).total).toBe(1);
  });
});
