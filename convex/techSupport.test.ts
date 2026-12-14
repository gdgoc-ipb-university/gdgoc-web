/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components } from "./_generated/api";
import schema from "./schema";
import { giveRole, takeRole, withSeededRoles } from "./roles.testing";
import type { TechSupportValues } from "../src/lib/tech-support-request";

const modules = import.meta.glob("./**/*.ts");
const hour = 3600000;

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return withSeededRoles(t); }
type Test = ReturnType<typeof setup>;
async function account(t: Test, email: string, name: string) {
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name, email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 24 * hour, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  await t.run((ctx) => ctx.db.insert("memberProfiles", {
    ownerId: user._id, fullName: name, campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 4,
    updatedAt: Date.now(), completedAt: Date.now(), memberType: "member",
  }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}
// The whole queue on one page.
const everything = { search: "", status: "all", page: 1, pageSize: 100 } as const;
const values = (extra: Partial<TechSupportValues> = {}): TechSupportValues => ({
  competition: "Gemastik 2026", competitionUrl: "https://gemastik.kemdikbud.go.id", deadline: "2099-11-20", participation: "team",
  teamName: "Tim Dino", helpKinds: ["Review pitch deck", "Ideasi"], progress: "Sudah ada prototipe dan proposal awal.", whatsapp: "0812-3456-7890", discord: "", ...extra,
});

async function world() {
  const t = setup();
  const owner = await account(t, "owner@example.com", "Pemilik");
  const admin = await account(t, "admin@example.com", "Admin");
  const handler = await account(t, "comex@example.com", "Sari Comex");
  const member = await account(t, "member@example.com", "Rania Member");
  const other = await account(t, "other@example.com", "Bima Member");
  await giveRole(t, owner, admin.id, "admin");
  await giveRole(t, owner, handler.id, "techSupportHandler");
  return { t, owner, admin, handler, member, other };
}

/** A stored row's own fields, without the system ones, to insert a copy. */
const fieldsOf = <T extends { _id: unknown; _creationTime: number }>(doc: T) => Object.fromEntries(Object.entries(doc).filter(([key]) => !key.startsWith("_"))) as Omit<T, "_id" | "_creationTime">;
/** A member's own requests on one page (#787). */
const ownRequests = { page: 1, pageSize: 25 };

beforeEach(() => vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com"));
afterEach(() => vi.unstubAllEnvs());

describe("Tech Support requests", () => {
  it("validates a request, saves it as new, and shows the member only their own", async () => {
    const { member, other } = await world();
    for (const extra of [{ competition: " ", helpKinds: [], participation: "" }, { teamName: " " }, { competitionUrl: "gemastik" }, { deadline: "2020-01-01" }] as Partial<TechSupportValues>[]) {
      await expect(member.mutation(api.techSupport.submit, { values: values(extra) }), JSON.stringify(extra)).rejects.toThrow(/Lengkapi/);
    }
    // Unknown help kinds are dropped, and kinds come back in the program's order.
    await member.mutation(api.techSupport.submit, { values: values({ helpKinds: ["Review pitch deck", "Ideasi", "Joki"] }) });
    await other.mutation(api.techSupport.submit, { values: values({ participation: "solo", teamName: "Tim Lain" }) });

    const [mine] = (await member.query(api.techSupport.mine, ownRequests)).rows;
    expect(mine).toMatchObject({ competition: "Gemastik 2026", teamName: "Tim Dino", helpKinds: ["Ideasi", "Review pitch deck"], status: "new", mentorName: null });
    expect(mine).not.toHaveProperty("note");
    expect(await member.query(api.techSupport.mine, ownRequests)).toMatchObject({ total: 1, open: 1 });
    // A solo request keeps no team name.
    expect((await other.query(api.techSupport.mine, ownRequests)).rows[0]).toMatchObject({ participation: "solo", teamName: null });
  });

  it("stores rich progress sanitized beside its plain text, counted as the editor counts it (#288)", async () => {
    const { t, member, handler } = await world();
    const paragraph = (text: string, marks?: unknown[]) => ({ type: "paragraph", content: [{ type: "text", text, ...(marks ? { marks } : {}) }] });
    const doc = (...content: unknown[]) => JSON.stringify({ type: "doc", content });
    const link = paragraph("Demo", [{ type: "link", attrs: { href: "https://example.com/demo", target: "_blank" } }]);
    await member.mutation(api.techSupport.submit, { values: values({ progress: "diabaikan", progressDoc: doc(paragraph("Prototipe jalan."), link, { type: "paragraph" }) }) });
    const [request] = (await handler.query(api.techSupport.queue, everything)).rows;
    expect(request.progress).toBe("Prototipe jalan.\nDemo");
    expect(JSON.parse(request.progressDoc!)).toEqual({ type: "doc", content: [paragraph("Prototipe jalan."), paragraph("Demo", [{ type: "link", attrs: { href: "https://example.com/demo" } }])] });
    // 500 lines of four characters is 2,000 for the editor; one more is refused, as is a document outside the allowlist.
    const lines = (count: number) => Array.from({ length: count }, () => paragraph("abcd"));
    await member.mutation(api.techSupport.submit, { values: values({ progressDoc: doc(...lines(500)) }) });
    await expect(member.mutation(api.techSupport.submit, { values: values({ progressDoc: doc(...lines(500), paragraph("x")) }) })).rejects.toMatchObject({ data: { fields: { progress: expect.stringContaining("2000") } } });
    await expect(member.mutation(api.techSupport.submit, { values: values({ progressDoc: doc({ type: "image" }) }) })).rejects.toMatchObject({ data: { fields: { progress: expect.stringContaining("Format progres") } } });
    // A tab from before the editor sends plain text only.
    await member.mutation(api.techSupport.submit, { values: values() });
    const rows = await t.run((ctx) => ctx.db.query("techSupportRequests").collect());
    expect(rows.map((row) => Boolean(row.progressDoc))).toEqual([true, true, false]);
  });

  it("needs a WhatsApp number, keeps an optional Discord username, and stores both normalised (#251)", async () => {
    const { t, handler, member, other } = await world();
    // A page loaded before the fields existed sends neither and is asked to reload.
    const { whatsapp: _whatsapp, discord: _discord, ...outdated } = values();
    await expect(member.mutation(api.techSupport.submit, { values: outdated })).rejects.toThrow(/Muat ulang halaman/);
    for (const extra of [{ whatsapp: " " }, { whatsapp: "0251 862 1234" }, { whatsapp: "+1 415 555 0100" }, { discord: "rania dev" }, { discord: "a" }]) {
      await expect(member.mutation(api.techSupport.submit, { values: values(extra) }), JSON.stringify(extra)).rejects.toThrow(/Lengkapi/);
    }
    expect(await t.run((ctx) => ctx.db.query("techSupportRequests").collect())).toEqual([]);

    const id = await member.mutation(api.techSupport.submit, { values: values({ whatsapp: "62 812.3456.7890", discord: " @Rania.Dev " }) });
    await other.mutation(api.techSupport.submit, { values: values({ whatsapp: "+6285712345678", discord: "" }) });
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ whatsapp: "+6281234567890", discord: "rania.dev" });
    expect((await member.query(api.techSupport.mine, ownRequests)).contact).toEqual({ whatsapp: "+6281234567890", discord: "rania.dev" });
    const [withoutDiscord] = await t.run((ctx) => ctx.db.query("techSupportRequests").filter((q) => q.neq(q.field("_id"), id)).collect());
    expect(withoutDiscord).not.toHaveProperty("discord");

    // A request sent before #251 has neither, and the queue says so.
    await t.run((ctx) => ctx.db.insert("techSupportRequests", {
      ownerId: member.id, competition: "Hology", competitionUrl: "https://hology.ub.ac.id", deadline: "2099-12-01", participation: "solo",
      helpKinds: ["Ideasi"], progress: "Ide.", status: "closed", submittedAt: 1, updatedAt: 1,
    }));
    const queue = (await handler.query(api.techSupport.queue, everything)).rows.map(({ competition, whatsapp, discord }) => ({ competition, whatsapp, discord }));
    expect(queue).toEqual([
      { competition: "Gemastik 2026", whatsapp: "+6285712345678", discord: null },
      { competition: "Gemastik 2026", whatsapp: "+6281234567890", discord: "rania.dev" },
      { competition: "Hology", whatsapp: null, discord: null },
    ]);
  });

  it("limits how many requests a member has open at once", async () => {
    const { handler, member } = await world();
    const first = await member.mutation(api.techSupport.submit, { values: values() });
    await member.mutation(api.techSupport.submit, { values: values() });
    await member.mutation(api.techSupport.submit, { values: values() });
    await expect(member.mutation(api.techSupport.submit, { values: values() })).rejects.toThrow(/masih punya 3 permintaan/);
    await handler.mutation(api.techSupport.handle, { id: first, status: "closed", mentorName: "", note: "Lombanya batal." });
    await expect(member.mutation(api.techSupport.submit, { values: values() })).resolves.toBeTruthy();
  });

  it("opens the queue to owners, admins and granted handlers only, and only while the grant and account last", async () => {
    const { t, owner, admin, handler, member } = await world();
    await member.mutation(api.techSupport.submit, { values: values() });
    for (const caller of [owner, admin, handler]) expect((await caller.query(api.techSupport.queue, everything)).rows).toHaveLength(1);
    await expect(member.query(api.techSupport.queue, everything)).rejects.toThrow(/“Kelola antrean Tech Support”/);
    const [row] = (await handler.query(api.techSupport.queue, everything)).rows;
    expect(row.member).toMatchObject({ name: "Rania Member", email: "member@example.com", campus: "IPB University" });

    await owner.mutation(api.dashboard.setActive, { ownerId: handler.id, active: false });
    await expect(handler.query(api.techSupport.queue, everything)).rejects.toThrow(/dinonaktifkan/);
    await owner.mutation(api.dashboard.setActive, { ownerId: handler.id, active: true });
    expect(await handler.query(api.dashboard.viewer, {})).toMatchObject({ permissions: expect.arrayContaining(["techSupport.handle"]) });
    await takeRole(t, owner, handler.id, "techSupportHandler");
    await expect(handler.query(api.techSupport.queue, everything)).rejects.toThrow(/“Kelola antrean Tech Support”/);
    expect(await handler.query(api.dashboard.viewer, {})).toMatchObject({ permissions: expect.not.arrayContaining(["techSupport.handle"]) });
    expect(await admin.query(api.dashboard.viewer, {})).toMatchObject({ permissions: expect.arrayContaining(["techSupport.handle"]) });
  });

  it("opens the queue to confirmed Technical Core Team and BoD by tag, only while they stay in Technical and active", async () => {
    const { t, owner, admin, member } = await world();
    const core = await account(t, "tech@example.com", "Tekno Core");
    const bod = await account(t, "techbod@example.com", "Tekno BoD");
    const self = await account(t, "techself@example.com", "Tekno Sendiri");
    const media = await account(t, "media@example.com", "Media Core");
    await admin.mutation(api.dashboard.setMemberType, { ownerId: core.id, memberType: "core", division: "Technical" });
    await owner.mutation(api.dashboard.setMemberType, { ownerId: bod.id, memberType: "bod", division: "Technical" });
    await owner.mutation(api.dashboard.setMemberType, { ownerId: media.id, memberType: "core", division: "Media & Creative" });
    // A tag the member chose before tags were staff-assigned (#156) counts for nothing until staff confirm it.
    await t.run(async (ctx) => {
      const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", self.id)).unique();
      await ctx.db.patch(profile!._id, { memberType: "core", division: "Technical" });
    });
    const id = await member.mutation(api.techSupport.submit, { values: values() });

    for (const caller of [core, bod]) {
      expect((await caller.query(api.techSupport.queue, everything)).rows).toHaveLength(1);
      expect(await caller.query(api.dashboard.viewer, {})).toMatchObject({ permissions: expect.arrayContaining(["techSupport.handle"]) });
    }
    await core.mutation(api.techSupport.handle, { id, status: "matched", mentorName: "Dika", note: "" });
    expect((await core.query(api.techSupport.queue, everything)).rows[0]).toMatchObject({ status: "matched", handledBy: "Tekno Core" });
    for (const caller of [self, media, member]) {
      await expect(caller.query(api.techSupport.queue, everything)).rejects.toThrow(/“Kelola antrean Tech Support”/);
      await expect(caller.mutation(api.techSupport.handle, { id, status: "closed", mentorName: "Dika", note: "" })).rejects.toThrow(/“Kelola antrean Tech Support”/);
      expect(await caller.query(api.dashboard.viewer, {})).toMatchObject({ permissions: expect.not.arrayContaining(["techSupport.handle"]) });
    }
    // Owners see the Technical members handling it by tag with no role given by hand, and nothing was logged as a grant.
    const row = async (ownerId: string) => {
      const found = await owner.query(api.dashboard.member, { ownerId });
      return { roles: found!.roles, handles: found!.permissions.includes("techSupport.handle") };
    };
    expect(await row(core.id)).toEqual({ roles: [], handles: true });
    expect(await row(self.id)).toEqual({ roles: [], handles: false });
    expect(await t.run((ctx) => ctx.db.query("accessLog").collect())).not.toContainEqual(expect.objectContaining({ targetId: core.id, change: "techSupportHandler" }));

    // Leaving Technical ends it, and coming back brings it back.
    await admin.mutation(api.dashboard.setMemberType, { ownerId: core.id, memberType: "core", division: "Community & External" });
    await expect(core.query(api.techSupport.queue, everything)).rejects.toThrow(/“Kelola antrean Tech Support”/);
    expect(await row(core.id)).toEqual({ roles: [], handles: false });
    await admin.mutation(api.dashboard.setMemberType, { ownerId: core.id, memberType: "core", division: "Technical" });
    expect((await core.query(api.techSupport.queue, everything)).rows).toHaveLength(1);
    // So does deactivation, until the account is active again.
    await admin.mutation(api.dashboard.setActive, { ownerId: core.id, active: false });
    await expect(core.query(api.techSupport.queue, everything)).rejects.toThrow(/dinonaktifkan/);
    expect(await core.query(api.dashboard.viewer, {})).toMatchObject({ permissions: expect.not.arrayContaining(["techSupport.handle"]) });
    expect(await row(core.id)).toEqual({ roles: [], handles: false });
    await admin.mutation(api.dashboard.setActive, { ownerId: core.id, active: true });
    expect(await core.query(api.dashboard.viewer, {})).toMatchObject({ permissions: expect.arrayContaining(["techSupport.handle"]) });

    // An owner's grant still works on its own, and outlasts the tag: moved out of Technical, a granted member keeps the queue.
    await giveRole(t, owner, bod.id, "techSupportHandler");
    await owner.mutation(api.dashboard.setMemberType, { ownerId: bod.id, memberType: "bod", division: "" });
    expect((await bod.query(api.techSupport.queue, everything)).rows).toHaveLength(1);
    expect(await row(bod.id)).toEqual({ roles: ["Pengelola Tech Support"], handles: true });
  });

  it("moves a request through its statuses, needs a mentor to match, and keeps the first match time", async () => {
    try {
      const { handler, member } = await world();
      const id = await member.mutation(api.techSupport.submit, { values: values() });
      await expect(handler.mutation(api.techSupport.handle, { id, status: "inProgress", mentorName: "Dika", note: "" })).rejects.toThrow(/tidak bisa langsung/);
      await expect(handler.mutation(api.techSupport.handle, { id, status: "matched", mentorName: " ", note: "" })).rejects.toThrow(/nama mentor/);
      await expect(handler.mutation(api.techSupport.handle, { id, status: "matched", mentorName: "Dika", note: "x".repeat(501) })).rejects.toThrow(/Catatan maksimal/);

      await handler.mutation(api.techSupport.handle, { id, status: "matched", mentorName: " Dika  Aprilio Wibowo ", note: "Dihubungi lewat WhatsApp." });
      const matched = (await handler.query(api.techSupport.queue, everything)).rows[0];
      expect(matched).toMatchObject({ status: "matched", mentorName: "Dika Aprilio Wibowo", note: "Dihubungi lewat WhatsApp.", handledBy: "Sari Comex", closedAt: null });
      expect((await member.query(api.techSupport.mine, ownRequests)).rows[0]).toMatchObject({ status: "matched", mentorName: "Dika Aprilio Wibowo" });

      vi.setSystemTime(Date.now() + 2 * hour); // sessions last a day
      await handler.mutation(api.techSupport.handle, { id, status: "inProgress", mentorName: "Dika Aprilio Wibowo", note: "" });
      await handler.mutation(api.techSupport.handle, { id, status: "closed", mentorName: "Dika Aprilio Wibowo", note: "Selesai mock judging." });
      const closed = (await handler.query(api.techSupport.queue, everything)).rows[0];
      expect(closed).toMatchObject({ status: "closed", matchedAt: matched.matchedAt });
      expect(closed.closedAt).toBeGreaterThan(matched.matchedAt!);
      await expect(handler.mutation(api.techSupport.handle, { id, status: "matched", mentorName: "Dika", note: "" })).rejects.toThrow(/tidak bisa langsung/);
      await handler.mutation(api.techSupport.handle, { id, status: "inProgress", mentorName: "Dika Aprilio Wibowo", note: "" });
      expect((await handler.query(api.techSupport.queue, everything)).rows[0]).toMatchObject({ status: "inProgress", closedAt: null, matchedAt: matched.matchedAt });
    } finally { vi.useRealTimers(); }
  });

  it("counts requests facilitated and distinct teams supported for the queue", async () => {
    const { owner, handler, member, other } = await world();
    const solo = await member.mutation(api.techSupport.submit, { values: values({ participation: "solo" }) });
    const team = await member.mutation(api.techSupport.submit, { values: values() });
    // A teammate asks for the same team and competition, with different spacing and case.
    const teammate = await other.mutation(api.techSupport.submit, { values: values({ teamName: " tim  dino " }) });
    const otherTeam = await other.mutation(api.techSupport.submit, { values: values({ teamName: "Tim Lain" }) });
    const declined = await owner.mutation(api.techSupport.submit, { values: values({ teamName: "Tim Batal" }) });
    for (const id of [solo, team, teammate]) await handler.mutation(api.techSupport.handle, { id, status: "matched", mentorName: "Maghfira", note: "" });
    await handler.mutation(api.techSupport.handle, { id: team, status: "inProgress", mentorName: "Maghfira", note: "" });
    await handler.mutation(api.techSupport.handle, { id: teammate, status: "closed", mentorName: "Maghfira", note: "" });
    await handler.mutation(api.techSupport.handle, { id: declined, status: "closed", mentorName: "", note: "Di luar cakupan." });

    const { kpis } = await handler.query(api.techSupport.queue, everything);
    expect(kpis).toEqual({ facilitated: 3, teams: 1, byStatus: { new: 1, matched: 1, inProgress: 1, closed: 2 } });
    await handler.mutation(api.techSupport.handle, { id: otherTeam, status: "matched", mentorName: "Badzlan", note: "" });
    expect((await handler.query(api.techSupport.queue, everything)).kpis).toMatchObject({ facilitated: 4, teams: 2 });
  });

  it("serves the queue a page at a time by tab, with each tab's count, searching competitions, teams, mentors and names (#685)", async () => {
    const { t, handler, member, other } = await world();
    const gemastik = await member.mutation(api.techSupport.submit, { values: values() });
    const hology = await member.mutation(api.techSupport.submit, { values: values({ competition: "Hology", participation: "solo" }) });
    const compfest = await other.mutation(api.techSupport.submit, { values: values({ competition: "Compfest", teamName: "Byte Squad" }) });
    const arkavidia = await other.mutation(api.techSupport.submit, { values: values({ competition: "Arkavidia", teamName: "Tim Lain" }) });
    // One hour apart, oldest first, so the order is the submission's and not the clock's.
    await t.run(async (ctx) => { for (const [index, id] of [gemastik, hology, compfest, arkavidia].entries()) await ctx.db.patch(id, { submittedAt: 1_800_000_000_000 + index * hour }); });
    await handler.mutation(api.techSupport.handle, { id: hology, status: "matched", mentorName: "Maghfira Aulia", note: "" });
    await handler.mutation(api.techSupport.handle, { id: compfest, status: "closed", mentorName: "", note: "" });
    const queue = (args: Partial<{ search: string; status: "open" | "all" | "new" | "matched" | "inProgress" | "closed"; page: number; pageSize: number }>) =>
      handler.query(api.techSupport.queue, { ...everything, ...args });
    const names = (result: { rows: { competition: string }[] }) => result.rows.map((row) => row.competition);

    const open = await queue({ status: "open" });
    expect(names(open)).toEqual(["Arkavidia", "Hology", "Gemastik 2026"]);
    expect(open.counts).toEqual({ open: 3, all: 4, new: 2, matched: 1, inProgress: 0, closed: 1 });
    expect(open.waiting).toEqual([1_800_000_000_000 + 3 * hour, 1_800_000_000_000]);
    expect(names(await queue({ status: "closed" }))).toEqual(["Compfest"]);
    // Two a page: the second holds the oldest, and a page past the end comes back as the last.
    expect(await queue({ status: "open", page: 2, pageSize: 2 })).toMatchObject({ rows: [{ competition: "Gemastik 2026" }], total: 3, page: 2, pageCount: 2 });
    expect(await queue({ status: "open", page: 9, pageSize: 2 })).toMatchObject({ page: 2 });

    // A team, a mentor, a competition, then a member's name through the profiles' search index.
    const byte = await queue({ search: "byte" });
    expect(names(byte)).toEqual(["Compfest"]);
    expect(byte.counts).toMatchObject({ all: 1, open: 0, closed: 1 });
    expect(names(await queue({ search: "maghfira" }))).toEqual(["Hology"]);
    expect(names(await queue({ search: "gemastik" }))).toEqual(["Gemastik 2026"]);
    expect(names(await queue({ search: "Bima" }))).toEqual(["Arkavidia", "Compfest"]);
    // The program's counts cover every request, whatever the search.
    expect(byte.kpis.byStatus).toEqual({ new: 2, matched: 1, inProgress: 0, closed: 1 });
  });

  it("deletes a member's requests, with their contact, with their account", async () => {
    const { t, owner, member } = await world();
    await member.mutation(api.techSupport.submit, { values: values({ discord: "rania.dev" }) });
    expect(await owner.mutation(api.dashboard.deleteAccount, { ownerId: member.id, confirmName: "Rania Member" })).toMatchObject({ techSupportRequests: 1 });
    expect(await t.run((ctx) => ctx.db.query("techSupportRequests").collect())).toEqual([]);
  });
});

describe("a member's own requests a page at a time (#787)", () => {
  it("pages the requests newest first, with the open count and the newest contact from all of them, to the member alone", async () => {
    const { t, member, other } = await world();
    const first = await member.mutation(api.techSupport.submit, { values: values() });
    await t.run(async (ctx) => {
      const base = fieldsOf((await ctx.db.get(first))!);
      await ctx.db.patch(first, { status: "closed", whatsapp: "+6285700000001", discord: undefined });
      // 30 more, the newest last; only the 5th carries a contact, and the newest two are still running.
      for (let index = 1; index <= 30; index++) {
        await ctx.db.insert("techSupportRequests", {
          ...base, competition: `Lomba ${index}`, submittedAt: base.submittedAt + index, status: index > 28 ? "new" : "closed",
          whatsapp: index === 5 ? "+6281234567890" : undefined, discord: index === 5 ? "rania.dev" : undefined,
        });
      }
    });
    const read = (page: number, pageSize = 10) => member.query(api.techSupport.mine, { page, pageSize });
    const top = await read(1);
    expect(top).toMatchObject({ total: 31, page: 1, pageCount: 4, open: 2, contact: { whatsapp: "+6281234567890", discord: "rania.dev" } });
    expect(top.rows.slice(0, 2).map((row) => [row.competition, row.status])).toEqual([["Lomba 30", "new"], ["Lomba 29", "new"]]);
    expect(top.rows[0]).not.toHaveProperty("whatsapp");
    const last = await read(7);
    expect(last).toMatchObject({ page: 4, pageCount: 4 });
    expect(last.rows.map((row) => row.competition)).toEqual(["Gemastik 2026"]);
    expect((await read(1, 500)).pageSize).toBe(100);
    const recent = (await read(1, 25)).rows;
    await t.run(async (ctx) => {
      const base = fieldsOf((await ctx.db.get(first))!);
      for (let i = 1; i <= 25; i++) await ctx.db.insert("techSupportRequests", {
        ...base, competition: `Baru ${i}`, submittedAt: recent[0].submittedAt + i,
      });
    });
    const expected = [
      ...(await read(1, 25)).rows.map((row) => ({ ...row, whatsapp: "+6285700000001", discord: null })),
      ...recent.map((row) => ({ ...row, whatsapp: null, discord: null })),
    ];
    // @ts-expect-error Only the old Convex client sends {}.
    expect(await member.query(api.techSupport.mine, {})).toEqual(expected);
    expect(await other.query(api.techSupport.mine, ownRequests)).toMatchObject({ rows: [], total: 0, open: 0, contact: null });
    await expect(t.query(api.techSupport.mine, ownRequests)).rejects.toThrow();
  });
});
