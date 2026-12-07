/**
 * Permissions from roles (#698): the check, the seeded system roles, dual writes from the old setters, and the parity
 * preview that must report no differences before the checks switch.
 */
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import schema from "./schema";
import { dashboardAccess, legacyPermissions, permissionsOf, requireMemberPermissions, requirePermission, rolesOf } from "./access";
import { adminPermissions, permissions, systemRoles } from "../src/lib/permissions";

const modules = import.meta.glob("./**/*.ts");

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return t; }
type Test = ReturnType<typeof setup>;

async function account(t: Test, email: string, name: string, profile: Partial<Doc<"memberProfiles">> | null = {}) {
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
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}

const confirmed = (division: string, memberType: "core" | "bod" = "core") => ({ memberType, division, tagConfirmedAt: 1, tagConfirmedBy: "staff" });

/** Every shape of access the old rules know, and combinations of them. */
async function fixture() {
  const t = setup();
  const accounts = {
    owner: await account(t, "owner@example.com", "Pemilik"),
    ownerNoProfile: await account(t, "owner2@example.com", "Pemilik Dua", null),
    member: await account(t, "member@example.com", "Anggota"),
    fresh: await account(t, "fresh@example.com", "Baru", { completedAt: undefined, techSupportHandler: true }),
    admin: await account(t, "admin@example.com", "Admin", { role: "admin" }),
    adminInactive: await account(t, "admin2@example.com", "Admin Nonaktif", { role: "admin", deactivatedAt: 1 }),
    adminModerator: await account(t, "admin3@example.com", "Admin Moderator", { role: "admin", gogoModerator: true }),
    apresiasi: await account(t, "apresiasi@example.com", "Peninjau", { appreciationReviewer: true }),
    handler: await account(t, "handler@example.com", "Pengelola", { techSupportHandler: true }),
    handlerInactive: await account(t, "handler2@example.com", "Pengelola Nonaktif", { techSupportHandler: true, deactivatedAt: 1 }),
    documents: await account(t, "docs@example.com", "Pemeriksa", { leagueDocumentReviewer: true }),
    moderator: await account(t, "moderator@example.com", "Moderator", { gogoModerator: true }),
    media: await account(t, "media@example.com", "Media", confirmed("Media & Creative")),
    mediaBod: await account(t, "mediabod@example.com", "Media BoD", confirmed("Media & Creative", "bod")),
    mediaSelf: await account(t, "mediaself@example.com", "Media Sendiri", { memberType: "core", division: "Media & Creative" }),
    technical: await account(t, "technical@example.com", "Teknis", confirmed("Technical")),
    technicalGranted: await account(t, "technical2@example.com", "Teknis Pengelola", { ...confirmed("Technical"), techSupportHandler: true, leagueDocumentReviewer: true }),
    technicalInactive: await account(t, "technical3@example.com", "Teknis Nonaktif", { ...confirmed("Technical"), deactivatedAt: 1 }),
    technicalMember: await account(t, "technical4@example.com", "Teknis Member", { memberType: "member", division: "Technical", tagConfirmedAt: 1 }),
    everything: await account(t, "all@example.com", "Semua", { appreciationReviewer: true, techSupportHandler: true, leagueDocumentReviewer: true, gogoModerator: true, ...confirmed("Media & Creative") }),
  };
  return { t, accounts };
}

