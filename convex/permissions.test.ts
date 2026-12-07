/**
 * Permissions from roles (#698, #702): the check, the seeded system roles, and clearing the fields the old grants kept,
 * which give nothing since #702.
 */
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import schema from "./schema";
import { dashboardAccess, permissionsOf, requireMemberPermissions, requirePermission, rolesOf } from "./access";
import { adminPermissions, permissions, systemRoles } from "../src/lib/permissions";
import { systemRoleId, type GivenRole } from "./roles.testing";

const modules = import.meta.glob("./**/*.ts");

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return t; }
type Test = ReturnType<typeof setup>;

/**
 * An account with a profile (none when `profile` is null) holding `roles`. The roles go straight into the table, as
 * `roles.assign` refuses accounts that are deactivated or have not finished the kenalan.
 */
async function account(t: Test, email: string, name: string, profile: Partial<Doc<"memberProfiles">> | null = {}, roles: GivenRole[] = []) {
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name, email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 3600000, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  if (profile) await t.run((ctx) => ctx.db.insert("memberProfiles", {
    ownerId: user._id, fullName: name, campus: "IPB University", studyProgram: "Ilmu Komputer",
    nextStep: 4, revision: 4, updatedAt: Date.now(), memberType: "member", completedAt: Date.now(), ...profile,
  }));
  for (const system of roles) {
    const roleId = await systemRoleId(t, system);
    await t.run((ctx) => ctx.db.insert("roleAssignments", { ownerId: user._id, roleId, assignedBy: "", assignedAt: 1 }));
  }
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}

const confirmed = (division: string, memberType: "core" | "bod" = "core") => ({ memberType, division, tagConfirmedAt: 1, tagConfirmedBy: "staff" });

/** Every shape of access: roles given by hand, tag roles, and what suspends them. */
async function fixture() {
  const t = setup();
  await t.mutation(internal.access.seedRoles, {});
  const accounts = {
    owner: await account(t, "owner@example.com", "Pemilik"),
    ownerNoProfile: await account(t, "owner2@example.com", "Pemilik Dua", null),
    member: await account(t, "member@example.com", "Anggota"),
    fresh: await account(t, "fresh@example.com", "Baru", { completedAt: undefined }, ["techSupportHandler"]),
    admin: await account(t, "admin@example.com", "Admin", {}, ["admin"]),
    adminInactive: await account(t, "admin2@example.com", "Admin Nonaktif", { deactivatedAt: 1 }, ["admin"]),
    adminModerator: await account(t, "admin3@example.com", "Admin Moderator", {}, ["admin", "gogoModerator"]),
    handler: await account(t, "handler@example.com", "Pengelola", {}, ["techSupportHandler"]),
    handlerInactive: await account(t, "handler2@example.com", "Pengelola Nonaktif", { deactivatedAt: 1 }, ["techSupportHandler"]),
    media: await account(t, "media@example.com", "Media", confirmed("Media & Creative")),
    mediaBod: await account(t, "mediabod@example.com", "Media BoD", confirmed("Media & Creative", "bod")),
    mediaSelf: await account(t, "mediaself@example.com", "Media Sendiri", { memberType: "core", division: "Media & Creative" }),
    technical: await account(t, "technical@example.com", "Teknis", confirmed("Technical")),
    technicalGranted: await account(t, "technical2@example.com", "Teknis Pengelola", confirmed("Technical"), ["techSupportHandler", "leagueDocumentReviewer"]),
    technicalInactive: await account(t, "technical3@example.com", "Teknis Nonaktif", { ...confirmed("Technical"), deactivatedAt: 1 }),
    technicalMember: await account(t, "technical4@example.com", "Teknis Member", { memberType: "member", division: "Technical", tagConfirmedAt: 1 }),
    everything: await account(t, "all@example.com", "Semua", confirmed("Media & Creative"), ["appreciationReviewer", "techSupportHandler", "leagueDocumentReviewer", "gogoModerator"]),
  };
  return { t, accounts };
}

