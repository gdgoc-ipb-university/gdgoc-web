/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import schema from "./schema";
import { withSeededRoles } from "./roles.testing";
import { roleLimits } from "../src/lib/permissions";

const modules = import.meta.glob("./**/*.ts");
const plain = { description: "", tagDivision: null };
const holdsOut = "tidak kamu pegang";
const selfLock = "dari dirimu sendiri";

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return withSeededRoles(t); }
type Test = ReturnType<typeof setup>;
type Caller = Awaited<ReturnType<typeof account>>;

async function account(t: Test, email: string, { onboarded = true, profile = {} as Partial<Doc<"memberProfiles">> } = {}) {
  const name = email.split("@")[0];
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name, email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 3600000, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  await t.run((ctx) => ctx.db.insert("memberProfiles", {
    ownerId: user._id, fullName: name, campus: "IPB University", studyProgram: "Ilmu Komputer",
    nextStep: 4, revision: 4, updatedAt: Date.now(), memberType: "member", ...(onboarded ? { completedAt: Date.now() } : {}), ...profile,
  }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}

/** An account holding one role of its own with these keys, given straight in the database. */
async function holder(t: Test, email: string, keys: string[]) {
  const caller = await account(t, email);
  const roleId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("roles", { name: `Peran ${email}`, description: "", permissions: keys, updatedAt: 1, updatedBy: "test" });
    await ctx.db.insert("roleAssignments", { ownerId: caller.id, roleId: id, assignedBy: "test", assignedAt: 1 });
    return id;
  });
  return Object.assign(caller, { roleId });
}

const keysOf = async (caller: Caller) => (await caller.query(api.dashboard.viewer))?.permissions;
const systemRole = (t: Test, system: string) => t.run(async (ctx) => (await ctx.db.query("roles").withIndex("by_system", (q) => q.eq("system", system)).unique())!._id);
const profileOf = (t: Test, ownerId: string) => t.run(async (ctx) => (await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).unique())!);
const roleLog = (t: Test, roleId: Id<"roles">) => t.run(async (ctx) => (await ctx.db.query("accessLog").collect())
  .filter((row) => row.roleId === roleId).map(({ change, targetId, from, to, detail }) => ({ change, targetId, from, to, detail })));

