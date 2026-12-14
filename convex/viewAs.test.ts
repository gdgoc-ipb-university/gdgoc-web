/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { giveRole, systemRoleId, withSeededRoles } from "./roles.testing";
import { leagueSeason } from "../src/lib/league-team";
import { normalizePermissions } from "../src/lib/permissions";

const modules = import.meta.glob("./**/*.ts");
const reason = "Tiket #12: pembayaran gagal";
const holdsOut = "izin yang tidak kamu pegang";

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return withSeededRoles(t); }
type Test = ReturnType<typeof setup>;

/** An account with a member profile, a Tech League participant profile, or both; `keys` gives it a role of its own. */
async function account(t: Test, email: string, name: string, { member = true, participant = false, keys = [] as string[] } = {}) {
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name, email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 7200000, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  await t.run(async (ctx) => {
    if (member) await ctx.db.insert("memberProfiles", { ownerId: user._id, fullName: name, campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 4, updatedAt: Date.now(), memberType: "member", completedAt: Date.now() });
    if (participant) await ctx.db.insert("leagueParticipants", { ownerId: user._id, season: leagueSeason, fullName: name, institutionKind: "school", campus: "SMA Negeri 1 Bogor", studyProgram: "IPA", completedAt: Date.now(), updatedAt: Date.now() });
    if (keys.length) {
      const roleId = await ctx.db.insert("roles", { name: `Peran ${name}`, description: "", permissions: normalizePermissions(keys), updatedAt: 1, updatedBy: "test" });
      await ctx.db.insert("roleAssignments", { ownerId: user._id, roleId, assignedBy: "test", assignedAt: 1 });
    }
  });
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string, sessionId: session._id as string });
}

async function people(t: Test) {
  const owner = await account(t, "owner@example.com", "Aldio");
  const member = await account(t, "member@example.com", "Rania Putri");
  const entrant = await account(t, "entrant@example.com", "Bima Siswa", { member: false, participant: true });
  const admin = await account(t, "admin@example.com", "Admin");
  await giveRole(t, owner, admin.id, "admin");
  // Holds the key and what a support role needs to read members, but not the rest of Admin's keys.
  const support = await account(t, "support@example.com", "Dukungan", { keys: ["impersonate.view", "members.view"] });
  return { owner, member, entrant, admin, support };
}

const user = (ownerId: string) => ({ kind: "user" as const, ownerId });
const role = (roleId: Id<"roles"> | null) => ({ kind: "role" as const, roleId });
const log = (t: Test) => t.run(async (ctx) => (await ctx.db.query("accessLog").collect())
  .filter((row) => row.change.startsWith("viewAs")).map(({ actorId, targetId, change, from, to, detail, roleId }) => ({ actorId, targetId, change, from, to, detail, roleId })));

