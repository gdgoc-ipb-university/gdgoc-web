/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components } from "./_generated/api";
import schema from "./schema";
import { submissionLimits } from "../src/lib/league-submission";
import { leagueSeason, type LeagueTrack } from "../src/lib/league-team";
import { sha256Hex } from "../src/lib/s3-sign";

const modules = import.meta.glob("./**/*.ts");
function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return t; }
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

/** A team of a captain and one teammate, paid unless `paid` is false. */
async function team(t: Test, track: LeagueTrack = "software", paid = true) {
  const [captain, mate] = [await account(t, `kapten-${track}@example.com`), await account(t, `anggota-${track}@example.com`)];
  const now = Date.now();
  const teamId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("leagueTeams", { season: leagueSeason, name: `Tim ${track}`, track, code: "K7M2Q9XA", inviteToken: "INVITE23", captainId: captain.id, createdBy: captain.id, createdAt: now, updatedAt: now });
    for (const owner of [captain, mate]) await ctx.db.insert("leagueTeamMembers", { teamId: id, season: leagueSeason, ownerId: owner.id, joinedAt: now });
    if (paid) await ctx.db.insert("leaguePayments", { teamId: id, season: leagueSeason, reference: "TL23456789ABCDEFGHJK", status: "paid", method: "qris", amount: 79000, wave: "regular", startedBy: captain.id, createdAt: now, updatedAt: now, paidAt: now });
    return id;
  });
  return { captain, mate, teamId };
}

const host = "https://acct123.r2.cloudflarestorage.com";
/** A bucket in memory that answers the signed GET the server reads uploads back with. */
function fakeBucket() {
  const objects = new Map<string, Uint8Array>();
  const reads: URL[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    reads.push(url);
    const body = objects.get(decodeURIComponent(url.pathname));
    if (!url.searchParams.get("X-Amz-Signature")) return new Response("AccessDenied", { status: 403 });
    return body ? new Response(body as BodyInit, { headers: { "content-length": String(body.length) } }) : new Response("NoSuchKey", { status: 404 });
  }));
  /** The browser's PUT to a signed address: the bucket keeps the bytes under the address's path. */
  return { objects, reads, put: (url: string, bytes: Uint8Array) => { objects.set(decodeURIComponent(new URL(url).pathname), bytes); } };
}

