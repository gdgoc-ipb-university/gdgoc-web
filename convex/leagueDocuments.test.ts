/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { giveRole, systemRoleId, takeRole, withSeededRoles } from "./roles.testing";
import { leagueSeason } from "../src/lib/league-team";
import { sha256Hex } from "../src/lib/s3-sign";

const modules = import.meta.glob("./**/*.ts");
function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return withSeededRoles(t); }
type Test = ReturnType<typeof setup>;

/** A participant with a verified email and a session. */
async function account(t: Test, email: string) {
  const now = Date.now();
  const user = await t.mutation(components.betterAuth.adapter.create, { input: { model: "user", data: { name: email.split("@")[0], email, emailVerified: true, createdAt: now, updatedAt: now } } });
  const session = await t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: now + 90 * 86400000, createdAt: now, updatedAt: now } } });
  await t.run((ctx) => ctx.db.insert("leagueParticipants", {
    ownerId: user._id, season: leagueSeason, fullName: `Nama ${email.split("@")[0]}`, institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer", completedAt: now, updatedAt: now,
  }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}

/** A team of a captain and two teammates, with each member's row id. It has paid (imported as paid), since documents wait for payment (#857); `paid: false` leaves it unpaid. */
async function team(t: Test, tag = "a", { paid = true } = {}) {
  const people = [await account(t, `kapten-${tag}@example.com`), await account(t, `bima-${tag}@example.com`), await account(t, `citra-${tag}@example.com`)];
  const now = Date.now();
  const rows = await t.run(async (ctx) => {
    const teamId = await ctx.db.insert("leagueTeams", { season: leagueSeason, name: `Tim ${tag}`, track: "software", code: `K7M2Q9X${tag.toUpperCase()}`, inviteToken: `INVITE2${tag}`, captainId: people[0].id, createdBy: people[0].id, createdAt: now, updatedAt: now, ...(paid ? { registration: { paid: true, importedAt: now, importedBy: "staff" } } : {}) });
    const ids: Id<"leagueTeamMembers">[] = [];
    for (const owner of people) ids.push(await ctx.db.insert("leagueTeamMembers", { teamId, season: leagueSeason, ownerId: owner.id, joinedAt: now }));
    return ids;
  });
  const [captain, bima, citra] = people;
  return { captain, bima, citra, rows };
}

const host = "https://acct123.r2.cloudflarestorage.com";
/** A bucket in memory: it keeps what the browser puts, answers the server's signed GET, and records each DELETE. */
function fakeBucket() {
  const objects = new Map<string, Uint8Array>();
  const deleted: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = decodeURIComponent(new URL(String(input)).pathname);
    if (init?.method === "DELETE") { deleted.push(path); objects.delete(path); return new Response(null, { status: 204 }); }
    const body = objects.get(path);
    return body ? new Response(body as BodyInit, { headers: { "content-length": String(body.length) } }) : new Response("NoSuchKey", { status: 404 });
  }));
  return { objects, deleted, put: (url: string, bytes: Uint8Array) => { objects.set(decodeURIComponent(new URL(url).pathname), bytes); } };
}
const jpg = (size = 2048) => { const bytes = new Uint8Array(size).fill(0x20); bytes.set([0xff, 0xd8, 0xff, 0xe0]); return bytes; };
const code = (promise: Promise<unknown>) => promise.then(() => "OK", (error) => error.data?.code as string);
const card = (memberId: Id<"leagueTeamMembers">, extra: object = {}) => ({ memberId, kind: "pelajar", name: "ktm.jpg", type: "image/jpeg", size: 2048, ...extra });
/** Lets the deletes a mutation scheduled run. */
const settle = async (t: Test) => { await new Promise((resolve) => setTimeout(resolve, 0)); await t.finishInProgressScheduledFunctions(); };
/** One finished upload by `captain` for a member. */
async function upload(store: ReturnType<typeof fakeBucket>, captain: Awaited<ReturnType<typeof account>>, args: ReturnType<typeof card>, bytes = jpg(args.size)) {
  const { url, documentId } = await captain.action(api.leagueDocuments.request, args);
  store.put(url, bytes);
  expect(await captain.action(api.leagueDocuments.confirm, { documentId })).toEqual({});
  return { url, documentId };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.parse("2026-12-10T10:00:00+07:00"));
  for (const [name, value] of Object.entries({ R2_ACCOUNT_ID: "acct123", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret", LEAGUE_SUBMISSIONS_BUCKET: "league-submissions" })) vi.stubEnv(name, value);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Tech League registration documents", () => {
  it("takes a member's document from the captain, under the team's code and the member, and counts it once read back", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, bima, rows } = await team(t);
    const { url, documentId } = await captain.action(api.leagueDocuments.request, card(rows[1]));
    expect(new URL(url).origin).toBe(host);
    expect(new URL(url).pathname).toMatch(new RegExp(`^/league-submissions/2026-27/K7M2Q9XA/dokumen/${rows[1]}/pelajar/[0-9a-f-]{36}\\.jpg$`));
    expect(new URL(url).searchParams.get("X-Amz-Expires")).toBe("300");
    expect(await code(captain.action(api.leagueDocuments.confirm, { documentId }))).toBe("RETRY");
    expect((await bima.query(api.leagueDocuments.current, {}))!.progress).toMatchObject({ needed: 9, missing: 9 });
    const bytes = jpg();
    store.put(url, bytes);
    expect(await captain.action(api.leagueDocuments.confirm, { documentId })).toEqual({});
    expect(await t.run((ctx) => ctx.db.get(documentId))).toMatchObject({ ownerId: bima.id, kind: "pelajar", status: "stored", review: "waiting", size: 2048, sha256: await sha256Hex(bytes), createdBy: captain.id });
    const seen = (await bima.query(api.leagueDocuments.current, {}))!;
    expect(seen).toMatchObject({ captain: false, uploadsReady: true, accepted: false, progress: { needed: 9, waiting: 1, missing: 8, submitted: false } });
    expect(seen.members[1]).toMatchObject({ name: "Nama bima-a", you: true, documents: [{ kind: "pelajar", review: "waiting", file: { documentId, name: "ktm.jpg", size: 2048 } }, { kind: "instagram", review: null, file: null }, { kind: "twibbon", review: null, file: null }] });
  });

  it("takes documents only once the team has paid, by a paid attempt, staff's mark or the import, and keeps what it already stored (#857)", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, rows } = await team(t, "u", { paid: false });
    const teamId = (await t.run((ctx) => ctx.db.query("leagueTeams").collect()))[0]._id;
    const refusal = { data: { code: "NOT_REGISTERED", message: "Dokumen bisa diunggah setelah timmu terdaftar. Selesaikan pembayaran di menu Pendaftaran." } };
    await expect(captain.action(api.leagueDocuments.request, card(rows[1]))).rejects.toMatchObject(refusal);
    expect(await t.run((ctx) => ctx.db.query("leagueDocuments").collect())).toEqual([]);
    expect(await captain.query(api.leagueDocuments.current, {})).toMatchObject({ registered: false, accepted: false });
    // An attempt that is still pending is not a payment.
    const now = Date.now();
    const attempt = (status: "pending" | "paid", reference: string, method: "qris" | "transfer" = "qris") => t.run((ctx) => ctx.db.insert("leaguePayments", {
      teamId, season: leagueSeason, reference, status, method, amount: 71281, price: 69000, fee: 2281, wave: "early", startedBy: captain.id, createdAt: now, updatedAt: now, ...(status === "paid" ? { paidAt: now } : {}),
    }));
    await attempt("pending", "TLpending");
    await expect(captain.action(api.leagueDocuments.request, card(rows[1]))).rejects.toMatchObject(refusal);
    // A paid attempt opens uploading; so does the import's record and staff's mark (a paid transfer).
    const paid = await attempt("paid", "TLpaid");
    const { documentId } = await upload(store, captain, card(rows[1]));
    expect(await captain.query(api.leagueDocuments.current, {})).toMatchObject({ registered: true, progress: { waiting: 1 } });
    // What was stored stays and can be read, though a team that is no longer registered can change nothing.
    await t.run((ctx) => ctx.db.patch(paid, { status: "failed" }));
    expect(await code(captain.mutation(api.leagueDocuments.remove, { documentId }))).toBe("NOT_REGISTERED");
    expect(await code(captain.action(api.leagueDocuments.request, card(rows[1], { kind: "instagram" })))).toBe("NOT_REGISTERED");
    expect(await captain.query(api.leagueDocuments.current, {})).toMatchObject({ registered: false, progress: { waiting: 1 } });
    await attempt("paid", "TLstaff", "transfer");
    expect(await code(captain.mutation(api.leagueDocuments.remove, { documentId }))).toBe("OK");
    await t.run((ctx) => ctx.db.patch(teamId, { registration: { paid: true, importedAt: now, importedBy: "staff" } }));
    expect(await captain.query(api.leagueDocuments.current, {})).toMatchObject({ registered: true });
  });

  it("refuses anyone but the captain, another team's member, a wrong kind or type, and a file whose bytes are not its type", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, bima, rows } = await team(t);
    const other = await team(t, "b");
    expect(await code(bima.action(api.leagueDocuments.request, card(rows[1])))).toBe("FORBIDDEN");
    expect(await code(captain.action(api.leagueDocuments.request, card(other.rows[1])))).toBe("NOT_FOUND");
    expect(await code(captain.action(api.leagueDocuments.request, card(rows[1], { kind: "paspor" })))).toBe("VALIDATION");
    expect(await code(captain.action(api.leagueDocuments.request, card(rows[1], { type: "image/heic" })))).toBe("VALIDATION");
    expect(await code(captain.action(api.leagueDocuments.request, card(rows[1], { size: 2 * 1024 * 1024 + 1 })))).toBe("VALIDATION");
    expect(await t.run((ctx) => ctx.db.query("leagueDocuments").collect())).toEqual([]);
    const { url, documentId } = await captain.action(api.leagueDocuments.request, card(rows[1]));
    store.put(url, new Uint8Array(2048).fill(0x41));
    expect(await captain.action(api.leagueDocuments.confirm, { documentId })).toEqual({ error: "Isi berkas ini bukan JPG. Simpan ulang dalam format itu, lalu unggah lagi." });
    expect((await captain.query(api.leagueDocuments.current, {}))!.progress.missing).toBe(9);
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "");
    expect(await code(captain.action(api.leagueDocuments.request, card(rows[1])))).toBe("UPLOADS_OFF");
    expect((await captain.query(api.leagueDocuments.current, {}))!.uploadsReady).toBe(false);
  });

  it("opens and closes with registration on the server's clock, and follows staging's two switches", async () => {
    const t = setup();
    fakeBucket();
    const { captain, rows } = await team(t);
    const ask = () => code(captain.action(api.leagueDocuments.request, card(rows[0])));
    vi.setSystemTime(Date.parse("2026-12-06T23:59:00+07:00"));
    expect(await ask()).toBe("CLOSED");
    vi.stubEnv("LEAGUE_TEAMS_OPEN", "true");
    expect(await ask()).toBe("OK");
    expect(await captain.query(api.leagueDocuments.current, {})).toMatchObject({ early: true, closesAt: Date.parse("2027-01-04T23:59:59.999+07:00") });
    vi.stubEnv("LEAGUE_DOCUMENTS_CLOSES_AT", "2026-12-06T12:00:00+07:00");
    await expect(captain.action(api.leagueDocuments.request, card(rows[0]))).rejects.toMatchObject({ data: { code: "CLOSED", message: "Unggahan dokumen sudah ditutup pada Minggu, 6 Desember 2026, 12.00 WIB." } });
    expect((await captain.query(api.leagueDocuments.current, {}))!.closesAt).toBe(Date.parse("2026-12-06T12:00:00+07:00"));
    vi.stubEnv("LEAGUE_DOCUMENTS_CLOSES_AT", "segera");
    vi.setSystemTime(Date.parse("2027-01-04T23:59:00+07:00"));
    expect(await ask()).toBe("OK");
    vi.setSystemTime(Date.parse("2027-01-05T00:00:00+07:00"));
    expect(await ask()).toBe("CLOSED");
  });

  it("opens a file only for the member it is about, their captain, and reviewers, whose opening is logged", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, bima, citra, rows } = await team(t);
    const outsider = (await team(t, "b")).captain;
    const { documentId } = await upload(store, captain, card(rows[1]));
    const open = (who: typeof captain) => who.action(api.leagueDocuments.download, { documentId });
    for (const who of [bima, captain]) expect(new URL(await open(who)).searchParams.get("response-content-disposition")).toBe('attachment; filename="ktm.jpg"');
    // A teammate sees the status, never the file.
    expect((await citra.query(api.leagueDocuments.current, {}))!.members[1].documents[0]).toMatchObject({ review: "waiting", file: null });
    for (const who of [citra, outsider]) expect(await code(open(who))).toBe("NOT_FOUND");
    vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
    const owner = await account(t, "owner@example.com");
    await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: owner.id, fullName: "Nama owner", campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: Date.now(), memberType: "member", completedAt: Date.now() }));
    const address = new URL(await open(owner));
    expect(address.searchParams.get("response-content-disposition")).toBe('attachment; filename="K7M2Q9XA_PELAJAR_Nama-bima-a.jpg"');
    expect(address.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(await t.run((ctx) => ctx.db.query("accessLog").collect())).toMatchObject([{ actorId: owner.id, targetId: bima.id, change: "leagueDocumentDownload", from: "Bukti pelajar atau mahasiswa aktif · Nama bima-a, tim “Tim a”", to: "K7M2Q9XA_PELAJAR_Nama-bima-a.jpg" }]);
    // A reviewer's preview (#681) shows the same file in the browser, and is logged the same way.
    expect(new URL(await owner.action(api.leagueDocuments.download, { documentId, preview: true })).searchParams.get("response-content-disposition")).toBe('inline; filename="K7M2Q9XA_PELAJAR_Nama-bima-a.jpg"');
    expect(await t.run((ctx) => ctx.db.query("accessLog").collect())).toHaveLength(2);
  });

  it("opens, during a view, what the viewed account can open, logged under the staff account and the view (#810)", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, bima, citra, rows } = await team(t);
    const { documentId } = await upload(store, captain, card(rows[1]));
    vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
    const owner = await account(t, "owner@example.com");
    await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: owner.id, fullName: "Nama owner", campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: Date.now(), memberType: "member", completedAt: Date.now() }));
    const reason = "Tiket #12: dokumen ditolak";
    const view = async (target: { kind: "user"; ownerId: string } | { kind: "role"; roleId: Id<"roles"> | null }) => {
      await owner.mutation(api.viewAs.stop, {});
      await owner.mutation(api.viewAs.start, { target, reason });
      return (await t.run((ctx) => ctx.db.query("viewAs").first()))!._id;
    };
    const opened = () => t.run(async (ctx) => (await ctx.db.query("accessLog").collect()).filter((row) => row.change === "leagueDocumentDownload")
      .map(({ actorId, targetId, to, viewAs }) => ({ actorId, targetId, to, viewAs })));
    const open = () => owner.action(api.leagueDocuments.download, { documentId });

    // As Bima, the document is Bima's own: it opens under its own name, and the log names the owner, not Bima.
    const asBima = await view({ kind: "user", ownerId: bima.id });
    expect(new URL(await open()).searchParams.get("response-content-disposition")).toBe('attachment; filename="ktm.jpg"');
    expect(await opened()).toEqual([{ actorId: owner.id, targetId: bima.id, to: "ktm.jpg", viewAs: { id: asBima, targetId: bima.id, detail: "user" } }]);
    // Every other write stays refused.
    expect(await code(owner.action(api.leagueDocuments.request, card(rows[1])))).toBe("VIEW_AS_READ_ONLY");
    // Citra, a teammate, never sees it; neither does a member without a role, though the owner could open it themself.
    await view({ kind: "user", ownerId: citra.id });
    expect(await code(open())).toBe("NOT_FOUND");
    await view({ kind: "role", roleId: null });
    expect(await code(open())).toBe("NOT_FOUND");
    // A reviewer role opens it as a reviewer would, under the reviewer's file name.
    const asReviewer = await view({ kind: "role", roleId: await systemRoleId(t, "leagueDocumentReviewer") });
    expect(new URL(await open()).searchParams.get("response-content-disposition")).toBe('attachment; filename="K7M2Q9XA_PELAJAR_Nama-bima-a.jpg"');
    expect((await opened()).at(-1)).toEqual({ actorId: owner.id, targetId: bima.id, to: "K7M2Q9XA_PELAJAR_Nama-bima-a.jpg", viewAs: { id: asReviewer, targetId: "", detail: "role:Peninjau Dokumen Tech League" } });
    // The view's start and end carry the same view.
    expect(await t.run(async (ctx) => (await ctx.db.query("accessLog").collect()).filter((row) => row.viewAs?.id === asBima).map((row) => row.change)))
      .toEqual(["viewAsStarted", "leagueDocumentDownload", "viewAsEnded"]);
    // Bima opening it themself is not logged, as before.
    await owner.mutation(api.viewAs.stop, {});
    await bima.action(api.leagueDocuments.download, { documentId });
    expect(await opened()).toHaveLength(2);
  });

  it("lets the captain replace a waiting document, deleting the old file, and locks an accepted one", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, rows } = await team(t);
    const first = await upload(store, captain, card(rows[1]));
    const second = await upload(store, captain, card(rows[1], { name: "ktm-baru.jpg", size: 3000 }));
    await settle(t);
    expect(store.deleted).toEqual([new URL(first.url).pathname]);
    expect((await t.run((ctx) => ctx.db.get(first.documentId)))).toMatchObject({ status: "replaced" });
    expect((await captain.query(api.leagueDocuments.current, {}))!.members[1].documents[0]).toMatchObject({ review: "waiting", file: { documentId: second.documentId, name: "ktm-baru.jpg" } });
    await t.run((ctx) => ctx.db.patch(second.documentId, { review: "accepted" }));
    expect(await code(captain.action(api.leagueDocuments.request, card(rows[1])))).toBe("LOCKED");
    // Asked again, it can be replaced.
    await t.run((ctx) => ctx.db.patch(second.documentId, { review: "again", reason: "Fotonya buram." }));
    expect((await captain.query(api.leagueDocuments.current, {}))!.members[1].documents[0]).toMatchObject({ review: "again", reason: "Fotonya buram." });
    await upload(store, captain, card(rows[1]));
    expect((await captain.query(api.leagueDocuments.current, {}))!.progress).toMatchObject({ waiting: 1, again: 0 });
    await settle(t);
  });

  it("lets the captain delete a document the committee has not accepted, deleting its file, and refuses everyone else (#827)", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, bima, rows } = await team(t);
    const other = await team(t, "b");
    const mine = await upload(store, captain, card(rows[1]));
    const theirs = await upload(store, other.captain, card(other.rows[1]));
    const remove = (who: { mutation: typeof captain.mutation }, documentId: typeof mine.documentId) => code(who.mutation(api.leagueDocuments.remove, { documentId }));
    // Only the captain of the team that owns the document.
    expect(await remove(bima, mine.documentId)).toBe("FORBIDDEN");
    expect(await remove(other.captain, mine.documentId)).toBe("NOT_FOUND");
    expect(await remove(captain, theirs.documentId)).toBe("NOT_FOUND");
    expect(store.deleted).toEqual([]);
    // A waiting one goes back to "Belum diunggah", its file is deleted, and the team's numbers follow.
    expect(await remove(captain, mine.documentId)).toBe("OK");
    await settle(t);
    expect(store.deleted).toEqual([new URL(mine.url).pathname]);
    const after = (await captain.query(api.leagueDocuments.current, {}))!;
    expect(after.members[1].documents[0]).toMatchObject({ review: null, file: null, uploadedAt: null });
    expect(after.progress).toMatchObject({ needed: 9, waiting: 0, missing: 9 });
    // The same again changes nothing, and the other team's document is as it was.
    expect(await remove(captain, mine.documentId)).toBe("OK");
    expect(await t.run((ctx) => ctx.db.get(theirs.documentId))).toMatchObject({ status: "stored", review: "waiting" });
    // It can be uploaded again, and one asked again can be deleted too.
    const again = await upload(store, captain, card(rows[1], { name: "ktm-benar.jpg" }));
    await t.run((ctx) => ctx.db.patch(again.documentId, { review: "again", reason: "Fotonya buram." }));
    expect(await remove(captain, again.documentId)).toBe("OK");
    await settle(t);
    expect((await captain.query(api.leagueDocuments.current, {}))!.members[1].documents[0]).toMatchObject({ review: null, reason: null, file: null });
  });

  it("keeps an accepted document, and refuses a deletion once the window has closed (#827)", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, rows } = await team(t);
    const first = await upload(store, captain, card(rows[1]));
    await t.run((ctx) => ctx.db.patch(first.documentId, { review: "accepted" }));
    const remove = () => code(captain.mutation(api.leagueDocuments.remove, { documentId: first.documentId }));
    expect(await remove()).toBe("LOCKED");
    expect(await t.run((ctx) => ctx.db.get(first.documentId))).toMatchObject({ status: "stored", review: "accepted" });
    // Asked again by the committee, it can go; after the window closes, nothing can.
    await t.run((ctx) => ctx.db.patch(first.documentId, { review: "again", reason: "Salah berkas." }));
    vi.setSystemTime(Date.parse("2027-01-05T00:00:00+07:00"));
    expect(await remove()).toBe("CLOSED");
    expect(await t.run((ctx) => ctx.db.get(first.documentId))).toMatchObject({ status: "stored", review: "again" });
    vi.setSystemTime(Date.parse("2027-01-04T23:59:00+07:00"));
    expect(await remove()).toBe("OK");
    await settle(t);
    expect(store.deleted).toEqual([new URL(first.url).pathname]);
  });

  it("deletes a member's documents and files when they leave the team, and stops counting them", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, bima, rows } = await team(t);
    const mine = await upload(store, captain, card(rows[0]));
    const theirs = await upload(store, captain, card(rows[1]));
    // A registered team's members leave only by a confirmed withdrawal (#589), so the team stands unpaid when Bima leaves.
    await t.run(async (ctx) => { const team = (await ctx.db.query("leagueTeams").collect())[0]; await ctx.db.patch(team._id, { registration: undefined }); });
    await bima.mutation(api.league.leave, {});
    await settle(t);
    expect(store.deleted).toEqual([new URL(theirs.url).pathname]);
    expect(await t.run((ctx) => ctx.db.get(theirs.documentId))).toBeNull();
    expect((await captain.query(api.leagueDocuments.current, {}))!.progress).toMatchObject({ needed: 6, waiting: 1, missing: 5 });
    expect(await t.run((ctx) => ctx.db.get(mine.documentId))).not.toBeNull();
  });

  it("lets reviewers accept a document or ask for it again with a reason, oldest first, and logs each decision", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, bima, rows } = await team(t);
    vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
    const member = async (email: string) => {
      const who = await account(t, email);
      await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: who.id, fullName: `Nama ${email.split("@")[0]}`, campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: Date.now(), memberType: "member", completedAt: Date.now() }));
      return who;
    };
    const [owner, granted] = [await member("owner@example.com"), await member("pemeriksa@example.com")];
    const waiting = { search: "", state: "waiting", track: "all", page: 1, pageSize: 25 } as const;
    const first = await upload(store, captain, card(rows[1]));
    vi.setSystemTime(Date.now() + 60_000);
    const second = await upload(store, captain, card(rows[1], { kind: "twibbon", name: "twibbon.jpg" }));
    // Not a reviewer until an owner gives the role, which is logged.
    expect(await code(granted.query(api.leagueDocuments.reviewTeams, waiting))).toBe("FORBIDDEN");
    expect(await code(granted.mutation(api.leagueDocuments.decide, { documentId: first.documentId, decision: "accepted" }))).toBe("FORBIDDEN");
    await giveRole(t, owner, granted.id, "leagueDocumentReviewer");
    expect(await granted.query(api.dashboard.viewer, {})).toMatchObject({ role: "member", permissions: expect.arrayContaining(["league.documents.review"]) });
    const { rows: teams } = await granted.query(api.leagueDocuments.reviewTeams, waiting);
    expect(teams.map((row) => [row.name, row.documents.waiting, row.paid])).toEqual([["Tim a", 2, true]]);
    expect((await granted.query(api.leagueDocuments.reviewTeam, { code: teams[0].code }))!.members[1].documents.map((item) => item.file?._id ?? null)).toEqual([first.documentId, null, second.documentId]);
    await granted.mutation(api.leagueDocuments.decide, { documentId: first.documentId, decision: "accepted" });
    expect(await code(granted.mutation(api.leagueDocuments.decide, { documentId: second.documentId, decision: "again", reason: "  " }))).toBe("VALIDATION");
    await granted.mutation(api.leagueDocuments.decide, { documentId: second.documentId, decision: "again", reason: " Tangkapan layarnya   terpotong. " });
    await granted.mutation(api.leagueDocuments.decide, { documentId: second.documentId, decision: "again", reason: "Tangkapan layarnya terpotong." });
    expect((await bima.query(api.leagueDocuments.current, {}))!.members[1].documents.map((item) => [item.review, item.reason])).toEqual([["accepted", null], [null, null], ["again", "Tangkapan layarnya terpotong."]]);
    expect(await code(captain.action(api.leagueDocuments.request, card(rows[1])))).toBe("LOCKED");
    const what = (kind: string) => `${kind} · Nama bima-a, tim “Tim a”`;
    expect((await t.run((ctx) => ctx.db.query("accessLog").collect())).map((row) => [row.change, row.actorId, row.targetId, row.from, row.to])).toEqual([
      ["roleAssigned", owner.id, granted.id, "", "Peninjau Dokumen Tech League"],
      ["leagueDocumentReview", granted.id, bima.id, what("Bukti pelajar atau mahasiswa aktif"), "accepted"],
      ["leagueDocumentReview", granted.id, bima.id, what("Bukti unggahan twibbon"), "again: Tangkapan layarnya terpotong."],
    ]);
    await takeRole(t, owner, granted.id, "leagueDocumentReviewer");
    expect(await code(granted.query(api.leagueDocuments.reviewTeams, waiting))).toBe("FORBIDDEN");
    // A reviewer who is in the team does not decide on its documents.
    await t.run(async (ctx) => { await ctx.db.insert("leagueTeamMembers", { teamId: (await ctx.db.get(rows[0]))!.teamId, season: leagueSeason, ownerId: owner.id, joinedAt: Date.now() }); });
    expect(await code(owner.mutation(api.leagueDocuments.decide, { documentId: second.documentId, decision: "accepted" }))).toBe("FORBIDDEN");
  });
});