beforeEach(() => vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com"));
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("who may view as whom (#802)", () => {
  it("is for holders of impersonate.view: owners by default, not admins", async () => {
    const t = setup();
    const { owner, member, admin } = await people(t);
    await expect(admin.mutation(api.viewAs.start, { target: user(member.id), reason })).rejects.toThrow("Lihat sebagai");
    await expect(member.mutation(api.viewAs.start, { target: user(admin.id), reason })).rejects.toThrow("Lihat sebagai");
    await expect(owner.mutation(api.viewAs.start, { target: user(member.id), reason })).resolves.toEqual({ expiresAt: expect.any(Number), home: "dashboard" });
  });

  it("can drain views before a frontend rollback without losing the actor or the audit", async () => {
    const t = setup();
    const { owner, member } = await people(t);
    const args = { target: user(member.id), reason };
    await owner.mutation(api.viewAs.start, args);
    vi.stubEnv("VIEW_AS_STARTS_PAUSED", "true");
    expect((await owner.query(api.auth.viewer, {}))?.id).toBe(member.id);
    await owner.mutation(api.viewAs.stop, {});
    expect(await owner.query(api.auth.viewer, {})).toMatchObject({ id: owner.id, owner: true });
    await expect(owner.mutation(api.viewAs.start, args)).rejects.toThrow("sedang dijeda");
    await expect(owner.mutation(api.viewAs.start, { target: role(null), reason })).rejects.toThrow("sedang dijeda");
    expect(await owner.query(api.viewAs.current, {})).toBeNull();
    expect((await log(t)).map((row) => [row.change, row.actorId])).toEqual([["viewAsStarted", owner.id], ["viewAsEnded", owner.id]]);
  });

  it("never shows an owner or yourself", async () => {
    const t = setup();
    const { owner, support } = await people(t);
    await expect(support.mutation(api.viewAs.start, { target: user(owner.id), reason })).rejects.toThrow("Tampilan pemilik tidak bisa dibuka");
    await expect(owner.mutation(api.viewAs.start, { target: user(owner.id), reason })).rejects.toThrow("dirimu sendiri");
    await expect(support.mutation(api.viewAs.start, { target: user(support.id), reason })).rejects.toThrow("dirimu sendiri");
  });

  it("refuses a member or a role holding a key the viewer lacks", async () => {
    const t = setup();
    const { member, admin, support, entrant } = await people(t);
    await expect(support.mutation(api.viewAs.start, { target: user(admin.id), reason })).rejects.toThrow(`Kamu tidak bisa melihat sebagai Admin: ia memegang ${holdsOut}: “Kelola anggota”`);
    await expect(support.mutation(api.viewAs.start, { target: role(await systemRoleId(t, "admin")), reason })).rejects.toThrow(`peran “Admin”: peran ini membawa ${holdsOut}`);
    // A member, a participant who isn't one, a role within the viewer's keys and a member without a role are all fine.
    const readers = await t.run((ctx) => ctx.db.insert("roles", { name: "Pembaca", description: "", permissions: ["members.view"], updatedAt: 1, updatedBy: "test" }));
    for (const target of [user(member.id), user(entrant.id), role(readers), role(null)]) {
      await support.mutation(api.viewAs.start, { target, reason });
      await support.mutation(api.viewAs.stop, {});
    }
  });

  it("finds the account or role, and sends a participant who isn't a member to the league", async () => {
    const t = setup();
    const { owner, entrant } = await people(t);
    await expect(owner.mutation(api.viewAs.start, { target: user("missing"), reason })).rejects.toThrow("tidak ditemukan");
    const gone = await t.run(async (ctx) => { const id = await ctx.db.insert("roles", { name: "Lama", description: "", permissions: [], updatedAt: 1, updatedBy: "test" }); await ctx.db.delete(id); return id; });
    await expect(owner.mutation(api.viewAs.start, { target: role(gone), reason })).rejects.toThrow("tidak ditemukan");
    await expect(owner.mutation(api.viewAs.start, { target: user(entrant.id), reason })).resolves.toMatchObject({ home: "league" });
  });

  it("needs a reason of 10 to 300 characters, kept on one line", async () => {
    const t = setup();
    const { owner, member } = await people(t);
    await expect(owner.mutation(api.viewAs.start, { target: user(member.id), reason: "  cek   " })).rejects.toThrow("paling sedikit 10 karakter");
    await expect(owner.mutation(api.viewAs.start, { target: user(member.id), reason: "x".repeat(301) })).rejects.toThrow("paling panjang 300");
    await owner.mutation(api.viewAs.start, { target: user(member.id), reason: "  Tiket #12:\n pembayaran   gagal " });
    expect(await owner.query(api.viewAs.current, {})).toMatchObject({ reason });
  });
});

describe("a running view (#802)", () => {
  it("belongs to the session that started it, and can't start another", async () => {
    const t = setup();
    const { owner, member, entrant } = await people(t);
    await owner.mutation(api.viewAs.start, { target: user(member.id), reason });
    expect(await owner.query(api.viewAs.current, {})).toEqual({
      mode: "user", kind: "member", name: "Rania Putri", reason, startedAt: expect.any(Number), expiresAt: expect.any(Number), allowed: true,
    });
    await expect(owner.mutation(api.viewAs.start, { target: user(entrant.id), reason })).rejects.toThrow("Hanya baca");
    // The same account on another device has its own session, and no view.
    const elsewhere = t.withIdentity({ subject: owner.id, sessionId: "another-session", email: "owner@example.com" });
    expect(await elsewhere.query(api.viewAs.current, {})).toBeNull();
    expect(await member.query(api.viewAs.current, {})).toBeNull();
  });

  it("names a participant, a role, and a member without one", async () => {
    const t = setup();
    const { owner, entrant } = await people(t);
    await owner.mutation(api.viewAs.start, { target: user(entrant.id), reason });
    expect(await owner.query(api.viewAs.current, {})).toMatchObject({ mode: "user", kind: "participant", name: "Bima Siswa" });
    await owner.mutation(api.viewAs.stop, {});
    await owner.mutation(api.viewAs.start, { target: role(await systemRoleId(t, "admin")), reason });
    expect(await owner.query(api.viewAs.current, {})).toMatchObject({ mode: "role", kind: "role", name: "Admin" });
    await owner.mutation(api.viewAs.stop, {});
    await owner.mutation(api.viewAs.start, { target: role(null), reason });
    expect(await owner.query(api.viewAs.current, {})).toMatchObject({ mode: "role", kind: "role", name: "Member tanpa peran" });
  });

  it("logs each start and end with the member or role, the length and the reason", async () => {
    const t = setup();
    const { owner, member } = await people(t);
    const adminRole = await systemRoleId(t, "admin");
    await owner.mutation(api.viewAs.start, { target: user(member.id), reason });
    await owner.mutation(api.viewAs.stop, {});
    await owner.mutation(api.viewAs.stop, {});
    await owner.mutation(api.viewAs.start, { target: role(adminRole), reason: "Cek menu staf Admin", minutes: 60 });
    await owner.mutation(api.viewAs.stop, {});
    expect(await log(t)).toEqual([
      { actorId: owner.id, targetId: member.id, change: "viewAsStarted", from: "30", to: reason, detail: "user", roleId: undefined },
      { actorId: owner.id, targetId: member.id, change: "viewAsEnded", from: "", to: "stopped", detail: "user", roleId: undefined },
      { actorId: owner.id, targetId: "", change: "viewAsStarted", from: "60", to: "Cek menu staf Admin", detail: "role:Admin", roleId: adminRole },
      { actorId: owner.id, targetId: "", change: "viewAsEnded", from: "", to: "stopped", detail: "role:Admin", roleId: adminRole },
    ]);
  });

  it("ends by itself after 30 minutes, with a log line", async () => {
    vi.useFakeTimers();
    const t = setup();
    const { owner, member } = await people(t);
    const { expiresAt } = await owner.mutation(api.viewAs.start, { target: user(member.id), reason });
    expect(expiresAt - Date.now()).toBe(30 * 60_000);
    vi.advanceTimersByTime(29 * 60_000);
    await t.finishInProgressScheduledFunctions();
    expect(await owner.query(api.viewAs.current, {})).not.toBeNull();
    vi.advanceTimersByTime(60_000);
    await t.finishInProgressScheduledFunctions();
    expect(await owner.query(api.viewAs.current, {})).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("viewAs").collect())).toEqual([]);
    expect((await log(t)).map((row) => `${row.change}:${row.to}`)).toEqual([`viewAsStarted:${reason}`, "viewAsEnded:expired"]);
    // A new view can start once it ended.
    await owner.mutation(api.viewAs.start, { target: user(member.id), reason });
  });

  it("lasts the 15 or 60 minutes chosen instead, and can't be extended", async () => {
    vi.useFakeTimers();
    const t = setup();
    const { owner, member } = await people(t);
    for (const minutes of [15, 60] as const) {
      const { expiresAt } = await owner.mutation(api.viewAs.start, { target: user(member.id), reason, minutes });
      expect(expiresAt - Date.now()).toBe(minutes * 60_000);
      // More time means ending this view and starting a new one, with a new reason.
      await expect(owner.mutation(api.viewAs.start, { target: user(member.id), reason, minutes: 60 })).rejects.toThrow("Hanya baca");
      vi.advanceTimersByTime(minutes * 60_000);
      await t.finishInProgressScheduledFunctions();
      expect(await owner.query(api.viewAs.current, {})).toBeNull();
    }
    await expect(owner.mutation(api.viewAs.start, { target: user(member.id), reason, minutes: 45 as never })).rejects.toThrow(/Validator error/);
    expect((await log(t)).filter((row) => row.change === "viewAsStarted").map((row) => row.from)).toEqual(["15", "60"]);
  });

  it("stops counting as allowed when the viewer loses the key or the member gains one, and logs that", async () => {
    const t = setup();
    const { owner, member, support } = await people(t);
    await support.mutation(api.viewAs.start, { target: user(member.id), reason });
    expect(await support.query(api.viewAs.current, {})).toMatchObject({ allowed: true });
    await giveRole(t, owner, member.id, "leagueDocumentReviewer");
    expect(await support.query(api.viewAs.current, {})).toMatchObject({ allowed: false });
    await support.mutation(api.viewAs.stop, {});
    expect((await log(t)).at(-1)).toMatchObject({ change: "viewAsEnded", to: "revoked" });
  });
});