const pdf = (size = 2048) => { const bytes = new Uint8Array(size).fill(0x20); bytes.set(new TextEncoder().encode("%PDF-1.7\n")); return bytes; };
/** A PNG header that says `width` × `height`, padded to `size` bytes. */
function png(width: number, height: number, size = 4096) {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(bytes.buffer).setUint32(16, width); new DataView(bytes.buffer).setUint32(20, height);
  return bytes;
}
const code = (promise: Promise<unknown>) => promise.then(() => "OK", (error) => error.data?.code as string);
const proposal = (size = 2048) => ({ field: "proposal", name: "SoftDev_Tim_Kapten_Proposal.pdf", type: "application/pdf", size });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.parse("2026-12-22T10:00:00+07:00"));
  for (const [name, value] of Object.entries({ R2_ACCOUNT_ID: "acct123", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret", LEAGUE_SUBMISSIONS_BUCKET: "league-submissions" })) vi.stubEnv(name, value);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Tech League submission files", () => {
  it("signs a five-minute upload address under the team's code, for one type and one size", async () => {
    const t = setup();
    const { captain, teamId } = await team(t);
    const { url, uploadId } = await captain.action(api.leagueUploads.request, proposal());
    const address = new URL(url);
    expect(address.origin).toBe(host);
    expect(address.pathname).toMatch(/^\/league-submissions\/2026-27\/K7M2Q9XA\/proposal\/[0-9a-f-]{36}\.pdf$/);
    expect(Object.fromEntries(address.searchParams)).toMatchObject({ "X-Amz-Expires": "300", "X-Amz-SignedHeaders": "content-length;content-type;host", "X-Amz-Credential": "key-id/20261222/auto/s3/aws4_request" });
    // Convex keeps the key and what was declared, pending until the server has read the object; nothing is handed in.
    expect(await t.run((ctx) => ctx.db.get(uploadId))).toMatchObject({ teamId, field: "proposal", format: "pdf", name: "SoftDev_Tim_Kapten_Proposal.pdf", type: "application/pdf", size: 2048, status: "pending", createdBy: captain.id });
    expect((await captain.query(api.leagueSubmissions.current, {}))).toMatchObject({ uploadsReady: true, draft: null });
  });

  it("refuses the wrong type, size, field or caller before signing anything", async () => {
    const t = setup();
    const { captain, mate } = await team(t);
    const unpaid = await team(t, "uiux", false);
    expect(await code(captain.action(api.leagueUploads.request, { ...proposal(), type: "image/png" }))).toBe("VALIDATION");
    expect(await code(captain.action(api.leagueUploads.request, proposal(10 * 1024 * 1024 + 1)))).toBe("VALIDATION");
    expect(await code(captain.action(api.leagueUploads.request, { ...proposal(), field: "bmc" }))).toBe("VALIDATION");
    expect(await code(captain.action(api.leagueUploads.request, { ...proposal(), field: "repositori" }))).toBe("VALIDATION");
    expect(await code(mate.action(api.leagueUploads.request, proposal()))).toBe("FORBIDDEN");
    expect(await code(unpaid.captain.action(api.leagueUploads.request, proposal()))).toBe("NOT_REGISTERED");
    vi.setSystemTime(Date.parse("2027-01-07T00:00:00+07:00"));
    expect(await code(captain.action(api.leagueUploads.request, proposal()))).toBe("CLOSED");
    expect(await t.run((ctx) => ctx.db.query("leagueUploads").collect())).toEqual([]);
  });

  it("says uploads are not ready while the bucket is unset", async () => {
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "");
    const t = setup();
    const { captain } = await team(t);
    await expect(captain.action(api.leagueUploads.request, proposal())).rejects.toMatchObject({ data: { code: "UPLOADS_OFF", message: expect.stringContaining("belum siap") } });
    expect(await captain.query(api.leagueSubmissions.current, {})).toMatchObject({ uploadsReady: false });
  });

  it("stores a file only after reading it back, its size, its bytes and its hash, and hands it in only when a save names it", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, mate } = await team(t);
    const first = await captain.action(api.leagueUploads.request, proposal());
    expect(await code(captain.action(api.leagueUploads.confirm, { uploadId: first.uploadId }))).toBe("RETRY");
    expect(await code(mate.action(api.leagueUploads.confirm, { uploadId: first.uploadId }))).toBe("NOT_FOUND");
    const bytes = pdf();
    store.put(first.url, bytes);
    const stored = { file: { field: "proposal", uploadId: first.uploadId, name: "SoftDev_Tim_Kapten_Proposal.pdf", size: 2048, type: "application/pdf", sha256: await sha256Hex(bytes), uploadedAt: Date.now() } };
    expect(await captain.action(api.leagueUploads.confirm, { uploadId: first.uploadId })).toEqual(stored);
    expect(store.reads.at(-1)!.searchParams.get("X-Amz-Expires")).toBe("60");
    // Confirming again answers the same and reads nothing more.
    const reads = store.reads.length;
    expect(await captain.action(api.leagueUploads.confirm, { uploadId: first.uploadId })).toEqual(stored);
    expect(store.reads).toHaveLength(reads);
    // A stored upload is the form's until a save names it: nothing is handed in, and no draft is written.
    expect(await mate.query(api.leagueSubmissions.current, {})).toMatchObject({ draft: null, final: null, changed: false });
    expect(await t.run((ctx) => ctx.db.query("leagueSubmissions").collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("leagueSubmissionVersions").collect())).toEqual([]);
  });

  it("refuses a renamed file, a cut-off one, an oversized one and a poster of the wrong size, saying what to fix", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain } = await team(t);
    const upload = async (args: { field: string; name: string; type: string; size: number }, bytes: Uint8Array) => {
      const { url, uploadId } = await captain.action(api.leagueUploads.request, args);
      store.put(url, bytes);
      return [(await captain.action(api.leagueUploads.confirm, { uploadId })).error, (await t.run((ctx) => ctx.db.get(uploadId)))!.status];
    };
    const rejected = (problem: RegExp) => [expect.stringMatching(problem), "rejected"];
    const zip = new Uint8Array(2048); zip.set([0x50, 0x4b, 0x03, 0x04]);
    expect(await upload(proposal(), zip)).toEqual(rejected(/bukan PDF/));
    expect(await upload(proposal(), pdf(1000))).toEqual(rejected(/tidak utuh/));
    expect(await upload(proposal(), pdf(10 * 1024 * 1024 + 1))).toEqual(rejected(/melebihi/));
    const poster = { field: "poster", name: "poster.png", type: "image/png", size: 4096 };
    expect(await upload(poster, png(800, 1000))).toEqual(rejected(/800 × 1000/));
    expect(await upload(poster, png(1350, 1350))).toEqual(rejected(/4:5/));
    expect(await t.run(async (ctx) => (await ctx.db.query("leagueUploads").collect()).filter((row) => row.status === "stored"))).toEqual([]);
    expect(await upload(poster, png(1080, 1350))).toEqual([undefined, "stored"]);
  });

  it("limits how many upload addresses a team gets in an hour", async () => {
    const t = setup();
    const { captain } = await team(t);
    for (let round = 0; round < submissionLimits.uploadsPerHour; round++) await captain.action(api.leagueUploads.request, proposal());
    expect(await code(captain.action(api.leagueUploads.request, proposal()))).toBe("RATE_LIMITED");
    vi.setSystemTime(Date.now() + submissionLimits.windowMs + 1);
    expect(await code(captain.action(api.leagueUploads.request, proposal()))).toBe("OK");
  });

  it("gives the team its own file, and staff the same file under the team's code, with a log line", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, mate } = await team(t);
    const { url, uploadId } = await captain.action(api.leagueUploads.request, proposal());
    const stranger = await account(t, "lain@example.com");
    vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
    const owner = await account(t, "owner@example.com");
    // Nothing to fetch while the upload is not stored.
    expect(await code(mate.action(api.leagueUploads.download, { uploadId }))).toBe("NOT_FOUND");
    store.put(url, pdf());
    await captain.action(api.leagueUploads.confirm, { uploadId });
    const own = new URL(await mate.action(api.leagueUploads.download, { uploadId }));
    expect(own.pathname).toBe(new URL(url).pathname);
    expect(Object.fromEntries(own.searchParams)).toMatchObject({ "X-Amz-Expires": "300", "X-Amz-SignedHeaders": "host", "response-content-disposition": 'attachment; filename="SoftDev_Tim_Kapten_Proposal.pdf"' });
    expect(await code(stranger.action(api.leagueUploads.download, { uploadId }))).toBe("NOT_FOUND");
    expect(await code(t.action(api.leagueUploads.download, { uploadId }))).toBe("NOT_FOUND");
    expect(await t.run((ctx) => ctx.db.query("accessLog").collect())).toEqual([]);
    const staff = new URL(await owner.action(api.leagueUploads.download, { uploadId }));
    expect(staff.searchParams.get("response-content-disposition")).toBe('attachment; filename="K7M2Q9XA_SOFTWARE_PROPOSAL.pdf"');
    expect(await t.run((ctx) => ctx.db.query("accessLog").collect())).toMatchObject([{ actorId: owner.id, targetId: captain.id, change: "leagueFileDownload", from: "Tim software", to: "K7M2Q9XA_SOFTWARE_PROPOSAL.pdf" }]);
  });

  it("gives staff viewing as a teammate the team's file, logged under the staff account (#810)", async () => {
    const t = setup();
    const store = fakeBucket();
    const { captain, mate } = await team(t);
    const { url, uploadId } = await captain.action(api.leagueUploads.request, proposal());
    store.put(url, pdf());
    await captain.action(api.leagueUploads.confirm, { uploadId });
    vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
    const owner = await account(t, "owner@example.com");
    await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: owner.id, fullName: "Owner", campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: Date.now(), memberType: "member", completedAt: Date.now() }));
    await owner.mutation(api.viewAs.start, { target: { kind: "user", ownerId: mate.id }, reason: "Tiket #7: proposal tidak terbuka" });
    const view = (await t.run((ctx) => ctx.db.query("viewAs").first()))!._id;
    expect(new URL(await owner.action(api.leagueUploads.download, { uploadId })).searchParams.get("response-content-disposition")).toBe('attachment; filename="SoftDev_Tim_Kapten_Proposal.pdf"');
    expect(await t.run(async (ctx) => (await ctx.db.query("accessLog").collect()).filter((row) => row.change === "leagueFileDownload"))).toMatchObject([
      { actorId: owner.id, targetId: captain.id, from: "Tim software", to: "SoftDev_Tim_Kapten_Proposal.pdf", viewAs: { id: view, targetId: mate.id, detail: "user" } },
    ]);
  });
});