beforeEach(() => vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com, owner2@example.com"));
afterEach(() => vi.unstubAllEnvs());

type Caller = Awaited<ReturnType<typeof account>>;
/** The caller's permissions from roles and under the old rules, through the same reads a check makes. */
const both = (caller: Caller) => caller.run(async (ctx) => {
  const access = await dashboardAccess(ctx);
  if (!access) throw new Error("signed out");
  return { after: [...await permissionsOf(ctx, access)].sort(), before: [...legacyPermissions(access.role, access.profile)].sort() };
});

describe("seedRoles (#698)", () => {
  it("creates the seven system roles and maps each grant, and running it again changes nothing", async () => {
    const { t, accounts } = await fixture();
    expect(await t.mutation(internal.access.seedRoles, {})).toEqual({ created: systemRoles.map((role) => role.system), added: 16, removed: 0 });
    const roles = await t.run((ctx) => ctx.db.query("roles").collect());
    expect(roles.map(({ name, permissions, tagDivision, system }) => ({ name, permissions, tagDivision, system })))
      .toEqual(systemRoles.map(({ name, permissions, system, ...role }) => ({ name, permissions, tagDivision: "tagDivision" in role ? role.tagDivision : undefined, system })));
    const holders = await t.run(async (ctx) => Object.fromEntries(await Promise.all(roles.map(async (role) =>
      [role.system, (await ctx.db.query("roleAssignments").withIndex("by_role", (q) => q.eq("roleId", role._id)).collect()).map((row) => row.ownerId).sort()]))));
    const ids = (...keys: (keyof typeof accounts)[]) => keys.map((key) => accounts[key].id).sort();
    expect(holders).toEqual({
      admin: ids("admin", "adminInactive", "adminModerator"),
      appreciationReviewer: ids("apresiasi", "everything"),
      techSupportHandler: ids("fresh", "handler", "handlerInactive", "technicalGranted", "everything"),
      leagueDocumentReviewer: ids("documents", "technicalGranted", "everything"),
      gogoModerator: ids("adminModerator", "moderator", "everything"),
      appreciationTag: [], techSupportTag: [],
    });
    expect(await t.mutation(internal.access.seedRoles, {})).toEqual({ created: [], added: 0, removed: 0 });
  });

  it("removes assignments that no grant backs and duplicates, and keeps roles edited since", async () => {
    const { t, accounts } = await fixture();
    await t.mutation(internal.access.seedRoles, {});
    await t.run(async (ctx) => {
      const admin = (await ctx.db.query("roles").withIndex("by_system", (q) => q.eq("system", "admin")).unique())!;
      await ctx.db.patch(admin._id, { name: "Pengurus Inti" });
      await ctx.db.insert("roleAssignments", { ownerId: accounts.member.id, roleId: admin._id, assignedBy: "", assignedAt: 1 });
      await ctx.db.insert("roleAssignments", { ownerId: accounts.admin.id, roleId: admin._id, assignedBy: "", assignedAt: 1 });
    });
    expect(await t.mutation(internal.access.seedRoles, {})).toEqual({ created: [], added: 0, removed: 2 });
    expect(await t.run(async (ctx) => (await ctx.db.query("roles").withIndex("by_system", (q) => q.eq("system", "admin")).unique())!.name)).toBe("Pengurus Inti");
  });
});

describe("permissions from roles (#698)", () => {
  it("match the old rules for every kind of account once the roles are seeded", async () => {
    const { t, accounts } = await fixture();
    await t.mutation(internal.access.seedRoles, {});
    for (const [name, caller] of Object.entries(accounts)) {
      const { before, after } = await both(caller);
      expect(after, name).toEqual(before);
    }
    expect((await both(accounts.owner)).after).toEqual([...permissions].sort());
    expect((await both(accounts.admin)).after).toEqual([...adminPermissions].sort());
    expect((await both(accounts.adminModerator)).after).toEqual([...adminPermissions, "gogo.teachers.manage"].sort());
    expect((await both(accounts.everything)).after).toEqual(["appreciations.review", "gogo.manage", "gogo.teachers.manage", "league.documents.review", "techSupport.handle"]);
    for (const name of ["member", "fresh", "adminInactive", "handlerInactive", "mediaSelf", "technicalInactive", "technicalMember"] as const) {
      expect((await both(accounts[name])).after, name).toEqual([]);
    }
  });

  it("are empty for everyone but owners before the roles are seeded", async () => {
    const { accounts } = await fixture();
    expect((await both(accounts.admin)).after).toEqual([]);
    expect((await both(accounts.owner)).after).toEqual([...permissions].sort());
  });

  it("read a tag role only for a confirmed Core Team or BoD tag, and count each role once", async () => {
    const { t, accounts } = await fixture();
    await t.mutation(internal.access.seedRoles, {});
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
    await t.mutation(internal.access.seedRoles, {});
    await t.run(async (ctx) => {
      const role = (await ctx.db.query("roles").withIndex("by_system", (q) => q.eq("system", "techSupportHandler")).unique())!;
      await ctx.db.patch(role._id, { permissions: ["techSupport.handle", "league.view", "retired.key"] });
    });
    expect((await both(accounts.handler)).after).toEqual(["league.view", "techSupport.handle"]);
  });

  it("let requirePermission through only with the key, refusing with the key's label", async () => {
    const { t, accounts } = await fixture();
    await t.mutation(internal.access.seedRoles, {});
    await expect(accounts.handler.run(async (ctx) => (await requirePermission(ctx, "techSupport.handle")).role)).resolves.toBe("member");
    await expect(accounts.handler.run(async (ctx) => { await requirePermission(ctx, "members.view"); })).rejects.toThrow("Akses ini hanya untuk pemegang izin “Lihat anggota”.");
    await expect(accounts.handlerInactive.run(async (ctx) => { await requirePermission(ctx, "techSupport.handle"); })).rejects.toThrow("dinonaktifkan");
    await expect(accounts.fresh.run(async (ctx) => { await requirePermission(ctx, "techSupport.handle"); })).rejects.toThrow("Selesaikan perkenalan");
    await expect(accounts.ownerNoProfile.run(async (ctx) => { await requirePermission(ctx, "roles.manage"); })).rejects.toThrow("Selesaikan perkenalan");
    await expect(accounts.owner.run(async (ctx) => [...(await requireMemberPermissions(ctx)).permissions])).resolves.toEqual(permissions);
    await expect(accounts.member.run(async (ctx) => [...(await requireMemberPermissions(ctx)).permissions])).resolves.toEqual([]);
  });
});

describe("dual writes from the old setters (#698)", () => {
  it("keep the grant roles in step, so the preview stays clean", async () => {
    const { t, accounts } = await fixture();
    await t.mutation(internal.access.seedRoles, {});
    const { owner, member, admin, handler } = accounts;
    await owner.mutation(api.dashboard.setRole, { ownerId: member.id, role: "admin" });
    await owner.mutation(api.dashboard.setReviewer, { ownerId: handler.id, reviewer: true });
    await owner.mutation(api.dashboard.setLeagueDocumentReviewer, { ownerId: handler.id, reviewer: true });
    await owner.mutation(api.dashboard.setGogoModerator, { ownerId: handler.id, moderator: true });
    await owner.mutation(api.dashboard.setTechSupportHandler, { ownerId: handler.id, handler: false });
    await owner.mutation(api.dashboard.setRole, { ownerId: admin.id, role: "member" });
    expect((await both(member)).after).toEqual([...adminPermissions].sort());
    expect((await both(handler)).after).toEqual(["appreciations.review", "gogo.manage", "gogo.teachers.manage", "league.documents.review"]);
    expect((await both(admin)).after).toEqual([]);
    const preview = await t.action(internal.access.previewRoles, { pageSize: 7 });
    expect(preview).toMatchObject({ accounts: 19, owners: 1, missingSystemRoles: [], differences: 0 });
    // Seeding again finds everything already in step.
    expect(await t.mutation(internal.access.seedRoles, {})).toEqual({ created: [], added: 0, removed: 0 });
  });

  it("write nothing before the roles are seeded", async () => {
    const { t, accounts } = await fixture();
    await accounts.owner.mutation(api.dashboard.setTechSupportHandler, { ownerId: accounts.member.id, handler: true });
    expect(await t.run((ctx) => ctx.db.query("roleAssignments").collect())).toEqual([]);
  });

  it("go with a deleted account", async () => {
    const { t, accounts } = await fixture();
    await t.mutation(internal.access.seedRoles, {});
    const counts = await accounts.owner.mutation(api.dashboard.deleteAccount, { ownerId: accounts.everything.id, confirmName: "Semua" });
    expect(counts.roleAssignments).toBe(4);
    expect(await t.run((ctx) => ctx.db.query("roleAssignments").filter((q) => q.eq(q.field("ownerId"), accounts.everything.id)).collect())).toEqual([]);
  });
});

describe("previewRoles (#698)", () => {
  it("reports every difference before seeding, by account ID and key, and none after", async () => {
    const { t, accounts } = await fixture();
    const before = await t.action(internal.access.previewRoles, {});
    expect(before.missingSystemRoles).toEqual(systemRoles.map((role) => role.system));
    expect(before.accounts).toBe(19);
    expect(before.owners).toBe(1);
    expect(before.accountsWithDifferences.find((row) => row.ownerId === accounts.moderator.id)).toEqual({ ownerId: accounts.moderator.id, lost: ["gogo.manage", "gogo.teachers.manage"], gained: [] });
    expect(before.accountsWithDifferences.map((row) => row.ownerId)).not.toContain(accounts.owner.id);
    expect(before.differences).toBe(11);
    expect(before.keys["techSupport.handle"]).toEqual({ before: 7, after: 1 });

    await t.mutation(internal.access.seedRoles, {});
    const after = await t.action(internal.access.previewRoles, { pageSize: 4 });
    expect(after).toMatchObject({ accounts: 19, owners: 1, missingSystemRoles: [], differences: 0, accountsWithDifferences: [] });
    expect(after.keys["techSupport.handle"]).toEqual({ before: 7, after: 7 });
    expect(after.keys["members.view"]).toEqual({ before: 3, after: 3 });
    expect(after.keys["roles.manage"]).toEqual({ before: 1, after: 1 });
  });

  it("names no one", async () => {
    const { t } = await fixture();
    const text = JSON.stringify(await t.action(internal.access.previewRoles, {}));
    expect(text).not.toMatch(/Anggota|Pengelola|example\.com/);
  });
});