describe("what a view shows (#803)", () => {
  it("is the member's own account on both hosts, which share the session", async () => {
    const t = setup();
    const { owner, member, entrant } = await people(t);
    await owner.mutation(api.viewAs.start, { target: user(member.id), reason });
    // The member dashboard (www) and the Tech League pages read the same session, so both show the member.
    expect(await owner.query(api.dashboard.viewer, {})).toMatchObject({ id: member.id, name: "Rania Putri", role: "member", permissions: [], roles: [] });
    expect(await owner.query(api.auth.viewer, {})).toMatchObject({ id: member.id, email: "member@example.com", owner: false });
    expect(await owner.query(api.members.profile, {})).toMatchObject({ ownerId: member.id });
    expect(await owner.query(api.league.mine, {})).toMatchObject({ eligible: false, reason: "profile" });
    await owner.mutation(api.viewAs.stop, {});
    await owner.mutation(api.viewAs.start, { target: user(entrant.id), reason });
    expect(await owner.query(api.league.mine, {})).toMatchObject({ eligible: true, member: false, profile: { fullName: "Bima Siswa", campus: "SMA Negeri 1 Bogor" }, team: null });
    expect(await owner.query(api.dashboard.viewer, {})).toMatchObject({ id: entrant.id, onboarded: false });
    // Staff pages refuse as they refuse the participant, who has no member profile.
    await expect(owner.query(api.dashboard.members, { search: "", filters: {}, page: 1, pageSize: 25 })).rejects.toThrow("Selesaikan perkenalan");
    await owner.mutation(api.viewAs.stop, {});
    expect(await owner.query(api.dashboard.viewer, {})).toMatchObject({ id: owner.id, role: "owner" });
  });

  it("is the viewer's own account holding only the role's keys, or none", async () => {
    const t = setup();
    const { owner } = await people(t);
    await owner.mutation(api.viewAs.start, { target: role(await systemRoleId(t, "admin")), reason });
    const asAdmin = await owner.query(api.dashboard.viewer, {});
    expect(asAdmin).toMatchObject({ id: owner.id, role: "member", roles: ["Admin"] });
    expect(asAdmin?.permissions).toContain("members.view");
    expect(asAdmin?.permissions).not.toContain("members.export");
    await expect(owner.query(api.dashboard.members, { search: "", filters: {}, page: 1, pageSize: 25 })).resolves.toBeTruthy();
    await expect(owner.query(api.dashboard.accessLog, { paginationOpts: { numItems: 5, cursor: null } })).rejects.toThrow("hanya untuk");
    await owner.mutation(api.viewAs.stop, {});
    await owner.mutation(api.viewAs.start, { target: role(null), reason });
    expect(await owner.query(api.dashboard.viewer, {})).toMatchObject({ id: owner.id, role: "member", permissions: [], roles: [] });
    await expect(owner.query(api.dashboard.members, { search: "", filters: {}, page: 1, pageSize: 25 })).rejects.toThrow("hanya untuk");
  });

  it("shows a deactivated member as deactivated", async () => {
    const t = setup();
    const { owner, member } = await people(t);
    await owner.mutation(api.dashboard.setActive, { ownerId: member.id, active: false });
    await owner.mutation(api.viewAs.start, { target: user(member.id), reason });
    expect(await owner.query(api.dashboard.viewer, {})).toMatchObject({ id: member.id, active: false });
  });

  it("goes back to the viewer's own account when the member gains a key the viewer lacks, or the viewer loses the key", async () => {
    const t = setup();
    const { owner, member, support } = await people(t);
    await support.mutation(api.viewAs.start, { target: user(member.id), reason });
    expect(await support.query(api.dashboard.viewer, {})).toMatchObject({ id: member.id });
    await giveRole(t, owner, member.id, "leagueDocumentReviewer");
    expect(await support.query(api.dashboard.viewer, {})).toMatchObject({ id: support.id });
    // Still read-only until the view is ended.
    await expect(support.mutation(api.cards.ensure, {})).rejects.toThrow("Hanya baca");
    await support.mutation(api.viewAs.stop, {});

    await support.mutation(api.viewAs.start, { target: role(null), reason });
    expect(await support.query(api.dashboard.viewer, {})).toMatchObject({ permissions: [] });
    await t.run(async (ctx) => {
      const own = (await ctx.db.query("roleAssignments").withIndex("by_owner", (q) => q.eq("ownerId", support.id)).collect())[0];
      await ctx.db.patch(own.roleId, { permissions: ["members.view"] });
    });
    expect(await support.query(api.dashboard.viewer, {})).toMatchObject({ id: support.id, permissions: ["members.view"] });
  });

  it("ends with its 30 minutes on both hosts", async () => {
    vi.useFakeTimers();
    const t = setup();
    const { owner, entrant } = await people(t);
    await owner.mutation(api.viewAs.start, { target: user(entrant.id), reason });
    expect(await owner.query(api.league.mine, {})).toMatchObject({ profile: { fullName: "Bima Siswa" } });
    vi.advanceTimersByTime(30 * 60_000);
    // Past its end, a view shows nothing more even before the scheduled end runs, and writes work again.
    expect(await owner.query(api.dashboard.viewer, {})).toMatchObject({ id: owner.id });
    await expect(owner.mutation(api.cards.ensure, {})).resolves.not.toThrow();
    await t.finishInProgressScheduledFunctions();
    expect(await owner.query(api.league.mine, {})).toMatchObject({ reason: "profile" });
  });
});

