/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import schema from "./schema";
import { giveRole, withSeededRoles } from "./roles.testing";
import { toJakartaInput } from "../src/lib/assignment";

const modules = import.meta.glob("./**/*.ts");
const hour = 3600000;

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return withSeededRoles(t); }
type Test = ReturnType<typeof setup>;
async function account(t: Test, email: string, name: string, memberType: "member" | "core" | "bod" = "member") {
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name, email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 24 * hour, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  await t.run((ctx) => ctx.db.insert("memberProfiles", {
    ownerId: user._id, fullName: name, campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 4,
    updatedAt: Date.now(), completedAt: Date.now(), memberType, ...(memberType === "core" ? { division: "Technical" } : {}),
  }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}
type Caller = Awaited<ReturnType<typeof account>>;
const values = (title = "Rapat Core Team", audience: ("member" | "core" | "bod")[] = ["core"]) =>
  ({ title, venue: "Javano Coffee, Private Room 2", audience, startsAt: toJakartaInput(Date.now() - hour), endsAt: toJakartaInput(Date.now() + 3 * hour) });
async function tokenOf(caller: Caller) {
  await caller.mutation(api.cards.ensure, {});
  return (await caller.query(api.cards.mine, {}))!.token;
}

async function world() {
  const t = setup();
  const owner = await account(t, "owner@example.com", "Pemilik", "bod");
  const core = await account(t, "core@example.com", "Citra Core", "core");
  const member = await account(t, "member@example.com", "Rania Member");
  const sekben = await account(t, "sekben@example.com", "Sari Sekben");
  const gathering = await owner.mutation(api.gatherings.create, { values: values() });
  return { t, owner, core, member, sekben, gathering };
}

/** A stored row's own fields, without the system ones, to insert a copy. */
const fieldsOf = <T extends { _id: unknown; _creationTime: number }>(doc: T) => Object.fromEntries(Object.entries(doc).filter(([key]) => !key.startsWith("_"))) as Omit<T, "_id" | "_creationTime">;
const allGatherings = { search: "", status: "all" as const, page: 1, pageSize: 25 };
const firstPage = { search: "", page: 1, pageSize: 25 };

beforeEach(() => vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com"));
afterEach(() => vi.unstubAllEnvs());

describe("gatherings", () => {
  it("validates what staff enter, and starts as a draft", async () => {
    const { owner, gathering } = await world();
    await expect(owner.mutation(api.gatherings.create, { values: { ...values(), title: " ", audience: [] } })).rejects.toThrow(/Lengkapi/);
    const bad = { ...values(), endsAt: values().startsAt };
    await expect(owner.mutation(api.gatherings.create, { values: bad })).rejects.toThrow(/Lengkapi/);
    const [row] = (await owner.query(api.gatherings.list, allGatherings)).rows;
    expect(row).toMatchObject({ _id: gathering, title: "Rapat Core Team", status: "draft", audience: ["core"], checkIns: 0, audienceSize: 1 });
  });

  it("checks a member in by their scanned card while open, and reports a repeat scan with the first time", async () => {
    const { t, owner, core, gathering } = await world();
    const token = await tokenOf(core);
    await expect(owner.mutation(api.gatherings.checkIn, { id: gathering, token })).rejects.toThrow(/belum dibuka/);
    await owner.mutation(api.gatherings.setStatus, { id: gathering, status: "open" });
    const first = await owner.mutation(api.gatherings.checkIn, { id: gathering, token });
    expect(first).toMatchObject({ result: "checkedIn", name: "Citra Core" });
    expect(await owner.mutation(api.gatherings.checkIn, { id: gathering, token })).toEqual({ result: "already", name: "Citra Core", checkedInAt: (first as { checkedInAt: number }).checkedInAt });
    const detail = (await owner.query(api.gatherings.get, { id: gathering, ...firstPage }))!;
    expect(detail.checkIns.rows).toEqual([expect.objectContaining({ name: "Citra Core", method: "scan", by: "Pemilik", outsideAudience: false })]);
    expect(detail).toMatchObject({ came: 1, absent: 0 });
    expect(await t.run((ctx) => ctx.db.query("checkIns").collect())).toHaveLength(1);
  });

  it("warns before checking in someone outside the audience, then marks them", async () => {
    const { owner, member, gathering } = await world();
    await owner.mutation(api.gatherings.setStatus, { id: gathering, status: "open" });
    const token = await tokenOf(member);
    expect(await owner.mutation(api.gatherings.checkIn, { id: gathering, token })).toEqual({ result: "outside", name: "Rania Member", memberType: "member", division: null });
    expect(await owner.mutation(api.gatherings.checkIn, { id: gathering, token, allowOutside: true })).toMatchObject({ result: "checkedIn" });
    expect((await owner.query(api.gatherings.get, { id: gathering, ...firstPage }))!.checkIns.rows[0]).toMatchObject({ name: "Rania Member", outsideAudience: true });
  });

  it("refuses cards that are not valid", async () => {
    const { owner, core, gathering } = await world();
    await owner.mutation(api.gatherings.setStatus, { id: gathering, status: "open" });
    const token = await tokenOf(core);
    await core.mutation(api.cards.reissue, {});
    for (const bad of [token, "not-a-token"]) await expect(owner.mutation(api.gatherings.checkIn, { id: gathering, token: bad })).rejects.toThrow(/tidak berlaku/);
  });

  it("lets a door helper who is not staff check people in by scanning, and nothing more", async () => {
    const { t, owner, core, member, sekben, gathering } = await world();
    const token = await tokenOf(core);
    await owner.mutation(api.gatherings.setStatus, { id: gathering, status: "open" });
    // Before being added, the scan shows Sari the guest view and the door refuses her.
    expect((await sekben.query(api.cards.verify, { token })).viewer).toBe("guest");
    await expect(sekben.mutation(api.gatherings.checkIn, { id: gathering, token })).rejects.toThrow(/hanya untuk/);
    await owner.mutation(api.gatherings.setHelper, { id: gathering, ownerId: sekben.id, helper: true });
    expect(await sekben.query(api.dashboard.viewer, {})).toMatchObject({ role: "member", doorHelper: true });
    const scan = await sekben.query(api.cards.verify, { token });
    expect(scan).toMatchObject({ viewer: "helper", status: "valid", card: { name: "Citra Core", number: expect.any(String) }, gatherings: [{ _id: gathering, title: "Rapat Core Team", checkedInAt: null, inAudience: true }] });
    expect(await sekben.mutation(api.gatherings.checkIn, { id: gathering, token })).toMatchObject({ result: "checkedIn" });
    expect((await sekben.query(api.cards.verify, { token })).gatherings).toEqual([expect.objectContaining({ checkedInAt: expect.any(Number) })]);
    // The door's list, without the helpers' names, and manual check-in for someone without their phone.
    const door = (await sekben.query(api.gatherings.get, { id: gathering, ...firstPage }))!;
    expect(door).toMatchObject({ staff: false, helpers: [] });
    await sekben.mutation(api.gatherings.checkIn, { id: gathering, ownerId: member.id, allowOutside: true });
    expect((await sekben.query(api.gatherings.list, allGatherings)).rows.map((row) => row.checkIns)).toEqual([2]);
    expect((await sekben.query(api.gatherings.absent, { id: gathering, search: "Citra" })).rows).toEqual([]);
    await expect(sekben.query(api.gatherings.exportCheckIns, { id: gathering })).rejects.toThrow();
    // Managing stays with staff.
    for (const call of [
      sekben.mutation(api.gatherings.setStatus, { id: gathering, status: "closed" }),
      sekben.mutation(api.gatherings.update, { id: gathering, values: values("Lain") }),
      sekben.mutation(api.gatherings.setHelper, { id: gathering, ownerId: member.id, helper: true }),
    ]) await expect(call).rejects.toThrow(/hanya untuk/);
    // A helper of one gathering is not a helper of another.
    const other = await owner.mutation(api.gatherings.create, { values: values("Kumpul member", ["member"]) });
    await owner.mutation(api.gatherings.setStatus, { id: other, status: "open" });
    await expect(sekben.mutation(api.gatherings.checkIn, { id: other, token })).rejects.toThrow(/hanya untuk/);
    const log = await t.run((ctx) => ctx.db.query("accessLog").collect());
    expect(log.map(({ change, targetId, from, to, gatheringId }) => ({ change, targetId, from, to, gatheringId }))).toEqual([{ change: "gatheringHelper", targetId: sekben.id, from: "off", to: "on", gatheringId: gathering }]);
  });

  it("shows a scan only today's open gatherings", async () => {
    const { t, owner, core, gathering } = await world();
    const token = await tokenOf(core);
    expect((await owner.query(api.cards.verify, { token })).gatherings).toEqual([]);
    await owner.mutation(api.gatherings.setStatus, { id: gathering, status: "open" });
    expect((await owner.query(api.cards.verify, { token })).gatherings).toHaveLength(1);
    await t.run((ctx) => ctx.db.patch(gathering, { startsAt: Date.now() - 72 * hour, endsAt: Date.now() - 70 * hour }));
    expect((await owner.query(api.cards.verify, { token })).gatherings).toEqual([]);
  });

  it("freezes the list once closed, and keeps a gathering with check-ins out of draft", async () => {
    const { owner, core, member, gathering } = await world();
    await owner.mutation(api.gatherings.setStatus, { id: gathering, status: "open" });
    await owner.mutation(api.gatherings.checkIn, { id: gathering, ownerId: core.id });
    await owner.mutation(api.gatherings.setStatus, { id: gathering, status: "closed" });
    await expect(owner.mutation(api.gatherings.checkIn, { id: gathering, ownerId: member.id, allowOutside: true })).rejects.toThrow(/ditutup/);
    const [row] = (await owner.query(api.gatherings.get, { id: gathering, ...firstPage }))!.checkIns.rows;
    await expect(owner.mutation(api.gatherings.removeCheckIn, { id: row._id })).rejects.toThrow(/ditutup/);
    await expect(owner.mutation(api.gatherings.setStatus, { id: gathering, status: "draft" })).rejects.toThrow(/draft/);
    await expect(owner.mutation(api.gatherings.remove, { id: gathering })).rejects.toThrow(/Hanya draft/);
    await owner.mutation(api.gatherings.setStatus, { id: gathering, status: "open" });
    await owner.mutation(api.gatherings.removeCheckIn, { id: row._id });
    expect((await owner.query(api.gatherings.get, { id: gathering, ...firstPage }))!.checkIns.rows).toEqual([]);
  });

  it("refuses door helpers who are staff, inactive, or one too many", async () => {
    const { t, owner, gathering } = await world();
    const admin = await account(t, "admin@example.com", "Admin");
    await giveRole(t, owner, admin.id, "admin");
    await expect(owner.mutation(api.gatherings.setHelper, { id: gathering, ownerId: admin.id, helper: true })).rejects.toThrow(/sudah bisa/);
    const helpers = await Promise.all(Array.from({ length: 11 }, (_, index) => account(t, `h${index}@example.com`, `Helper ${index}`)));
    for (const helper of helpers.slice(0, 10)) await owner.mutation(api.gatherings.setHelper, { id: gathering, ownerId: helper.id, helper: true });
    await expect(owner.mutation(api.gatherings.setHelper, { id: gathering, ownerId: helpers[10].id, helper: true })).rejects.toThrow(/Maksimal 10/);
    await owner.mutation(api.dashboard.setActive, { ownerId: helpers[10].id, active: false });
    await owner.mutation(api.gatherings.setHelper, { id: gathering, ownerId: helpers[0].id, helper: false });
    await expect(owner.mutation(api.gatherings.setHelper, { id: gathering, ownerId: helpers[10].id, helper: true })).rejects.toThrow(/Aktifkan kembali/);
  });

  it("lists a member's own check-ins", async () => {
    const { owner, core, gathering } = await world();
    await owner.mutation(api.gatherings.setStatus, { id: gathering, status: "open" });
    await owner.mutation(api.gatherings.checkIn, { id: gathering, ownerId: core.id });
    expect(await core.query(api.gatherings.mine, { page: 1, pageSize: 25 })).toEqual({ rows: [expect.objectContaining({ title: "Rapat Core Team", venue: "Javano Coffee, Private Room 2" })], total: 1, page: 1, pageSize: 25, pageCount: 1 });
  });

  it("pages a member's own check-ins newest first, past the newest 50, to them alone (#787)", async () => {
    const { t, owner, core, member, gathering } = await world();
    const start = Date.now();
    await t.run(async (ctx) => {
      const base = fieldsOf((await ctx.db.get(gathering))!);
      for (let index = 1; index <= 60; index++) {
        const id = await ctx.db.insert("gatherings", { ...base, title: `Kumpul ${index}`, status: "closed" });
        await ctx.db.insert("checkIns", { gatheringId: id, ownerId: core.id, checkedInAt: start + index * 60_000, checkedInBy: owner.id, method: "scan", outsideAudience: false });
      }
    });
    const read = (page: number, pageSize = 25) => core.query(api.gatherings.mine, { page, pageSize });
    const first = await read(1);
    expect(first).toMatchObject({ total: 60, page: 1, pageCount: 3 });
    expect(first.rows.slice(0, 2).map((row) => row.title)).toEqual(["Kumpul 60", "Kumpul 59"]);
    // The oldest, past the 50 the card page used to stop at, and a page past the end comes back to the last.
    const last = await read(9);
    expect(last).toMatchObject({ page: 3, pageCount: 3 });
    expect(last.rows.map((row) => row.title)).toEqual(Array.from({ length: 10 }, (_, index) => `Kumpul ${10 - index}`));
    expect((await read(1, 500)).pageSize).toBe(100);
    const newest = (await read(1, 50)).rows;
    // @ts-expect-error Only the old Convex client sends {}.
    expect(await core.query(api.gatherings.mine, {})).toEqual(newest);
    await t.run(async (ctx) => { await ctx.db.delete((await ctx.db.get(newest[0]._id))!.gatheringId); });
    // @ts-expect-error Cap before dropping deleted gatherings; don't pull in the 51st.
    expect(await core.query(api.gatherings.mine, {})).toEqual(newest.slice(1));
    expect(await member.query(api.gatherings.mine, { page: 1, pageSize: 25 })).toMatchObject({ rows: [], total: 0 });
    await expect(t.query(api.gatherings.mine, { page: 1, pageSize: 25 })).rejects.toThrow();
  });

  it("deletes check-ins and helper grants with the account", async () => {
    const { t, owner, core, sekben, gathering } = await world();
    await owner.mutation(api.gatherings.setStatus, { id: gathering, status: "open" });
    await owner.mutation(api.gatherings.checkIn, { id: gathering, ownerId: core.id });
    await owner.mutation(api.gatherings.setHelper, { id: gathering, ownerId: sekben.id, helper: true });
    expect(await owner.mutation(api.dashboard.deleteAccount, { ownerId: core.id, confirmName: "Citra Core" })).toMatchObject({ checkIns: 1, helperGrants: 0 });
    expect(await owner.mutation(api.dashboard.deleteAccount, { ownerId: sekben.id, confirmName: "Sari Sekben" })).toMatchObject({ checkIns: 0, helperGrants: 1 });
    expect(await t.run((ctx) => ctx.db.query("checkIns").collect())).toEqual([]);
    expect((await t.run((ctx) => ctx.db.get(gathering)))!.helpers).toEqual([]);
  });

  it("pages and searches the gatherings, with how many each status holds (#685)", async () => {
    const { owner, gathering } = await world();
    const meetup = await owner.mutation(api.gatherings.create, { values: { ...values("Kumpul member", ["member"]), venue: "Kampus Dramaga" } });
    await owner.mutation(api.gatherings.setStatus, { id: meetup, status: "open" });
    const closed = await owner.mutation(api.gatherings.create, { values: values("Rapat BoD", ["bod"]) });
    await owner.mutation(api.gatherings.setStatus, { id: closed, status: "closed" });
    expect(await owner.query(api.gatherings.list, allGatherings)).toMatchObject({ counts: { all: 3, draft: 1, open: 1, closed: 1 }, total: 3, pageCount: 1 });
    expect((await owner.query(api.gatherings.list, { ...allGatherings, status: "open" })).rows.map((row) => row._id)).toEqual([meetup]);
    expect(await owner.query(api.gatherings.list, { ...allGatherings, search: "dramaga" })).toMatchObject({
      counts: { all: 1, draft: 0, open: 1, closed: 0 }, rows: [{ _id: meetup, checkIns: 0, audienceSize: 2 }],
    });
    const pages = await Promise.all([1, 2, 9].map((page) => owner.query(api.gatherings.list, { ...allGatherings, page, pageSize: 2 })));
    expect(pages.map((result) => [result.page, result.pageCount, result.rows.length])).toEqual([[1, 2, 2], [2, 2, 1], [2, 2, 1]]);
    expect(new Set(pages.slice(0, 2).flatMap((result) => result.rows.map((row) => row._id)))).toEqual(new Set([gathering, meetup, closed]));
  });

  it("pages who came, finds a name among them, and counts the audience still to come (#685)", async () => {
    const { t, owner, member, sekben } = await world();
    const meetup = await owner.mutation(api.gatherings.create, { values: values("Kumpul member", ["member", "core"]) });
    await owner.mutation(api.gatherings.setStatus, { id: meetup, status: "open" });
    const extra = await Promise.all(["Dewi Anggota", "Eko Anggota"].map((name, index) => account(t, `x${index}@example.com`, name)));
    for (const who of [member, sekben, ...extra]) await owner.mutation(api.gatherings.checkIn, { id: meetup, ownerId: who.id });
    const first = (await owner.query(api.gatherings.get, { id: meetup, search: "", page: 1, pageSize: 3 }))!;
    expect(first).toMatchObject({ came: 4, absent: 1, checkIns: { total: 4, page: 1, pageCount: 2 } });
    expect(first.checkIns.rows).toHaveLength(3);
    expect(first.checkIns.rows[0]).not.toHaveProperty("campus");
    const second = (await owner.query(api.gatherings.get, { id: meetup, search: "", page: 2, pageSize: 3 }))!;
    expect([...first.checkIns.rows, ...second.checkIns.rows].map((row) => row.name).sort()).toEqual(["Dewi Anggota", "Eko Anggota", "Rania Member", "Sari Sekben"]);
    expect(await owner.query(api.gatherings.get, { id: meetup, search: "dewi", page: 1, pageSize: 3 })).toMatchObject({ came: 4, checkIns: { total: 1, rows: [{ name: "Dewi Anggota" }] } });
    // The stored counts give the same audience once rebuilt.
    await t.mutation(internal.memberCounts.rebuild, {});
    expect((await owner.query(api.gatherings.get, { id: meetup, ...firstPage }))!.absent).toBe(1);
  });

  it("finds members still to come by name, for checking in by hand (#685)", async () => {
    const { t, owner, member } = await world();
    const meetup = await owner.mutation(api.gatherings.create, { values: values("Kumpul member", ["member"]) });
    await owner.mutation(api.gatherings.setStatus, { id: meetup, status: "open" });
    const [rina, rini] = await Promise.all(["Rina Anggota", "Rini Anggota"].map((name, index) => account(t, `r${index}@example.com`, name)));
    await owner.mutation(api.dashboard.setActive, { ownerId: rini.id, active: false });
    await owner.mutation(api.gatherings.checkIn, { id: meetup, ownerId: member.id });
    expect(await owner.query(api.gatherings.absent, { id: meetup, search: "r" })).toEqual({ rows: [], more: false });
    expect(await owner.query(api.gatherings.absent, { id: meetup, search: "anggota" })).toEqual({
      rows: [{ ownerId: rina.id, name: "Rina Anggota", campus: "IPB University", memberType: "member", division: null }], more: false,
    });
    // Neither someone who came nor someone outside the audience.
    for (const search of ["rania", "citra"]) expect((await owner.query(api.gatherings.absent, { id: meetup, search })).rows).toEqual([]);
    await expect(member.query(api.gatherings.absent, { id: meetup, search: "rina" })).rejects.toThrow(/hanya untuk/);
  });

  it("exports every check-in for staff, oldest first, with campus and study programme (#685)", async () => {
    const { t, owner, core, member, gathering } = await world();
    await owner.mutation(api.gatherings.setStatus, { id: gathering, status: "open" });
    await owner.mutation(api.gatherings.checkIn, { id: gathering, ownerId: member.id, allowOutside: true });
    await owner.mutation(api.gatherings.checkIn, { id: gathering, ownerId: core.id });
    // Rania came first.
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("checkIns").collect()) await ctx.db.patch(row._id, { checkedInAt: row.ownerId === member.id ? 1000 : 2000 });
    });
    const rows = await owner.query(api.gatherings.exportCheckIns, { id: gathering });
    expect(rows.map((row) => row.name)).toEqual(["Rania Member", "Citra Core"]);
    expect(rows[1]).toMatchObject({ campus: "IPB University", studyProgram: "Ilmu Komputer", memberType: "core", division: "Technical", method: "manual", by: "Pemilik", outsideAudience: false });
  });
});