beforeEach(() => vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com, owner2@example.com"));
afterEach(() => vi.unstubAllEnvs());

type Caller = Awaited<ReturnType<typeof account>>;
/** The caller's permissions, through the same reads a check makes. */
const keysOf = (caller: Caller) => caller.run(async (ctx) => {
  const access = await dashboardAccess(ctx);
  if (!access) throw new Error("signed out");
  return [...await permissionsOf(ctx, access)].sort();
});

describe("seedRoles (#698, #702)", () => {
  it("creates the seven system roles, gives no one a role, and keeps roles edited since", async () => {
    const t = setup();
    // A field the old grants kept gives no role any more.
    const admin = await account(t, "admin@example.com", "Admin", { role: "admin", appreciationReviewer: true });
    expect(await t.mutation(internal.access.seedRoles, {})).toEqual({ created: systemRoles.map((role) => role.system) });
    const roles = await t.run((ctx) => ctx.db.query("roles").collect());
    expect(roles.map(({ name, permissions, tagDivision, system }) => ({ name, permissions, tagDivision, system })))
      .toEqual(systemRoles.map(({ name, permissions, system, ...role }) => ({ name, permissions, tagDivision: "tagDivision" in role ? role.tagDivision : undefined, system })));
    expect(await t.run((ctx) => ctx.db.query("roleAssignments").collect())).toEqual([]);
    expect(await keysOf(admin)).toEqual([]);

    await t.run(async (ctx) => ctx.db.patch((await ctx.db.query("roles").withIndex("by_system", (q) => q.eq("system", "admin")).unique())!._id, { name: "Pengurus Inti" }));
    expect(await t.mutation(internal.access.seedRoles, {})).toEqual({ created: [] });
    expect(await t.run(async (ctx) => (await ctx.db.query("roles").withIndex("by_system", (q) => q.eq("system", "admin")).unique())!.name)).toBe("Pengurus Inti");
  });
});

describe("permissions from roles (#698)", () => {
  it("add up the roles given by hand and by tag, and are empty while deactivated or before the kenalan", async () => {
    const { accounts } = await fixture();
    expect(await keysOf(accounts.owner)).toEqual([...permissions].sort());
    expect(await keysOf(accounts.admin)).toEqual([...adminPermissions].sort());
    expect(await keysOf(accounts.adminModerator)).toEqual([...adminPermissions, "gogo.teachers.manage"].sort());
    expect(await keysOf(accounts.handler)).toEqual(["techSupport.handle"]);
    expect(await keysOf(accounts.media)).toEqual(["appreciations.review"]);
    expect(await keysOf(accounts.mediaBod)).toEqual(["appreciations.review"]);
    expect(await keysOf(accounts.technical)).toEqual(["techSupport.handle"]);
    expect(await keysOf(accounts.technicalGranted)).toEqual(["league.documents.review", "techSupport.handle"]);
    expect(await keysOf(accounts.everything)).toEqual(["appreciations.review", "gogo.manage", "gogo.teachers.manage", "league.documents.review", "techSupport.handle"]);
    for (const name of ["member", "fresh", "adminInactive", "handlerInactive", "mediaSelf", "technicalInactive", "technicalMember"] as const) {
      expect(await keysOf(accounts[name]), name).toEqual([]);
    }
  });

  it("make an Admin holder a member, not an owner (#702)", async () => {
    const { accounts } = await fixture();
    expect(await accounts.admin.query(api.dashboard.viewer, {})).toMatchObject({ role: "member", roles: ["Admin"] });
    expect(await accounts.owner.query(api.dashboard.viewer, {})).toMatchObject({ role: "owner", roles: [] });
  });

  it("read a tag role only for a confirmed Core Team or BoD tag, and count each role once", async () => {
    const { accounts } = await fixture();
    const names = (caller: Caller) => caller.run(async (ctx) => {
      const access = (await dashboardAccess(ctx))!;
      return (await rolesOf(ctx, access.user._id, access.profile)).map((role) => role.name).sort();
    });
    expect(await names(accounts.technicalGranted)).toEqual(["Core Team & BoD Technical", "Pengelola Tech Support", "Peninjau Dokumen Tech League"]);
    expect(await names(accounts.mediaSelf)).toEqual([]);
    expect(await names(accounts.technicalMember)).toEqual([]);
  });

  it("follow an edited role at once, and ignore keys the catalog no longer has", async () => {
    const { t, accounts } = await fixture();
    await t.run(async (ctx) => {
      const role = (await ctx.db.query("roles").withIndex("by_system", (q) => q.eq("system", "techSupportHandler")).unique())!;
      await ctx.db.patch(role._id, { permissions: ["techSupport.handle", "league.view", "retired.key"] });
    });
    expect(await keysOf(accounts.handler)).toEqual(["league.view", "techSupport.handle"]);
  });

  it("let requirePermission through only with the key, refusing with the key's label", async () => {
    const { accounts } = await fixture();
    await expect(accounts.handler.run(async (ctx) => (await requirePermission(ctx, "techSupport.handle")).role)).resolves.toBe("member");
    await expect(accounts.handler.run(async (ctx) => { await requirePermission(ctx, "members.view"); })).rejects.toThrow("Akses ini hanya untuk pemegang izin “Lihat anggota”.");
    await expect(accounts.handlerInactive.run(async (ctx) => { await requirePermission(ctx, "techSupport.handle"); })).rejects.toThrow("dinonaktifkan");
    await expect(accounts.fresh.run(async (ctx) => { await requirePermission(ctx, "techSupport.handle"); })).rejects.toThrow("Selesaikan perkenalan");
    await expect(accounts.ownerNoProfile.run(async (ctx) => { await requirePermission(ctx, "roles.manage"); })).rejects.toThrow("Selesaikan perkenalan");
    await expect(accounts.owner.run(async (ctx) => [...(await requireMemberPermissions(ctx)).permissions])).resolves.toEqual(permissions);
    await expect(accounts.member.run(async (ctx) => [...(await requireMemberPermissions(ctx)).permissions])).resolves.toEqual([]);
  });

  it("go with a deleted account", async () => {
    const { t, accounts } = await fixture();
    const counts = await accounts.owner.mutation(api.dashboard.deleteAccount, { ownerId: accounts.everything.id, confirmName: "Semua" });
    expect(counts.roleAssignments).toBe(4);
    expect(await t.run((ctx) => ctx.db.query("roleAssignments").filter((q) => q.eq(q.field("ownerId"), accounts.everything.id)).collect())).toEqual([]);
  });
});

describe("unsetOldGrants (#702)", () => {
  it("clears the old grant fields from every profile that has one, changing no one's access, and finds none the second time", async () => {
    const { t, accounts } = await fixture();
    const old = { role: "admin" as const, appreciationReviewer: true, techSupportHandler: true, leagueDocumentReviewer: true, gogoModerator: true };
    await t.run(async (ctx) => {
      for (const [caller, fields] of [[accounts.admin, { role: "admin" as const }], [accounts.everything, old], [accounts.adminInactive, { role: "admin" as const, gogoModerator: true }]] as const) {
        const profile = (await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", caller.id)).unique())!;
        await ctx.db.patch(profile._id, fields);
      }
    });
    const before = await Promise.all(Object.values(accounts).map(keysOf));
    expect(await t.mutation(internal.access.unsetOldGrants, {})).toEqual({ checked: 16, cleared: 3 });
    const profiles = await t.run((ctx) => ctx.db.query("memberProfiles").collect());
    for (const field of Object.keys(old)) expect(profiles.filter((profile) => field in profile), field).toEqual([]);
    expect(await Promise.all(Object.values(accounts).map(keysOf))).toEqual(before);
    expect(await t.mutation(internal.access.unsetOldGrants, {})).toEqual({ checked: 16, cleared: 0 });
  });
});
