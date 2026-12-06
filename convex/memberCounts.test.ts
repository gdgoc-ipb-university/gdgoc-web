/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import schema from "./schema";
import { ownerIds, scanStats } from "./dashboard";
import { countedStats, deleteProfile, insertProfile, patchProfile } from "./memberCounts";

const modules = import.meta.glob("./**/*.ts");
const values = { fullName: "Teman Pengujian", campus: "IPB University", studyProgram: "Ilmu Komputer", instagram: "teman.uji" };

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return t; }
type Test = ReturnType<typeof setup>;

/** A signed-in account; `onboarded` gives it a completed profile written straight to the table, as before #471. */
async function account(t: Test, email: string, { onboarded = true } = {}) {
  const name = email.split("@")[0];
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name, email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 3600000, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  if (onboarded) await t.run((ctx) => ctx.db.insert("memberProfiles", {
    ownerId: user._id, fullName: name, campus: "IPB University", studyProgram: "Ilmu Komputer",
    nextStep: 6, revision: 6, updatedAt: Date.now(), memberType: "member", completedAt: Date.now(),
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
    expect(await expectAgree(t)).toMatchObject({ members: 3, owners: 1, admins: 0 });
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

    await owner.mutation(api.dashboard.setRole, { ownerId: admin.id, role: "admin" });
    expect((await expectAgree(t)).admins).toBe(1);
    await owner.mutation(api.dashboard.setReviewer, { ownerId: member.id, reviewer: true });
    expect((await expectAgree(t)).reviewers).toBe(1);
    await admin.mutation(api.dashboard.setActive, { ownerId: member.id, active: false });
    expect((await expectAgree(t)).deactivated).toBe(1);
    await admin.mutation(api.dashboard.setActive, { ownerId: member.id, active: true });
    expect((await expectAgree(t)).deactivated).toBe(0);
    await admin.mutation(api.dashboard.setMemberType, { ownerId: member.id, memberType: "core", division: "Media & Creative" });
    expect(await expectAgree(t)).toMatchObject({ core: 1, unconfirmed: 0, divisions: expect.objectContaining({ "Media & Creative": 1 }) });
    await admin.mutation(api.dashboard.setMemberType, { ownerId: member.id, memberType: "bod", division: "Technical" });
    expect(await expectAgree(t)).toMatchObject({ core: 0, bod: 1, divisions: expect.objectContaining({ "Media & Creative": 0, Technical: 1 }) });
    await owner.mutation(api.dashboard.setRole, { ownerId: admin.id, role: "member" });
    expect((await expectAgree(t)).admins).toBe(0);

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
    expect(await expectAgree(t)).toMatchObject({ unconfirmed: 0, reviewers: 1 }); // a confirmed Media & Creative tag reviews
    await t.run((ctx) => patchProfile(ctx, id, { role: "admin", deactivatedAt: 3 }));
    expect(await expectAgree(t)).toMatchObject({ admins: 1, deactivated: 1 });
    await t.run((ctx) => patchProfile(ctx, id, { division: undefined, memberType: "member", deactivatedAt: undefined }));
    expect(await expectAgree(t)).toMatchObject({ core: 0, reviewers: 0, deactivated: 0 });

    // An owner's stored role or deactivation never counts: the allowlist makes them owner and active.
    const ownerProfile = (await profileOf(t, owner.id))!;
    await t.run((ctx) => patchProfile(ctx, ownerProfile._id, { role: "admin", deactivatedAt: 4 }));
    expect(await expectAgree(t)).toMatchObject({ owners: 1, admins: 1, deactivated: 0 });

    // A name or photo edit touches no count, so it leaves the row alone.
    const before = await t.run((ctx) => ctx.db.query("memberStats").first());
    await t.run((ctx) => patchProfile(ctx, id, { fullName: "Ganti Nama", revision: 2 }));
    expect(await t.run((ctx) => ctx.db.query("memberStats").first())).toEqual(before);

    await t.run((ctx) => deleteProfile(ctx, id));
    expect(await expectAgree(t)).toMatchObject({ members: 1, admins: 0, league: 0 });
  });

  it("corrects counts a write around the helpers left wrong, and says which", async () => {
    const t = setup();
    await account(t, "owner@example.com");
    const member = await account(t, "member@example.com");
    await t.mutation(internal.memberCounts.rebuild, {});
    const profile = (await profileOf(t, member.id))!;
    await t.run((ctx) => ctx.db.patch(profile._id, { role: "admin" }));
    expect((await both(t)).counted).toMatchObject({ admins: 0 });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await t.mutation(internal.memberCounts.rebuild, {})).toEqual({ members: 2, drift: ["admins"] });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("admins"));
    warn.mockRestore();
    await expectAgree(t);
  });
});
