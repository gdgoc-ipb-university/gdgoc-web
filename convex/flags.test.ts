/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { withSeededRoles } from "./roles.testing";
import { toJakartaInput } from "../src/lib/assignment";

// Every submission on one page, for tests that read them all.
const everySubmission = { search: "", review: "all", page: 1, pageSize: 100 } as const;
// Everyone who has not submitted on one page, for tests that read them all.
const everyMissing = { page: 1, pageSize: 100 };

const modules = import.meta.glob("./**/*.ts");
const hour = 3600000;
const FLAG = "GDGOC{join-discord-2026}";
const points = { maxPoints: "100", minPoints: "20", decrement: "10" };
const task = (extra: object = {}, dueAt = Date.now() + 48 * hour) => ({
  title: "Join Discord", description: "Flag-nya ada di kanal #pengumuman.", dueAt: toJakartaInput(dueAt), audience: ["member" as const], flag: { flag: ` ${FLAG} `, ...points }, ...extra,
});

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return withSeededRoles(t); }
type Test = ReturnType<typeof setup>;
async function account(t: Test, email: string, memberType: "member" | "core" = "member") {
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name: email.split("@")[0], email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 7 * 24 * hour, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  await t.run((ctx) => ctx.db.insert("memberProfiles", {
    ownerId: user._id, fullName: `Nama ${email.split("@")[0]}`, campus: "IPB University", studyProgram: "Ilmu Komputer",
    nextStep: 4, revision: 4, updatedAt: Date.now(), completedAt: Date.now(), memberType,
  }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}
async function world(extra: object = {}) {
  const t = setup();
  const owner = await account(t, "owner@example.com");
  const [a, b, c, d] = await Promise.all(["a", "b", "c", "d"].map((name) => account(t, `${name}@example.com`)));
  const id = await owner.mutation(api.assignments.create, { values: task(extra), publish: true });
  return { t, owner, a, b, c, d, id };
}
const solve = (member: Awaited<ReturnType<typeof account>>, assignmentId: Id<"assignments">, flag = FLAG) => member.mutation(api.assignments.submitFlag, { assignmentId, flag });

beforeEach(() => vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com"));
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("flag tasks in Kelola tugas", () => {
  it("checks the points and the flag, and keeps the flag off the assignment row", async () => {
    const { t, owner, id } = await world();
    for (const flag of [{ ...points, flag: "  " }, { ...points, maxPoints: "10", minPoints: "20" }, { ...points, decrement: "-1" }, { ...points, maxPoints: "99.5" }, { ...points, minPoints: "" }]) {
      await expect(owner.mutation(api.assignments.create, { values: task({ flag: { flag: FLAG, ...flag } }), publish: false })).rejects.toThrow("Lengkapi isian flag");
    }
    const row = await t.run((ctx) => ctx.db.get(id));
    expect(row).toMatchObject({ kind: "flag", maxPoints: 100, minPoints: 20, decrement: 10 });
    expect([row?.maxScore, row?.rubric]).toEqual([undefined, undefined]);
    expect(JSON.stringify(row)).not.toContain(FLAG);
    expect((await owner.query(api.assignments.get, { id }))?.flag).toBe(FLAG);

    // A tab that sends no flag keeps it; a new flag and points apply from then on. The kind never changes.
    await owner.mutation(api.assignments.update, { id, revision: 0, values: { ...task(), flag: undefined, title: "Gabung Discord" } });
    expect((await owner.query(api.assignments.get, { id }))?.flag).toBe(FLAG);
    await owner.mutation(api.assignments.update, { id, revision: 1, values: task({ flag: { flag: "GDGOC{baru}", maxPoints: "50", minPoints: "50", decrement: "0" } }) });
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ maxPoints: 50, minPoints: 50, decrement: 0, revision: 2 });
    expect((await owner.query(api.assignments.get, { id }))?.flag).toBe("GDGOC{baru}");
    const hand = await owner.mutation(api.assignments.create, { values: task({ flag: undefined }), publish: false });
    await expect(owner.mutation(api.assignments.update, { id: hand, revision: 0, values: task() })).rejects.toThrow("tidak bisa diubah");
  });

  it("keeps flag tasks out of hand grading, reviewers' queues and the missing list", async () => {
    const { t, owner, a, b, id } = await world();
    await expect(a.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: FLAG, fileIds: [] })).rejects.toThrow("dijawab dengan flag");
    await expect(a.mutation(api.assignments.generateUploadUrl, { assignmentId: id })).rejects.toThrow("dijawab dengan flag");
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(64)], { type: "application/pdf" })));
    expect(await a.mutation(api.assignments.attachFile, { assignmentId: id, storageId, name: "flag.pdf" })).toEqual({ error: expect.stringContaining("dijawab dengan flag") });
    await expect(owner.mutation(api.assignments.setReviewer, { id, ownerId: b.id, reviewer: true })).rejects.toThrow("tidak memakai penilai");
    // A reviewer added before (only possible by hand) still gets no review view.
    await t.run((ctx) => ctx.db.patch(id, { reviewers: [b.id] }));
    expect(await b.query(api.assignments.reviewing)).toEqual([]);
    await expect(b.query(api.assignments.submissions, { id, ...everySubmission })).rejects.toThrow("hanya untuk pemegang izin");
    expect(await owner.query(api.assignments.missing, { id, ...everyMissing })).toMatchObject({ active: 0, submitted: 0, total: 0, rows: [] });
  });

  it("can't go back to draft or be deleted once solved, and deleting an unsolved one removes its flag rows", async () => {
    const { t, owner, a, id } = await world();
    const unsolved = await owner.mutation(api.assignments.create, { values: task(), publish: true });
    await solve(a, unsolved, "salah");
    await owner.mutation(api.assignments.remove, { id: unsolved, revision: 0 });
    expect(await t.run(async (ctx) => [...await ctx.db.query("assignmentFlags").collect(), ...await ctx.db.query("flagAttempts").collect()].filter((row) => row.assignmentId === unsolved))).toEqual([]);
    await solve(a, id);
    await expect(owner.mutation(api.assignments.setStatus, { id, revision: 0, status: "draft" })).rejects.toThrow("sudah dipecahkan");
    await expect(owner.mutation(api.assignments.remove, { id, revision: 0 })).rejects.toThrow("sudah dipecahkan");
  });
});