describe("the picker (#805)", () => {
  it("finds members and participants by name, each with how a view shows them and why not", async () => {
    const t = setup();
    const { owner, member, entrant, admin, support } = await people(t);
    expect(await support.query(api.viewAs.targets, { search: "Rania" })).toEqual([{ ownerId: member.id, name: "Rania Putri", email: "member@example.com", kind: "member", refusal: null }]);
    expect(await support.query(api.viewAs.targets, { search: "Bima" })).toEqual([{ ownerId: entrant.id, name: "Bima Siswa", email: "entrant@example.com", kind: "participant", refusal: null }]);
    const [refused] = await support.query(api.viewAs.targets, { search: "Admin" });
    expect(refused).toMatchObject({ ownerId: admin.id, refusal: expect.stringContaining(holdsOut) });
    expect((await support.query(api.viewAs.targets, { search: "Aldio" }))[0].refusal).toMatch("Tampilan pemilik tidak bisa dibuka");
    expect((await owner.query(api.viewAs.targets, { search: "Admin" }))[0].refusal).toBeNull();
    expect(await support.query(api.viewAs.targets, { search: " R " })).toEqual([]);
  });

  it("finds an account stuck before onboarding by its whole email", async () => {
    const t = setup();
    const { support } = await people(t);
    const stuck = await account(t, "baru@example.com", "Akun Baru", { member: false });
    expect(await support.query(api.viewAs.targets, { search: " Baru@Example.com " })).toEqual([{ ownerId: stuck.id, name: "Akun Baru", email: "baru@example.com", kind: "account", refusal: null }]);
    expect(await support.query(api.viewAs.targets, { search: "baru@example" })).toEqual([]);
    expect(await support.query(api.viewAs.target, { ownerId: stuck.id })).toMatchObject({ name: "Akun Baru", kind: "account", refusal: null });
  });

  it("lists the roles after a member without one, with what each carries", async () => {
    const t = setup();
    const { owner, support } = await people(t);
    const rows = await support.query(api.viewAs.roles, {});
    expect(rows[0]).toEqual({ roleId: null, name: "Member tanpa peran", keys: 0, refusal: null });
    expect(rows.find((row) => row.name === "Admin")).toMatchObject({ keys: expect.any(Number), refusal: expect.stringContaining(holdsOut) });
    expect(rows.find((row) => row.name === "Peran Dukungan")).toMatchObject({ keys: 2, refusal: null });
    expect((await owner.query(api.viewAs.roles, {})).every((row) => row.refusal === null)).toBe(true);
  });
});