beforeEach(() => vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com"));
afterEach(() => vi.unstubAllEnvs());

describe("roles (#701)", () => {
  it("creates, lists, edits and deletes a role, and logs each change", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    const id = await owner.mutation(api.roles.create, { name: "  Humas   Tech League ", description: " Publikasi lomba. ", permissions: ["league.manage"], tagDivision: null });
    const listed = await owner.query(api.roles.list, {});
    // The seven seeded roles, flagged, and the new one, with the key `league.manage` needs ticked along.
    expect(listed.filter((role) => role.system)).toHaveLength(7);
    expect(listed.find((role) => role.id === id)).toMatchObject({ name: "Humas Tech League", description: "Publikasi lomba.", permissions: ["league.view", "league.manage"], tagDivision: null, system: false, members: 0 });
    expect(listed.map((role) => role.name)).toEqual([...listed.map((role) => role.name)].sort((a, b) => a.localeCompare(b, "id")));

    await owner.mutation(api.roles.update, { id, name: "Humas", description: "Publikasi.", permissions: ["league.view", "members.view"], tagDivision: null });
    expect(await owner.query(api.roles.get, { id })).toMatchObject({ name: "Humas", permissions: ["members.view", "league.view"], members: [], byTag: [] });
    await owner.mutation(api.roles.update, { id, name: "Humas", description: "Publikasi.", permissions: ["league.view", "members.view"], tagDivision: null });
    await owner.mutation(api.roles.remove, { id });
    expect(await owner.query(api.roles.get, { id })).toBeNull();
    await expect(owner.mutation(api.roles.remove, { id })).rejects.toThrow("tidak ditemukan");
    expect(await roleLog(t, id)).toEqual([
      { change: "roleCreated", targetId: "", from: "", to: "Humas Tech League", detail: undefined },
      { change: "roleUpdated", targetId: "", from: "Humas Tech League", to: "Humas", detail: "+members.view,-league.manage,description" },
      { change: "roleUpdated", targetId: "", from: "Humas", to: "Humas", detail: "" },
      { change: "roleDeleted", targetId: "", from: "Humas", to: "0", detail: undefined },
    ]);
  });

  it("keeps names unique and roles within their limits", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    const id = await owner.mutation(api.roles.create, { name: "Humas", ...plain, permissions: ["nope", "games.moderate"] });
    expect((await owner.query(api.roles.get, { id }))!.permissions).toEqual(["games.moderate"]);
    for (const name of [" humas ", "ADMIN"]) await expect(owner.mutation(api.roles.create, { name, ...plain, permissions: [] })).rejects.toThrow("Sudah ada peran bernama");
    await expect(owner.mutation(api.roles.create, { name: "pemilik", ...plain, permissions: [] })).rejects.toThrow("“Pemilik” sudah dipakai");
    await expect(owner.mutation(api.roles.create, { name: "  ", ...plain, permissions: [] })).rejects.toThrow("Isi nama peran");
    await expect(owner.mutation(api.roles.create, { name: "x".repeat(roleLimits.name + 1), ...plain, permissions: [] })).rejects.toThrow("paling panjang");
    await expect(owner.mutation(api.roles.create, { name: "Desk", description: "x".repeat(roleLimits.description + 1), tagDivision: null, permissions: [] })).rejects.toThrow("paling panjang");
    await expect(owner.mutation(api.roles.create, { name: "Desk", description: "", tagDivision: "Marketing", permissions: [] })).rejects.toThrow("Pilih divisi");
    // Renaming keeps its own name free, in another case; another role's name is taken.
    await owner.mutation(api.roles.update, { id, name: "HUMAS", ...plain, permissions: ["games.moderate"] });
    await expect(owner.mutation(api.roles.update, { id, name: "Admin", ...plain, permissions: [] })).rejects.toThrow("Sudah ada peran bernama");

    const count = (await owner.query(api.roles.list, {})).length;
    await t.run(async (ctx) => { for (let n = count; n < roleLimits.roles; n++) await ctx.db.insert("roles", { name: `Peran ${n}`, description: "", permissions: [], updatedAt: 1, updatedBy: "test" }); });
    await expect(owner.mutation(api.roles.create, { name: "Satu lagi", ...plain, permissions: [] })).rejects.toThrow(`Paling banyak ${roleLimits.roles} peran`);
  });

  it("gives and takes a role, which opens and closes its keys at once, and logs both", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    const member = await account(t, "rania@example.com");
    const id = await owner.mutation(api.roles.create, { name: "Panitia", ...plain, permissions: ["league.view"] });
    expect(await keysOf(member)).toEqual([]);
    await owner.mutation(api.roles.assign, { roleId: id, ownerId: member.id });
    await owner.mutation(api.roles.assign, { roleId: id, ownerId: member.id });
    expect(await member.query(api.dashboard.viewer)).toMatchObject({ permissions: ["league.view"], roles: ["Panitia"] });
    expect(await owner.query(api.roles.get, { id })).toMatchObject({ members: [{ ownerId: member.id, name: "rania", active: true }] });
    expect((await owner.query(api.roles.list, {})).find((role) => role.id === id)).toMatchObject({ members: 1 });
    // Editing the role changes its holders' access at once.
    await owner.mutation(api.roles.update, { id, name: "Panitia", ...plain, permissions: ["league.view", "league.documents.review"] });
    expect(await keysOf(member)).toEqual(["league.view", "league.documents.review"]);
    await owner.mutation(api.roles.unassign, { roleId: id, ownerId: member.id });
    await owner.mutation(api.roles.unassign, { roleId: id, ownerId: member.id });
    expect(await keysOf(member)).toEqual([]);
    // Deleting a role takes it from everyone holding it.
    await owner.mutation(api.roles.assign, { roleId: id, ownerId: member.id });
    await owner.mutation(api.roles.remove, { id });
    expect(await keysOf(member)).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("roleAssignments").withIndex("by_owner", (q) => q.eq("ownerId", member.id)).collect())).toEqual([]);
    expect((await roleLog(t, id)).filter((row) => row.change !== "roleUpdated")).toEqual([
      { change: "roleCreated", targetId: "", from: "", to: "Panitia", detail: undefined },
      { change: "roleAssigned", targetId: member.id, from: "", to: "Panitia", detail: undefined },
      { change: "roleRemoved", targetId: member.id, from: "Panitia", to: "", detail: undefined },
      { change: "roleAssigned", targetId: member.id, from: "", to: "Panitia", detail: undefined },
      { change: "roleDeleted", targetId: "", from: "Panitia", to: "1", detail: undefined },
    ]);
  });

  it("gives roles only to active, onboarded members who are not owners", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    const inactive = await account(t, "nonaktif@example.com", { profile: { deactivatedAt: 1 } });
    const fresh = await account(t, "baru@example.com", { onboarded: false });
    const id = await owner.mutation(api.roles.create, { name: "Panitia", ...plain, permissions: ["league.view"] });
    await expect(owner.mutation(api.roles.assign, { roleId: id, ownerId: owner.id })).rejects.toThrow("Pemilik sudah memegang semua izin");
    await expect(owner.mutation(api.roles.assign, { roleId: id, ownerId: inactive.id })).rejects.toThrow("Aktifkan kembali");
    await expect(owner.mutation(api.roles.assign, { roleId: id, ownerId: fresh.id })).rejects.toThrow("Member tidak ditemukan");
    await expect(owner.mutation(api.roles.assign, { roleId: id, ownerId: "nobody" })).rejects.toThrow("Member tidak ditemukan");
  });

  it("finds by name only the members a role can still be given to", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com", { profile: { fullName: "Rania Pemilik" } });
    const given = await account(t, "rania.putri@example.com", { profile: { fullName: "Rania Putri" } });
    const free = await account(t, "rania.sari@example.com", { profile: { fullName: "Rania Sari", memberType: "core", division: "Technical" } });
    await account(t, "rania.nonaktif@example.com", { profile: { fullName: "Rania Nonaktif", deactivatedAt: 1 } });
    await account(t, "rania.baru@example.com", { onboarded: false, profile: { fullName: "Rania Baru" } });
    const id = await owner.mutation(api.roles.create, { name: "Panitia", ...plain, permissions: ["league.view"] });
    await owner.mutation(api.roles.assign, { roleId: id, ownerId: given.id });
    expect(await owner.query(api.roles.candidates, { roleId: id, search: "Rania" })).toEqual([{ ownerId: free.id, name: "Rania Sari", tag: "Core Team · Technical" }]);
    expect(await owner.query(api.roles.candidates, { roleId: id, search: "R" })).toEqual([]);
  });

  it("lists one member's roles, by hand with the date and by tag", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    const member = await account(t, "inti@example.com", { profile: { memberType: "core", division: "Technical", tagConfirmedAt: 1 } });
    const fresh = await account(t, "baru@example.com", { onboarded: false });
    const id = await owner.mutation(api.roles.create, { name: "Panitia", ...plain, permissions: ["league.view"] });
    await owner.mutation(api.roles.assign, { roleId: id, ownerId: member.id });
    const mine = await owner.query(api.roles.memberRoles, { ownerId: member.id });
    expect(mine).toMatchObject({ owner: false, active: true });
    const held = mine!.roles.filter((role) => role.held).map(({ name, held, since }) => ({ name, held, given: since !== null }));
    expect(held).toEqual([{ name: "Core Team & BoD Technical", held: "tag", given: false }, { name: "Panitia", held: "hand", given: true }]);
    expect(mine!.roles.length).toBe(8);
    expect((await owner.query(api.roles.memberRoles, { ownerId: owner.id }))?.owner).toBe(true);
    expect(await owner.query(api.roles.memberRoles, { ownerId: fresh.id })).toBeNull();
  });

  it("gives a tag role by tag only, lists its holders apart, and keeps by-tag and by-hand roles apart", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    const technical = await account(t, "tech@example.com", { profile: { memberType: "core", division: "Technical", tagConfirmedAt: 1 } });
    await account(t, "techself@example.com", { profile: { memberType: "core", division: "Technical" } });
    await account(t, "techoff@example.com", { profile: { memberType: "bod", division: "Technical", tagConfirmedAt: 1, deactivatedAt: 1 } });
    const media = await account(t, "media@example.com", { profile: { memberType: "core", division: "Media & Creative", tagConfirmedAt: 1 } });
    await owner.query(api.roles.list, {});
    const tagRole = await systemRole(t, "techSupportTag");
    expect(await owner.query(api.roles.get, { id: tagRole })).toMatchObject({ tagDivision: "Technical", members: [], byTag: [{ ownerId: technical.id, name: "tech" }] });
    expect((await owner.query(api.roles.list, {})).find((role) => role.id === tagRole)).toMatchObject({ members: 1 });
    await expect(owner.mutation(api.roles.assign, { roleId: tagRole, ownerId: media.id })).rejects.toThrow("otomatis untuk Core Team dan BoD Technical");

    const given = await owner.mutation(api.roles.create, { name: "Panitia", ...plain, permissions: ["league.view"] });
    await owner.mutation(api.roles.assign, { roleId: given, ownerId: technical.id });
    await expect(owner.mutation(api.roles.update, { id: given, name: "Panitia", description: "", tagDivision: "Technical", permissions: ["league.view"] })).rejects.toThrow("sudah diberikan langsung");
    // A role nobody was given takes a tag rule, and the tag's holders get its keys.
    const tagged = await owner.mutation(api.roles.create, { name: "Juri", ...plain, permissions: ["games.moderate"] });
    await owner.mutation(api.roles.update, { id: tagged, name: "Juri", description: "", tagDivision: "Media & Creative", permissions: ["games.moderate"] });
    expect(await keysOf(media)).toContain("games.moderate");
    expect(await roleLog(t, tagged)).toContainEqual({ change: "roleUpdated", targetId: "", from: "Juri", to: "Juri", detail: "tag:Media & Creative" });
    await owner.mutation(api.roles.update, { id: tagged, name: "Juri", ...plain, permissions: ["games.moderate"] });
    expect(await keysOf(media)).not.toContain("games.moderate");
  });

  it("names whoever gave or took a role last on the member's page, writes no old grant (#702), and never deletes a system role", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    const member = await account(t, "rania@example.com");
    await owner.query(api.roles.list, {});
    const [admin, reviewer] = await Promise.all([systemRole(t, "admin"), systemRole(t, "appreciationReviewer")]);
    await owner.mutation(api.roles.assign, { roleId: admin, ownerId: member.id });
    await owner.mutation(api.roles.assign, { roleId: reviewer, ownerId: member.id });
    expect(await member.query(api.dashboard.viewer)).toMatchObject({ role: "member", roles: ["Admin", "Peninjau Apresiasi"] });
    const profile = await profileOf(t, member.id);
    expect(profile).toMatchObject({ accessUpdatedBy: owner.id });
    expect(profile).not.toHaveProperty("role");
    expect(profile).not.toHaveProperty("appreciationReviewer");
    await t.run(async (ctx) => ctx.db.patch(profile!._id, { accessUpdatedBy: undefined }));
    await owner.mutation(api.roles.unassign, { roleId: admin, ownerId: member.id });
    await owner.mutation(api.roles.unassign, { roleId: reviewer, ownerId: member.id });
    expect(await member.query(api.dashboard.viewer)).toMatchObject({ role: "member", permissions: [], roles: [] });
    expect(await profileOf(t, member.id)).toMatchObject({ accessUpdatedBy: owner.id });

    await expect(owner.mutation(api.roles.remove, { id: admin })).rejects.toThrow("Peran bawaan tidak bisa dihapus");
    await owner.mutation(api.roles.update, { id: admin, name: "Pengurus", description: "Semua halaman pengurus.", permissions: ["members.view"], tagDivision: null });
    expect(await owner.query(api.roles.get, { id: admin })).toMatchObject({ name: "Pengurus", system: true, permissions: ["members.view"] });
  });
});

