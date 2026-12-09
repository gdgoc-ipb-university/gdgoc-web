/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import schema from "./schema";
import { giveRole, withSeededRoles } from "./roles.testing";
import { toJakartaInput } from "../src/lib/assignment";

const modules = import.meta.glob("./**/*.ts");

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return withSeededRoles(t); }
type Test = ReturnType<typeof setup>;

async function account(t: Test, email: string, fullName: string, profile: Partial<Doc<"memberProfiles">> = { completedAt: 1 }) {
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name: fullName, email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 3600000, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  await t.run((ctx) => ctx.db.insert("memberProfiles", {
    ownerId: user._id, fullName, campus: `Kampus ${fullName}`, studyProgram: "Ilmu Komputer", nextStep: 4, revision: 4, updatedAt: Date.now(), memberType: "member", ...profile,
  }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}

/** An account holding one role of its own with exactly these keys. */
async function holder(t: Test, email: string, fullName: string, keys: string[]) {
  const caller = await account(t, email, fullName);
  await t.run(async (ctx) => {
    const roleId = await ctx.db.insert("roles", { name: email, description: "", permissions: keys, updatedAt: 1, updatedBy: "test" });
    await ctx.db.insert("roleAssignments", { ownerId: caller.id, roleId, assignedBy: "test", assignedAt: 1 });
  });
  return caller;
}

/**
 * Everyone named Rania: an owner, an admin (who reviews and keeps the door by role), a member free to pick, a
 * deactivated one and one still onboarding. Staff without `members.view` manage tasks, gatherings and programs.
 */
async function world() {
  const t = setup();
  const owner = await account(t, "owner@example.com", "Rania Pemilik");
  const admin = await account(t, "admin@example.com", "Rania Admin");
  await giveRole(t, owner, admin.id, "admin");
  const free = await account(t, "putri@example.com", "Rania Putri");
  await account(t, "off@example.com", "Rania Nonaktif", { completedAt: 1, deactivatedAt: 2 });
  await account(t, "baru@example.com", "Rania Baru", {});
  const manager = await holder(t, "manager@example.com", "Sari Pengelola", ["assignments.manage", "gatherings.manage", "programs.manage", "programs.view"]);
  return { t, owner, admin, free, manager };
}

const names = (options: { name: string }[]) => options.map((option) => option.name).sort();
const due = () => new Date(Date.now() + 55 * 3600000).toISOString().slice(0, 16);

beforeEach(() => vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com"));
afterEach(() => vi.unstubAllEnvs());

describe("member pickers (#683)", () => {
  it("offers a task's reviewers from active members who cannot review it yet, with the campus for those who see it", async () => {
    const { t, owner, admin, free, manager } = await world();
    const reviewer = await account(t, "penilai@example.com", "Rania Penilai");
    await holder(t, "grader@example.com", "Rania Grader", ["assignments.review"]);
    const id = await owner.mutation(api.assignments.create, { values: { title: "Tugas", description: "Kerjakan.", dueAt: due() }, publish: true });
    await owner.mutation(api.assignments.setReviewer, { id, ownerId: reviewer.id, reviewer: true });

    expect(await admin.query(api.assignments.reviewerOptions, { id, search: "Rania" })).toEqual([{ ownerId: free.id, name: "Rania Putri", campus: "Kampus Rania Putri" }]);
    expect(await manager.query(api.assignments.reviewerOptions, { id, search: " rania " })).toEqual([{ ownerId: free.id, name: "Rania Putri", campus: null }]);
    expect(await admin.query(api.assignments.reviewerOptions, { id, search: "R" })).toEqual([]);
    // Each one offered is accepted.
    await manager.mutation(api.assignments.setReviewer, { id, ownerId: free.id, reviewer: true });
    expect(await admin.query(api.assignments.reviewerOptions, { id, search: "Rania" })).toEqual([]);

    const flag = await owner.mutation(api.assignments.create, { values: { title: "Flag", description: "Cari.", dueAt: due(), audience: ["member"], flag: { flag: "GDGOC{flag}", maxPoints: "100", minPoints: "20", decrement: "10" } }, publish: true });
    expect(await admin.query(api.assignments.reviewerOptions, { id: flag, search: "Rania" })).toEqual([]);
  });

  it("offers a gathering's door helpers from active members who cannot keep its door yet", async () => {
    const { t, owner, admin, free, manager } = await world();
    const helper = await account(t, "pintu@example.com", "Rania Pintu");
    const keeper = await holder(t, "keeper@example.com", "Rania Kegiatan", ["gatherings.manage"]);
    const reviewer = await holder(t, "grader@example.com", "Rania Grader", ["assignments.review"]);
    const values = { title: "Kumpul member", venue: "Javano Coffee", audience: ["member" as const], startsAt: toJakartaInput(Date.now() + 3600000), endsAt: toJakartaInput(Date.now() + 3 * 3600000) };
    const id = await owner.mutation(api.gatherings.create, { values });
    await owner.mutation(api.gatherings.setHelper, { id, ownerId: helper.id, helper: true });

    const offered = await manager.query(api.gatherings.helperOptions, { id, search: "Rania" });
    expect(names(offered)).toEqual(["Rania Grader", "Rania Putri"]);
    expect(offered.every((option) => option.campus === null)).toBe(true);
    expect(offered.map((option) => option.ownerId)).not.toContain(keeper.id);
    expect((await admin.query(api.gatherings.helperOptions, { id, search: "Putri" }))).toEqual([{ ownerId: free.id, name: "Rania Putri", campus: "Kampus Rania Putri" }]);
    await manager.mutation(api.gatherings.setHelper, { id, ownerId: reviewer.id, helper: true });
    expect(names(await manager.query(api.gatherings.helperOptions, { id, search: "Rania" }))).toEqual(["Rania Putri"]);
  });

  it("offers a cohort role's mentors, leaving out its active participants and the role's mentors", async () => {
    const { t, admin, free, manager } = await world();
    const cohortId = await t.mutation(internal.cohorts.seedCatalyst, {});
    const participant = await account(t, "peserta@example.com", "Rania Peserta");
    const withdrawn = await account(t, "keluar@example.com", "Rania Keluar");
    const mentor = await account(t, "mentor@example.com", "Rania Mentor");
    await t.run(async (ctx) => {
      const enrol = { cohortId, name: "Peserta", role: "hacker", importedAt: 1, importedBy: "test" };
      await ctx.db.insert("enrolments", { ...enrol, email: "peserta@example.com", ownerId: participant.id, status: "active" });
      await ctx.db.insert("enrolments", { ...enrol, email: "keluar@example.com", ownerId: withdrawn.id, status: "withdrawn" });
    });
    await admin.mutation(api.cohorts.setMentor, { cohortId, ownerId: mentor.id, role: "hacker", mentor: true });

    expect(names(await manager.query(api.cohorts.mentorOptions, { cohortId, role: "hacker", search: "Rania" }))).toEqual(["Rania Keluar", "Rania Putri"]);
    expect(names(await manager.query(api.cohorts.mentorOptions, { cohortId, role: "hipster", search: "Rania" }))).toEqual(["Rania Keluar", "Rania Mentor", "Rania Putri"]);
    expect(await admin.query(api.cohorts.mentorOptions, { cohortId, role: "hacker", search: "Putri" })).toEqual([{ ownerId: free.id, name: "Rania Putri", campus: "Kampus Rania Putri" }]);
    await expect(manager.query(api.cohorts.mentorOptions, { cohortId, role: "designer", search: "Rania" })).rejects.toThrow("tidak ada");
  });

  it("offers at most ten", async () => {
    const { t, admin, owner } = await world();
    for (let index = 1; index <= 12; index++) await account(t, `dewi${index}@example.com`, `Dewi ${index}`);
    const id = await owner.mutation(api.assignments.create, { values: { title: "Tugas", description: "Kerjakan.", dueAt: due() }, publish: true });
    expect(await admin.query(api.assignments.reviewerOptions, { id, search: "Dewi" })).toHaveLength(10);
  });
});