describe("solving a flag task", () => {
  it("locks max(min, max − decrement × earlier solves) for each solver, down to the floor", async () => {
    const { t, owner, a, b, c, d } = await world();
    const id = await owner.mutation(api.assignments.create, { values: task({ flag: { flag: FLAG, maxPoints: "100", minPoints: "20", decrement: "30" } }), publish: true });
    const results = [];
    for (const member of [a, b, c, d]) results.push(await solve(member, id));
    expect(results.map((result) => result.ok && [result.place, result.points])).toEqual([[1, 100], [2, 70], [3, 40], [4, 20]]);
    // Later point changes leave earlier solves as they were.
    await owner.mutation(api.assignments.update, { id, revision: 0, values: task({ flag: { flag: FLAG, maxPoints: "500", minPoints: "0", decrement: "0" } }) });
    expect((await t.run((ctx) => ctx.db.query("flagSolves").collect())).map((row) => row.points)).toEqual([100, 70, 40, 20]);
  });

  it("gives members solving at the same moment different places", async () => {
    const { t, a, b, c, d, id } = await world();
    const results = await Promise.all([a, b, c, d].map((member) => solve(member, id)));
    expect(results.map((result) => result.ok && result.place).sort()).toEqual([1, 2, 3, 4]);
    expect((await t.run((ctx) => ctx.db.query("flagSolves").collect())).map((row) => row.points).sort((x, y) => y - x)).toEqual([100, 90, 80, 70]);
  });

  it("trims the flag, matches case, and refuses a second solve", async () => {
    const { a, b, id } = await world();
    expect(await solve(a, id, FLAG.toLowerCase())).toMatchObject({ ok: false, code: "WRONG" });
    expect(await solve(a, id, `\t${FLAG}  `)).toMatchObject({ ok: true, place: 1, points: 100 });
    await expect(solve(a, id)).rejects.toThrow("sudah memecahkan");
    await expect(solve(a, id, "salah")).rejects.toThrow("sudah memecahkan");
    // Only correct solves lower the value: the wrong try above did not.
    expect(await solve(b, id)).toMatchObject({ ok: true, place: 2, points: 90 });
  });

  it("rate-limits wrong flags per member and task, counts them, and refills a try each minute", async () => {
    const { t, owner, a, b, id } = await world();
    const other = await owner.mutation(api.assignments.create, { values: task(), publish: true });
    vi.useFakeTimers({ now: Date.now() });
    for (const left of [4, 3, 2, 1, 0]) expect(await solve(a, id, "GDGOC{tebak}")).toMatchObject({ ok: false, code: "WRONG", triesLeft: left });
    // With no try left even the right flag is not checked.
    const limited = await solve(a, id);
    expect(limited).toMatchObject({ ok: false, code: "LIMITED" });
    expect(!limited.ok && limited.code === "LIMITED" && limited.retryAt - Date.now()).toBe(60000);
    // Other tasks and other members have their own tries.
    expect(await solve(a, other, "salah")).toMatchObject({ code: "WRONG", triesLeft: 4 });
    expect(await solve(b, id, "salah")).toMatchObject({ code: "WRONG", triesLeft: 4 });
    vi.advanceTimersByTime(60000);
    expect(await solve(a, id, "salah lagi")).toMatchObject({ code: "WRONG", triesLeft: 0 });
    expect(await solve(a, id)).toMatchObject({ code: "LIMITED" });
    vi.advanceTimersByTime(60000);
    expect(await solve(a, id)).toMatchObject({ ok: true, place: 1 });
    const attempts = await t.run((ctx) => ctx.db.query("flagAttempts").collect());
    expect(attempts.find((row) => row.ownerId === a.id && row.assignmentId === id)?.wrong).toBe(6);
    expect(JSON.stringify(attempts)).not.toContain("tebak");
  });

  it("takes flags only while the task is open, before its due date, and for its audience", async () => {
    const { t, owner, a, id } = await world();
    const core = await account(t, "core@example.com", "core");
    await expect(solve(core, id)).rejects.toThrow("Tugas tidak ditemukan");
    await expect(solve(owner, id)).rejects.toThrow("hanya untuk member");
    const draft = await owner.mutation(api.assignments.create, { values: task(), publish: false });
    await expect(solve(a, draft)).rejects.toThrow("Tugas tidak ditemukan");
    const hand = await owner.mutation(api.assignments.create, { values: task({ flag: undefined }), publish: true });
    await expect(solve(a, hand)).rejects.toThrow("Tugas tidak ditemukan");
    await owner.mutation(api.assignments.setStatus, { id, revision: 0, status: "closed" });
    await expect(solve(a, id)).rejects.toThrow("sudah ditutup");
    const due = await owner.mutation(api.assignments.create, { values: task({}, Date.now() + hour), publish: true });
    vi.useFakeTimers({ now: Date.now() + 2 * hour });
    await expect(solve(a, due)).rejects.toThrow("Tenggat tugas ini sudah lewat");
    expect(await t.run((ctx) => ctx.db.query("flagAttempts").collect())).toEqual([]);
  });

  it("takes flags without a deadline until the task is closed (#276)", async () => {
    const { t, owner, a, b, id } = await world();
    await t.run((ctx) => ctx.db.patch(id, { dueAt: undefined }));
    // Three days after the 48-hour deadline the task was created with.
    vi.useFakeTimers({ now: Date.now() + 5 * 24 * hour });
    expect(await solve(a, id)).toMatchObject({ ok: true, points: 100, place: 1 });
    await owner.mutation(api.assignments.setStatus, { id, revision: 0, status: "closed" });
    await expect(solve(b, id)).rejects.toThrow("sudah ditutup");
  });

  it("shows members the next solver's points, the solves, first blood and their own solve", async () => {
    const { t, a, b, c, id } = await world();
    const view = async (member: typeof a) => (await member.query(api.assignments.get, { id }))!.challenge;
    expect(await view(a)).toMatchObject({ pointsNow: 100, solves: 0, firstBlood: null, mine: null, nextTryAt: null });
    await solve(b, id);
    await solve(a, id);
    expect(await view(a)).toMatchObject({ pointsNow: 80, solves: 2, firstBlood: { name: "Nama B.", you: false }, mine: { points: 90, order: 2 } });
    expect((await view(b))?.firstBlood).toEqual({ name: "Nama B.", you: true });
    // A deactivated first solver is not shown; their solve still counts toward the points.
    await t.run(async (ctx) => { const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", b.id)).unique(); await ctx.db.patch(profile!._id, { deactivatedAt: Date.now() }); });
    expect(await view(c)).toMatchObject({ pointsNow: 80, solves: 2, firstBlood: { name: "Nama A.", you: false } });
    // Out of tries: when the next one opens, from the stored bucket alone.
    vi.useFakeTimers({ now: Date.now() });
    for (let i = 0; i < 5; i++) await solve(c, id, "salah");
    expect((await view(c))?.nextTryAt).toBe(Date.now() + 60000);
    const [listed] = await a.query(api.assignments.list);
    expect(listed).toMatchObject({ kind: "flag", points: 90, submittedAt: expect.any(Number), score: null });
  });

  it("reads the task's stored row once built: the count and first blood follow the rebuild, a member's own solve shows at once (#626)", async () => {
    const { t, a, b, c, d, id } = await world();
    const view = async (member: typeof a) => (await member.query(api.assignments.get, { id }))!.challenge;
    vi.useFakeTimers({ now: Date.now() });
    await solve(b, id); vi.advanceTimersByTime(1000); await solve(a, id); vi.advanceTimersByTime(1000);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await t.run((ctx) => ctx.db.query("flagTaskStats").collect())).toMatchObject([{ assignmentId: id, solves: 2, firstBlood: { ownerId: b.id, name: "Nama B." } }]);
    expect(await view(c)).toMatchObject({ pointsNow: 80, solves: 2, firstBlood: { name: "Nama B.", you: false }, mine: null });
    expect(await view(a)).toMatchObject({ mine: { points: 90, order: 2 } });
    // A solve the rebuild hasn't seen yet: others still see the stored count, the solver sees their own solve and order.
    await t.run((ctx) => ctx.db.insert("flagSolves", { assignmentId: id, ownerId: d.id, points: 80, place: 3, solvedAt: Date.now() }));
    expect(await view(c)).toMatchObject({ solves: 2, pointsNow: 80 });
    expect(await view(d)).toMatchObject({ solves: 3, pointsNow: 70, mine: { points: 80, order: 3 } });
    await t.action(internal.flags.rebuildBoard, {});
    expect(await view(c)).toMatchObject({ solves: 3, pointsNow: 70 });
    // A deactivated first solver: first blood passes to the next one shown at the next rebuild; their solve still counts.
    await t.run(async (ctx) => { const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", b.id)).unique(); await ctx.db.patch(profile!._id, { deactivatedAt: Date.now() }); });
    await t.action(internal.flags.rebuildBoard, {});
    expect(await view(c)).toMatchObject({ solves: 3, firstBlood: { name: "Nama A.", you: false } });
    // With no solves left, the row goes and the page counts live again.
    await t.run(async (ctx) => { for (const row of await ctx.db.query("flagSolves").collect()) await ctx.db.delete(row._id); });
    await t.action(internal.flags.rebuildBoard, {});
    expect(await t.run((ctx) => ctx.db.query("flagTaskStats").collect())).toEqual([]);
    expect(await view(c)).toMatchObject({ solves: 0, pointsNow: 100, firstBlood: null });
  });

  it("never sends the flag to a member", async () => {
    const { a, id } = await world();
    await solve(a, id, "salah");
    const seen = await Promise.all([
      a.query(api.assignments.get, { id }), a.query(api.assignments.list), a.query(api.assignments.reviewing), a.query(api.cohorts.mine),
      a.mutation(api.assignments.submitFlag, { assignmentId: id, flag: "salah lagi" }), a.mutation(api.assignments.submitFlag, { assignmentId: id, flag: FLAG }),
    ]);
    expect(seen[0]).toMatchObject({ flag: null, canManage: false });
    expect(JSON.stringify(seen)).not.toContain(FLAG);
  });
});

describe("the Challenge board, staff solves and deletion", () => {
  it("ranks members by total locked points, ties to whoever reached the total first", async () => {
    const { t, owner, a, b, c, d, id: x } = await world();
    const y = await owner.mutation(api.assignments.create, { values: task(), publish: true });
    vi.useFakeTimers({ now: Date.now() });
    for (const [member, id] of [[a, x], [b, y], [b, x], [a, y], [c, x]] as const) { await solve(member, id); vi.advanceTimersByTime(1000); }
    // A 0-point solve leaves the time the total was reached alone.
    const z = await owner.mutation(api.assignments.create, { values: task({ flag: { flag: FLAG, maxPoints: "0", minPoints: "0", decrement: "0" } }), publish: true });
    await solve(b, z);
    const board = await a.query(api.flags.board, {});
    expect(board.entries.map((row) => [row.rank, row.name, row.points, row.tasks, row.firstBloods, row.you])).toEqual([
      [1, "Nama B.", 190, 3, 2, false], [2, "Nama A.", 190, 2, 1, true], [3, "Nama C.", 80, 1, 0, false],
    ]);
    expect(board.you).toEqual({ rank: 2, points: 190, tasks: 2, page: 1 });
    expect(board.stats).toEqual({ players: 3, solves: 6 });
    expect(await d.query(api.flags.board, {})).toMatchObject({ you: null });
    expect(JSON.stringify(board)).not.toMatch(new RegExp(`${a.id}|${b.id}|example\\.com`));
    // A deactivated member leaves the board; the others keep their places and points.
    await owner.mutation(api.dashboard.setActive, { ownerId: b.id, active: false });
    expect((await a.query(api.flags.board, {})).entries.map((row) => [row.rank, row.name, row.points])).toEqual([[1, "Nama A.", 190], [2, "Nama C.", 80]]);
    expect(await t.run((ctx) => ctx.db.query("flagSolves").collect())).toHaveLength(6);
  });

  it("keeps the top 100 for a board without paging controls, not for an explicit page", async () => {
    const t = setup();
    const member = await account(t, "member@example.com");
    await t.run(async (ctx) => {
      await ctx.db.insert("flagBoard", { players: 101, solves: 101, builtAt: 1 });
      for (let rank = 1; rank <= 101; rank++) await ctx.db.insert("flagBoardRanks", {
        ownerId: `player${rank}`, name: `Player ${rank}`, rank, points: 101 - rank, tasks: 1, firstBloods: 0, reachedAt: rank,
      });
    });
    const board = await member.query(api.flags.board, {});
    expect(board.entries.map((row) => row.rank)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
    expect((await member.query(api.flags.board, { page: 2 })).entries[0].rank).toBe(26);
  });

  it("stores the board in the background and pages it, the same ranking as before (#624)", async () => {
    const t = setup();
    const owner = await account(t, "owner@example.com");
    const members = [];
    for (let i = 0; i < 11; i++) members.push(await account(t, `m${String(i).padStart(2, "0")}@example.com`));
    const id = await owner.mutation(api.assignments.create, { values: task(), publish: true });
    vi.useFakeTimers({ now: Date.now() });
    for (const member of members) { await solve(member, id); vi.advanceTimersByTime(1000); }
    const last = members[10];
    const live = await last.query(api.flags.board, { page: 2, pageSize: 10 });
    expect(live).toMatchObject({ page: 2, pageSize: 10, pages: 2, you: { rank: 11, page: 2 }, stats: { players: 11, solves: 11 } });
    expect(live.entries.map((row) => [row.rank, row.points, row.you])).toEqual([[11, 20, true]]);
    const livePage1 = await last.query(api.flags.board, { pageSize: 10 });
    await t.action(internal.flags.rebuildBoard, {});
    expect(await t.run((ctx) => ctx.db.query("flagBoardRanks").collect())).toHaveLength(11);
    expect(await last.query(api.flags.board, { page: 2, pageSize: 10 })).toEqual(live);
    expect(await last.query(api.flags.board, { pageSize: 10 })).toEqual(livePage1);
    // Members read the stored board: a solve shows only once the board is rebuilt.
    const second = await owner.mutation(api.assignments.create, { values: task(), publish: true });
    await t.run((ctx) => ctx.db.insert("flagSolves", { assignmentId: second, ownerId: last.id, points: 100, place: 1, solvedAt: Date.now() }));
    expect((await last.query(api.flags.board, {})).you).toMatchObject({ rank: 11 });
    await t.action(internal.flags.rebuildBoard, {});
    expect((await last.query(api.flags.board, {})).you).toEqual({ rank: 1, points: 120, tasks: 2, page: 1 });
    // Page sizes outside the list fall back to 25; pages past the end are empty.
    expect(await last.query(api.flags.board, { page: 9, pageSize: 7 })).toMatchObject({ pageSize: 25, page: 9, pages: 1, entries: [] });
  });

  it("rebuilds once per burst of solves, 10 seconds after the first (#624)", async () => {
    const { t, a, b, c, id } = await world();
    vi.useFakeTimers({ now: Date.now() });
    await solve(a, id); await solve(b, id); vi.advanceTimersByTime(5000); await solve(c, id);
    const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(scheduled.filter((job) => job.name.includes("rebuildBoard"))).toHaveLength(1);
    expect(await t.run((ctx) => ctx.db.query("flagBoard").first())).toBeNull();
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await t.run((ctx) => ctx.db.query("flagBoard").first())).toMatchObject({ players: 3, solves: 3 });
    expect((await t.run((ctx) => ctx.db.query("flagBoardState").first()))?.pendingAt).toBeUndefined();
    // The next solve asks for the next rebuild.
    const d = await account(t, "late@example.com");
    await solve(d, id);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await a.query(api.flags.board, {})).stats).toEqual({ players: 4, solves: 4 });
  });

  it("takes a deactivated or deleted member off the stored board at the next rebuild, and drops their rank row (#624)", async () => {
    const { t, owner, a, b, c, id } = await world();
    // Every key the board sends is a display field: no account or row IDs.
    vi.useFakeTimers({ now: Date.now() });
    await solve(a, id); await solve(b, id); await solve(c, id);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    await owner.mutation(api.dashboard.setActive, { ownerId: b.id, active: false });
    await owner.mutation(api.dashboard.deleteAccount, { ownerId: c.id, confirmName: "Nama c" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const stored = await a.query(api.flags.board, {});
    expect(stored.entries.map((row) => [row.rank, row.name])).toEqual([[1, "Nama A."]]);
    expect(Object.keys(stored.entries[0]).sort()).toEqual(["firstBloods", "name", "points", "rank", "reachedAt", "tasks", "you"]);
    expect(await t.run(async (ctx) => (await ctx.db.query("flagBoardRanks").collect()).map((row) => row.ownerId))).toEqual([a.id]);
  });

  it("lists a task's solves and wrong tries for staff", async () => {
    const { t, owner, a, b, id } = await world();
    await solve(a, id, "salah"); await solve(a, id, "salah lagi"); await solve(a, id);
    await solve(b, id);
    const all = { search: "", page: 1, pageSize: 25 };
    const list = await owner.query(api.flags.solves, { id, ...all });
    expect(list?.rows.map((row) => [row.order, row.name, row.points, row.wrong])).toEqual([[1, "Nama a", 100, 2], [2, "Nama b", 90, 0]]);
    expect(list).toMatchObject({ solved: 2, total: 2, wrong: 2, wrongMembers: 1 });
    const hand = await owner.mutation(api.assignments.create, { values: task({ flag: undefined }), publish: true });
    expect(await owner.query(api.flags.solves, { id: hand, ...all })).toBeNull();
    // A page at a time, each solve keeping its place, and a name search through the profiles' search index (#685).
    expect(await owner.query(api.flags.solves, { id, search: "", page: 2, pageSize: 1 })).toMatchObject({ rows: [{ order: 2, name: "Nama b" }], total: 2, page: 2, pageCount: 2, solved: 2 });
    expect(await owner.query(api.flags.solves, { id, search: "", page: 9, pageSize: 1 })).toMatchObject({ page: 2 });
    await t.run(async (ctx) => {
      const profile = (await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", b.id)).unique())!;
      await ctx.db.patch(profile._id, { fullName: "Bima Sakti" });
    });
    expect(await owner.query(api.flags.solves, { id, ...all, search: "bima" })).toMatchObject({ rows: [{ order: 2, name: "Bima Sakti" }], total: 1, solved: 2, wrong: 2 });
  });

  it("removes a deleted member's solves and tries: first blood passes on and others keep their points", async () => {
    const { t, owner, a, b, c, id } = await world();
    await solve(a, id, "salah"); await solve(a, id); await solve(b, id); await solve(c, id, "salah");
    const counts = await owner.mutation(api.dashboard.deleteAccount, { ownerId: a.id, confirmName: "Nama a" });
    expect(counts).toMatchObject({ flagSolves: 1, flagAttempts: 1 });
    const view = (await b.query(api.assignments.get, { id }))!.challenge;
    expect(view).toMatchObject({ firstBlood: { name: "Nama B.", you: true }, solves: 1, pointsNow: 90, mine: { points: 90, order: 1 } });
    expect((await c.query(api.flags.board, {})).entries.map((row) => [row.name, row.points, row.firstBloods])).toEqual([["Nama B.", 90, 1]]);
    expect(await t.run(async (ctx) => (await ctx.db.query("flagAttempts").collect()).map((row) => row.ownerId))).toEqual([c.id]);
  });
});