describe("no escalation (#701, ADR 0023)", () => {
  it("lets only holders of roles.manage create, edit, delete, give or take roles", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    const member = await account(t, "rania@example.com");
    const almost = await holder(t, "almost@example.com", ["members.view", "members.manage", "members.delete", "accessLog.view"]);
    const id = await owner.mutation(api.roles.create, { name: "Panitia", ...plain, permissions: [] });
    for (const call of [
      almost.query(api.roles.list, {}), almost.query(api.roles.get, { id }),
      almost.mutation(api.roles.create, { name: "Lain", ...plain, permissions: [] }), almost.mutation(api.roles.update, { id, name: "Lain", ...plain, permissions: [] }),
      almost.mutation(api.roles.remove, { id }), almost.mutation(api.roles.assign, { roleId: id, ownerId: member.id }), almost.mutation(api.roles.unassign, { roleId: id, ownerId: member.id }),
    ]) await expect(call).rejects.toThrow("pemegang izin “Kelola peran”");
  });

  it("adds or removes only keys the caller holds", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    const manager = await holder(t, "manager@example.com", ["roles.manage", "members.view"]);
    await manager.mutation(api.roles.create, { name: "Penyapa", ...plain, permissions: ["members.view"] });
    await expect(manager.mutation(api.roles.create, { name: "Liga", ...plain, permissions: ["league.view"] })).rejects.toThrow(`${holdsOut}: “Lihat Tech League”`);
    // A key's requirements count as well, and so does the key itself.
    await expect(manager.mutation(api.roles.create, { name: "Pengelola", ...plain, permissions: ["members.manage"] })).rejects.toThrow(`${holdsOut}: “Kelola anggota”`);
    const id = await owner.mutation(api.roles.create, { name: "Liga", ...plain, permissions: ["league.view"] });
    // Renaming, or adding a key the caller holds, leaves the role's other keys alone.
    await manager.mutation(api.roles.update, { id, name: "Liga 2026", description: "Musim ini.", tagDivision: null, permissions: ["league.view", "members.view"] });
    await expect(manager.mutation(api.roles.update, { id, name: "Liga 2026", ...plain, permissions: ["members.view"] })).rejects.toThrow(`${holdsOut}: “Lihat Tech League”`);
    await expect(manager.mutation(api.roles.update, { id, name: "Liga 2026", ...plain, permissions: ["league.view", "members.view", "games.moderate"] })).rejects.toThrow(`${holdsOut}: “Moderasi papan skor”`);
  });

  it("gives, takes or deletes only roles whose keys the caller all holds", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    const member = await account(t, "rania@example.com");
    const other = await account(t, "dika@example.com");
    const manager = await holder(t, "manager@example.com", ["roles.manage", "members.view"]);
    const id = await owner.mutation(api.roles.create, { name: "Liga", ...plain, permissions: ["league.view", "members.view"] });
    await owner.mutation(api.roles.assign, { roleId: id, ownerId: member.id });
    await expect(manager.mutation(api.roles.assign, { roleId: id, ownerId: other.id })).rejects.toThrow(`${holdsOut}: “Lihat Tech League”`);
    await expect(manager.mutation(api.roles.unassign, { roleId: id, ownerId: member.id })).rejects.toThrow(`${holdsOut}: “Lihat Tech League”`);
    await expect(manager.mutation(api.roles.remove, { id })).rejects.toThrow(`${holdsOut}: “Lihat Tech League”`);
    await expect(manager.mutation(api.roles.assign, { roleId: await systemRole(t, "admin"), ownerId: other.id })).rejects.toThrow(holdsOut);
    expect(await keysOf(other)).toEqual([]);
    expect(await keysOf(member)).toEqual(["members.view", "league.view"]);
  });

  it("counts setting or clearing a tag rule as giving or taking the role", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    const manager = await holder(t, "manager@example.com", ["roles.manage", "members.view"]);
    const id = await owner.mutation(api.roles.create, { name: "Liga", ...plain, permissions: ["league.view"] });
    await expect(manager.mutation(api.roles.update, { id, name: "Liga", description: "", tagDivision: "Technical", permissions: ["league.view"] })).rejects.toThrow(`${holdsOut}: “Lihat Tech League”`);
    await owner.mutation(api.roles.update, { id, name: "Liga", description: "", tagDivision: "Technical", permissions: ["league.view"] });
    await expect(manager.mutation(api.roles.update, { id, name: "Liga", ...plain, permissions: ["league.view"] })).rejects.toThrow(`${holdsOut}: “Lihat Tech League”`);
    await expect(manager.mutation(api.roles.update, { id, name: "Liga", description: "", tagDivision: "Media & Creative", permissions: ["league.view"] })).rejects.toThrow(holdsOut);
  });

  it("never lets a caller end their own roles.manage, by editing, deleting or taking a role", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    const manager = await holder(t, "manager@example.com", ["roles.manage", "members.view"]);
    const own = manager.roleId;
    const name = `Peran manager@example.com`;
    await expect(manager.mutation(api.roles.update, { id: own, name, ...plain, permissions: ["members.view"] })).rejects.toThrow(selfLock);
    await expect(manager.mutation(api.roles.remove, { id: own })).rejects.toThrow(selfLock);
    await expect(manager.mutation(api.roles.unassign, { roleId: own, ownerId: manager.id })).rejects.toThrow(selfLock);
    expect(await keysOf(manager)).toContain("roles.manage");
    // With roles.manage from a second role too, the first can go.
    const second = await owner.mutation(api.roles.create, { name: "Pengelola Peran", ...plain, permissions: ["roles.manage"] });
    await owner.mutation(api.roles.assign, { roleId: second, ownerId: manager.id });
    await manager.mutation(api.roles.update, { id: own, name, ...plain, permissions: ["members.view"] });
    await expect(manager.mutation(api.roles.unassign, { roleId: second, ownerId: manager.id })).rejects.toThrow(selfLock);
    // Owners hold every key whatever their roles, and take it from anyone.
    await owner.mutation(api.roles.unassign, { roleId: second, ownerId: manager.id });
    await expect(manager.query(api.roles.list, {})).rejects.toThrow("pemegang izin “Kelola peran”");
  });

  it("never leaves no one able to manage roles, even before any owner has signed in", async () => {
    const t = setup();
    const first = await holder(t, "first@example.com", ["roles.manage"]);
    const second = await holder(t, "second@example.com", ["roles.manage"]);
    await second.mutation(api.roles.unassign, { roleId: first.roleId, ownerId: first.id });
    await expect(first.query(api.roles.list, {})).rejects.toThrow("pemegang izin “Kelola peran”");
    for (const call of [
      second.mutation(api.roles.unassign, { roleId: second.roleId, ownerId: second.id }),
      second.mutation(api.roles.update, { id: second.roleId, name: "Lepas", ...plain, permissions: [] }),
      second.mutation(api.roles.remove, { id: second.roleId }),
    ]) await expect(call).rejects.toThrow(selfLock);
    expect(await keysOf(second)).toEqual(["roles.manage"]);
  });
});
