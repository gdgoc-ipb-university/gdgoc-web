/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { receiptPattern, submissionLimits } from "../src/lib/league-submission";
import { leagueSeason, type LeagueTrack } from "../src/lib/league-team";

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

/** Every member's registration documents, uploaded and in `review`, as Dokumen leaves them (#520). */
async function documents(t: Test, teamId: Id<"leagueTeams">, review: "waiting" | "accepted" | "again" = "waiting", kinds = ["pelajar", "instagram", "twibbon"]) {
  await t.run(async (ctx) => {
    for (const member of await ctx.db.query("leagueTeamMembers").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect()) for (const kind of kinds) {
      await ctx.db.insert("leagueDocuments", { teamId, season: leagueSeason, ownerId: member.ownerId, kind, format: "jpg", key: `d/${member._id}/${kind}.jpg`, name: `${kind}.jpg`, type: "image/jpeg", size: 2048, status: "stored", review, createdBy: member.ownerId, createdAt: Date.now(), checkedAt: Date.now() });
    }
  });
}

/** A team of a captain and one teammate, paid unless `paid` is false, with its registration documents uploaded unless `withDocuments` is false. */
async function team(t: Test, track: LeagueTrack = "software", paid = true, withDocuments = true) {
  const [captain, mate] = [await account(t, `kapten-${track}@example.com`), await account(t, `anggota-${track}@example.com`)];
  const now = Date.now();
  const teamId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("leagueTeams", { season: leagueSeason, name: `Tim ${track}`, track, code: "K7M2Q9XA", inviteToken: "INVITE23", captainId: captain.id, createdBy: captain.id, createdAt: now, updatedAt: now });
    for (const owner of [captain, mate]) await ctx.db.insert("leagueTeamMembers", { teamId: id, season: leagueSeason, ownerId: owner.id, joinedAt: now });
    if (paid) await ctx.db.insert("leaguePayments", { teamId: id, season: leagueSeason, reference: "TL23456789ABCDEFGHJK", status: "paid", method: "qris", amount: 79000, wave: "regular", startedBy: captain.id, createdAt: now, updatedAt: now, paidAt: now });
    return id;
  });
  if (withDocuments) await documents(t, teamId);
  return { captain, mate, teamId };
}

/** Stored uploads of the team, one per item, as finished uploads leave them: not part of any submission until a save names them. */
async function uploads(t: Test, teamId: Id<"leagueTeams">, captainId: string, fields: string[], sha256?: string) {
  return t.run(async (ctx) => {
    const files = [];
    for (const field of fields) files.push({ field, uploadId: await ctx.db.insert("leagueUploads", {
      teamId, season: leagueSeason, field, format: "pdf", key: `2026-27/K7M2Q9XA/${field}/${crypto.randomUUID()}.pdf`, name: `${field}.pdf`, type: "application/pdf", size: 1234,
      status: "stored", sha256: sha256 ?? Buffer.from(`${field}${Math.random()}`).toString("hex").padEnd(64, "0").slice(0, 64), createdBy: captainId, createdAt: Date.now(), checkedAt: Date.now(),
    }) });
    return files;
  });
}

const at = (iso: string) => vi.setSystemTime(Date.parse(iso));
const softwareLinks = [{ field: "repositori", url: "github.com/tim/proyek" }, { field: "aplikasi", url: "https://tim.example.com" }, { field: "video", url: "https://youtu.be/abc" }];
const softwareFiles = ["proposal", "poster", "orisinalitas"];
const code = (promise: Promise<unknown>) => promise.then(() => "OK", (error) => error.data?.code as string);

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); at("2026-12-22T10:00:00+07:00"); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("Tech League submissions", () => {
  /** The whole form of a team: its category's links and one stored upload per file item. */
  const formOf = async (t: Test, teamId: Id<"leagueTeams">, captainId: string, video = "https://youtu.be/abc") =>
    ({ base: 0, links: [...softwareLinks.slice(0, 2), { field: "video", url: video }], files: await uploads(t, teamId, captainId, softwareFiles), accepted: true });

  it("lets only the captain of a registered team hand in, and tells the others why", async () => {
    const t = setup();
    const unpaid = await team(t, "uiux", false);
    const nothing = { base: 0, links: [], files: [], accepted: true };
    await expect(unpaid.captain.mutation(api.leagueSubmissions.save, nothing)).rejects.toMatchObject({ data: { code: "NOT_REGISTERED", message: expect.stringContaining("menu Pendaftaran") } });
    expect(await unpaid.mate.query(api.leagueSubmissions.current, {})).toMatchObject({ registered: false, captain: false, track: "uiux", draft: null, final: null, changed: false });
    const paid = await team(t);
    expect(await code(paid.mate.mutation(api.leagueSubmissions.save, nothing))).toBe("FORBIDDEN");
    // A team staff imported as paid counts as registered too: it gets as far as being told what is missing.
    await t.run((ctx) => ctx.db.patch(unpaid.teamId, { registration: { paid: true, importedAt: Date.now(), importedBy: "staff" } }));
    expect(await code(unpaid.captain.mutation(api.leagueSubmissions.save, nothing))).toBe("INCOMPLETE");
    expect(await t.query(api.leagueSubmissions.current, {})).toBeNull();
  });

  it("follows the window on the server's clock: from 21 December to 23.59 WIB on 6 January", async () => {
    const t = setup();
    const { captain, teamId } = await team(t);
    const form = await formOf(t, teamId, captain.id);
    at("2026-12-20T23:59:59+07:00");
    await expect(captain.mutation(api.leagueSubmissions.save, form)).rejects.toMatchObject({ data: { code: "CLOSED", message: expect.stringMatching(/dibuka/) } });
    at("2026-12-21T00:00:00+07:00");
    expect(await captain.mutation(api.leagueSubmissions.save, form)).toMatchObject({ version: 1 });
    at("2027-01-06T23:59:59+07:00");
    const last = { ...form, base: 1, links: [...softwareLinks.slice(0, 2), { field: "video", url: "https://youtu.be/akhir" }] };
    expect(await captain.mutation(api.leagueSubmissions.save, last)).toMatchObject({ version: 2 });
    at("2027-01-07T00:00:00+07:00");
    await expect(captain.mutation(api.leagueSubmissions.save, { ...form, base: 2 })).rejects.toMatchObject({ data: { code: "CLOSED", message: expect.stringMatching(/ditutup/) } });
    // A retry of what was handed in before the deadline still answers with its receipt.
    expect(await captain.mutation(api.leagueSubmissions.save, last)).toMatchObject({ version: 2 });
  });

  it("opens early only under staging's switch, and still closes at the deadline", async () => {
    const t = setup();
    const { captain, teamId } = await team(t);
    const form = await formOf(t, teamId, captain.id);
    at("2026-12-06T10:00:00+07:00");
    expect(await code(captain.mutation(api.leagueSubmissions.save, form))).toBe("CLOSED");
    expect((await captain.query(api.leagueSubmissions.current, {}))!.early).toBe(false);
    for (const value of ["1", "TRUE", "yes"]) { vi.stubEnv("LEAGUE_SUBMISSIONS_OPEN", value); expect(await code(captain.mutation(api.leagueSubmissions.save, form))).toBe("CLOSED"); }
    vi.stubEnv("LEAGUE_SUBMISSIONS_OPEN", "true");
    expect(await code(captain.mutation(api.leagueSubmissions.save, form))).toBe("OK");
    expect((await captain.query(api.leagueSubmissions.current, {}))!.early).toBe(true);
    expect((await captain.query(api.league.mine, {}))).toMatchObject({ submissionsOpenEarly: true });
    at("2027-01-07T00:00:00+07:00");
    expect(await code(captain.mutation(api.leagueSubmissions.save, { ...form, base: 1, links: softwareLinks.slice(0, 2) }))).toBe("CLOSED");
  });

  it("closes at staging's close time when one is set, and ignores a value that is not a date-time", async () => {
    const t = setup();
    const { captain, teamId } = await team(t);
    at("2026-12-22T10:00:00+07:00");
    const deadline = Date.parse("2027-01-06T23:59:59.999+07:00");
    const form = await formOf(t, teamId, captain.id);
    for (const value of ["besok", "2026-12-22", "2026-12-22T09:00:00"]) {
      vi.stubEnv("LEAGUE_SUBMISSIONS_CLOSES_AT", value);
      expect(await captain.query(api.league.mine, {})).toMatchObject({ submissionsClosesAt: deadline });
    }
    vi.stubEnv("LEAGUE_SUBMISSIONS_CLOSES_AT", "2026-12-22T09:00:00+07:00");
    expect(await captain.query(api.league.mine, {})).toMatchObject({ submissionsClosesAt: Date.parse("2026-12-22T09:00:00+07:00") });
    const refusal = await captain.mutation(api.leagueSubmissions.save, form).catch((error) => error.data);
    expect(refusal).toEqual({ code: "CLOSED", message: "Pengumpulan karya sudah ditutup pada Selasa, 22 Desember 2026, 09.00 WIB." });
    expect(await code(captain.action(api.leagueUploads.request, { field: "poster", name: "poster.png", type: "image/png", size: 1000 }))).toBe("CLOSED");
    // A later close keeps it open past the moment it would have closed.
    vi.stubEnv("LEAGUE_SUBMISSIONS_CLOSES_AT", "2026-12-22T11:00:00+07:00");
    expect((await captain.mutation(api.leagueSubmissions.save, form)).version).toBe(1);
  });

  it("keeps the category's links as https addresses, drops another category's, and names each one that is wrong", async () => {
    const t = setup();
    const { captain, mate, teamId } = await team(t);
    const form = await formOf(t, teamId, captain.id);
    await expect(captain.mutation(api.leagueSubmissions.save, { ...form, links: [{ field: "repositori", url: "https://bitbucket.org/tim/x" }, { field: "video", url: "tidak ada" }, { field: "aplikasi", url: "tim.example.com" }] }))
      .rejects.toMatchObject({ data: { code: "VALIDATION", fields: { repositori: expect.any(String), video: expect.any(String) } } });
    expect(await captain.query(api.leagueSubmissions.current, {})).toMatchObject({ final: null });
    await captain.mutation(api.leagueSubmissions.save, { ...form, links: [...softwareLinks, { field: "desain", url: "https://figma.com/x" }] });
    expect((await mate.query(api.leagueSubmissions.current, {}))!.final!.links).toEqual([
      { field: "repositori", url: "https://github.com/tim/proyek" }, { field: "aplikasi", url: "https://tim.example.com/" }, { field: "video", url: "https://youtu.be/abc" }]);
  });

  it("waits for every member's registration documents before handing in, uploaded being enough", async () => {
    const t = setup();
    const { captain, mate, teamId } = await team(t, "software", true, false);
    const form = await formOf(t, teamId, captain.id);
    expect(await mate.query(api.leagueSubmissions.current, {})).toMatchObject({ documentsMissing: 6 });
    await expect(captain.mutation(api.leagueSubmissions.save, form)).rejects.toMatchObject({ data: { code: "DOCUMENTS", message: "Dokumen pendaftaran timmu belum lengkap: 6 dokumen belum diunggah. Unggah dulu di menu Dokumen, lalu kumpulkan karya." } });
    await documents(t, teamId, "waiting", ["pelajar", "instagram"]);
    expect(await code(captain.mutation(api.leagueSubmissions.save, form))).toBe("DOCUMENTS");
    // One asked again still counts as uploaded, so a late "Minta ulang" never locks a team out of Karya.
    await documents(t, teamId, "again", ["twibbon"]);
    expect(await captain.query(api.leagueSubmissions.current, {})).toMatchObject({ documentsMissing: 0 });
    expect((await captain.mutation(api.leagueSubmissions.save, form)).version).toBe(1);
  });

  it("calls a team Diterima once it is paid and every member's documents are accepted", async () => {
    const t = setup();
    const { captain, teamId } = await team(t, "software", true, false);
    const unpaid = await team(t, "uiux", false, false);
    await documents(t, teamId, "accepted", ["pelajar", "instagram"]);
    await documents(t, teamId, "waiting", ["twibbon"]);
    await documents(t, unpaid.teamId, "accepted");
    const standing = async (who: typeof captain) => { const { team } = (await who.query(api.league.mine, {})) as { team: { accepted: boolean; documents: { accepted: number; needed: number } } }; return [team.accepted, team.documents.accepted, team.documents.needed]; };
    expect(await standing(captain)).toEqual([false, 4, 6]);
    expect(await standing(unpaid.captain)).toEqual([false, 6, 6]);
    await t.run(async (ctx) => { for (const row of await ctx.db.query("leagueDocuments").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect()) await ctx.db.patch(row._id, { review: "accepted" }); });
    expect(await standing(captain)).toEqual([true, 6, 6]);
    expect(await captain.query(api.league.mine, {})).toMatchObject({ documentsClosesAt: Date.parse("2027-01-04T23:59:59.999+07:00") });
  });

  it("lets UI/UX Design leave only its separate design system link empty", async () => {
    const t = setup();
    const { captain, teamId } = await team(t, "uiux");
    const files = await uploads(t, teamId, captain.id, ["proposal", "riwayat", "poster", "orisinalitas"]);
    expect(await code(captain.mutation(api.leagueSubmissions.save, { base: 0, links: [], files, accepted: true }))).toBe("INCOMPLETE");
    expect(await captain.mutation(api.leagueSubmissions.save, { base: 0, links: [{ field: "desain", url: "https://www.figma.com/design/abc" }], files, accepted: true })).toMatchObject({ version: 1 });
  });

  it("tells Status Tim when the team handed in, and whether it changed its work since", async () => {
    const t = setup();
    const { captain, mate, teamId } = await team(t);
    const works = async () => ((await mate.query(api.league.mine, {})) as { team: { works: unknown } }).team.works;
    expect(await works()).toEqual({ submittedAt: null, changed: false });
    const form = await formOf(t, teamId, captain.id);
    await captain.mutation(api.leagueSubmissions.save, form);
    expect(await works()).toEqual({ submittedAt: Date.parse("2026-12-22T10:00:00+07:00"), changed: false });
    at("2026-12-23T08:00:00+07:00");
    await captain.mutation(api.leagueSubmissions.save, { ...form, base: 1, links: [...softwareLinks.slice(0, 2), { field: "video", url: "https://youtu.be/baru" }] });
    expect(await works()).toEqual({ submittedAt: Date.parse("2026-12-23T08:00:00+07:00"), changed: true });
  });

  it("fills a team's first form from a draft saved before saving became one step, and never writes that table", async () => {
    const t = setup();
    const { captain, mate, teamId } = await team(t);
    const [proposal] = await uploads(t, teamId, captain.id, ["proposal"]);
    await t.run((ctx) => ctx.db.insert("leagueSubmissions", { teamId, season: leagueSeason, revision: 4, links: [{ field: "video", url: "https://youtu.be/lama" }], files: [proposal], updatedAt: 1, updatedBy: captain.id }));
    expect((await mate.query(api.leagueSubmissions.current, {}))!.draft).toMatchObject({ links: [{ field: "video", url: "https://youtu.be/lama" }], files: [{ field: "proposal", name: "proposal.pdf" }] });
    // Staff list only what is handed in.
    vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
    const owner = await account(t, "owner@example.com");
    await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: owner.id, fullName: "Nama owner", campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: Date.now(), memberType: "member", completedAt: Date.now() }));
    expect(await owner.query(api.leagueSubmissions.staffSubmissions, { search: "", track: "all", page: 1, pageSize: 25 })).toMatchObject({ rows: [], all: 0, total: 0 });
    await captain.mutation(api.leagueSubmissions.save, await formOf(t, teamId, captain.id));
    expect(await mate.query(api.leagueSubmissions.current, {})).toMatchObject({ draft: null, final: { version: 1 } });
    expect((await t.run((ctx) => ctx.db.query("leagueSubmissions").collect())).map((row) => row.revision)).toEqual([4]);
  });
});

describe("Tech League submissions, saved whole", () => {
  const message = (promise: Promise<unknown>) => promise.then(() => "OK", (error) => error.data?.message as string);

  it("hands in the whole form in one save, and only for the captain of a registered team inside the window", async () => {
    const t = setup();
    const { captain, mate, teamId } = await team(t);
    const files = await uploads(t, teamId, captain.id, softwareFiles);
    const form = { base: 0, links: softwareLinks, files, accepted: true };
    expect(await code(mate.mutation(api.leagueSubmissions.save, form))).toBe("FORBIDDEN");
    expect(await code(captain.mutation(api.leagueSubmissions.save, { ...form, accepted: false }))).toBe("VALIDATION");
    const receipt = await captain.mutation(api.leagueSubmissions.save, form);
    expect(receipt.receipt).toMatch(receiptPattern);
    const view = await mate.query(api.leagueSubmissions.current, {});
    expect(view?.final).toMatchObject({ receipt: receipt.receipt, links: [{ field: "repositori", url: "https://github.com/tim/proyek" }, { field: "aplikasi", url: "https://tim.example.com/" }, { field: "video", url: "https://youtu.be/abc" }] });
    expect(view?.final?.files.map((file) => file.field)).toEqual(softwareFiles);
    expect(view?.changed).toBe(false);
    // An unpaid team is told to register first, and the window is the server's.
    const other = setup();
    const unpaid = await team(other, "software", false);
    expect(await code(unpaid.captain.mutation(api.leagueSubmissions.save, { ...form, files: [] }))).toBe("NOT_REGISTERED");
    at("2027-01-07T00:00:00+07:00");
    expect(await code(captain.mutation(api.leagueSubmissions.save, { ...form, base: 1, links: [...softwareLinks.slice(0, 2), { field: "video", url: "https://youtu.be/lain" }] }))).toBe("CLOSED");
  });

  it("refuses a save that would leave the submission incomplete, naming the item, and keeps what was handed in", async () => {
    const t = setup();
    const { captain, teamId } = await team(t);
    const files = await uploads(t, teamId, captain.id, softwareFiles);
    await captain.mutation(api.leagueSubmissions.save, { base: 0, links: softwareLinks, files, accepted: true });
    const before = await captain.query(api.leagueSubmissions.current, {});
    expect(await message(captain.mutation(api.leagueSubmissions.save, { base: 1, links: softwareLinks, files: files.filter((file) => file.field !== "poster"), accepted: true }))).toBe("Belum lengkap: Poster karya.");
    expect(await message(captain.mutation(api.leagueSubmissions.save, { base: 1, links: softwareLinks.slice(0, 2), files, accepted: true }))).toBe("Belum lengkap: Tautan video demonstrasi.");
    const bad = captain.mutation(api.leagueSubmissions.save, { base: 1, links: [...softwareLinks.slice(0, 2), { field: "video", url: "bukan tautan" }], files, accepted: true });
    await expect(bad).rejects.toMatchObject({ data: { code: "VALIDATION", fields: { video: expect.any(String) } } });
    // The same file in two items, by its hash.
    const twin = await uploads(t, teamId, captain.id, ["proposal", "orisinalitas"], "a".repeat(64));
    expect(await code(captain.mutation(api.leagueSubmissions.save, { base: 1, links: softwareLinks, files: [...twin, files[1]], accepted: true }))).toBe("DUPLICATE");
    expect(await captain.query(api.leagueSubmissions.current, {})).toEqual(before);
  });

  it("takes only the team's own stored upload for the item it was uploaded to", async () => {
    const t = setup();
    const { captain, teamId } = await team(t);
    const files = await uploads(t, teamId, captain.id, softwareFiles);
    const swapped = [{ field: "proposal", uploadId: files[1].uploadId }, files[1], files[2]];
    expect(await message(captain.mutation(api.leagueSubmissions.save, { base: 0, links: softwareLinks, files: swapped, accepted: true }))).toBe("Berkas Proposal Teknis tidak ditemukan. Unggah ulang berkasnya.");
    const pending = await t.run(async (ctx) => { await ctx.db.patch(files[0].uploadId, { status: "pending" }); return files; });
    expect(await code(captain.mutation(api.leagueSubmissions.save, { base: 0, links: softwareLinks, files: pending, accepted: true }))).toBe("VALIDATION");
    const elsewhere = await t.run(async (ctx) => {
      const id = await ctx.db.insert("leagueTeams", { season: leagueSeason, name: "Tim Lain", track: "software", code: "P4R8T2WB", inviteToken: "INVITE24", captainId: "x", createdBy: "x", createdAt: 1, updatedAt: 1 });
      await ctx.db.patch(files[0].uploadId, { status: "stored", teamId: id });
      return files;
    });
    expect(await code(captain.mutation(api.leagueSubmissions.save, { base: 0, links: softwareLinks, files: elsewhere, accepted: true }))).toBe("VALIDATION");
  });

  it("replaces the submission on a later save, records each one for staff, and says only that it changed", async () => {
    const t = setup();
    const { captain, mate, teamId } = await team(t);
    const files = await uploads(t, teamId, captain.id, softwareFiles);
    const first = await captain.mutation(api.leagueSubmissions.save, { base: 0, links: softwareLinks, files, accepted: true });
    at("2026-12-23T09:00:00+07:00");
    const [poster] = await uploads(t, teamId, captain.id, ["poster"]);
    const edited = { base: 1, links: softwareLinks, files: [files[0], poster, files[2]], accepted: true };
    const second = await captain.mutation(api.leagueSubmissions.save, edited);
    expect(second.receipt).not.toBe(first.receipt);
    const view = await mate.query(api.leagueSubmissions.current, {});
    expect(view).toMatchObject({ changed: true, final: { receipt: second.receipt, submittedAt: Date.parse("2026-12-23T09:00:00+07:00") } });
    expect(view?.final?.files.find((file) => file.field === "poster")?.uploadId).toBe(poster.uploadId);
    // A retry of the same save returns the receipt already given and writes nothing, also after the deadline.
    expect(await captain.mutation(api.leagueSubmissions.save, edited)).toEqual(second);
    at("2027-01-07T00:00:00+07:00");
    expect(await captain.mutation(api.leagueSubmissions.save, edited)).toEqual(second);
    expect(await t.run((ctx) => ctx.db.query("leagueSubmissionVersions").collect())).toHaveLength(2);
    expect((await t.run((ctx) => ctx.db.get(teamId)))?.submittedAt).toBe(Date.parse("2026-12-23T09:00:00+07:00"));
  });

  it("refuses a save from a form opened on an older submission", async () => {
    const t = setup();
    const { captain, teamId } = await team(t);
    const files = await uploads(t, teamId, captain.id, softwareFiles);
    await captain.mutation(api.leagueSubmissions.save, { base: 0, links: softwareLinks, files, accepted: true });
    const other = [...softwareLinks.slice(0, 2), { field: "video", url: "https://youtu.be/kedua" }];
    await captain.mutation(api.leagueSubmissions.save, { base: 1, links: other, files, accepted: true });
    const stale = captain.mutation(api.leagueSubmissions.save, { base: 1, links: [...softwareLinks.slice(0, 2), { field: "video", url: "https://youtu.be/ketiga" }], files, accepted: true });
    await expect(stale).rejects.toMatchObject({ data: { code: "CONFLICT", message: "Karya timmu diubah dari perangkat lain; muat ulang halaman ini, lalu ubah lagi." } });
    expect((await captain.query(api.leagueSubmissions.current, {}))?.final?.links[2].url).toBe("https://youtu.be/kedua");
  });

  it("waits for the registration documents, limits saves per hour, and stops a withdrawn team", async () => {
    const t = setup();
    const { captain, teamId } = await team(t, "software", true, false);
    const files = await uploads(t, teamId, captain.id, softwareFiles);
    const form = (base: number, n: number) => ({ base, links: [...softwareLinks.slice(0, 2), { field: "video", url: `https://youtu.be/v${n}` }], files, accepted: true });
    expect(await code(captain.mutation(api.leagueSubmissions.save, form(0, 0)))).toBe("DOCUMENTS");
    await documents(t, teamId);
    for (let n = 0; n < submissionLimits.submitsPerHour; n += 1) await captain.mutation(api.leagueSubmissions.save, form(n, n));
    expect(await code(captain.mutation(api.leagueSubmissions.save, form(submissionLimits.submitsPerHour, 99)))).toBe("RATE_LIMITED");
    await t.run((ctx) => ctx.db.patch(teamId, { withdrawnAt: Date.now() }));
    expect(await code(captain.mutation(api.leagueSubmissions.save, form(submissionLimits.submitsPerHour, 100)))).toBe("WITHDRAWN");
  });

  it("shows staff the current submission and the earlier saves behind it", async () => {
    const t = setup();
    const { captain, teamId } = await team(t);
    const files = await uploads(t, teamId, captain.id, softwareFiles);
    const first = await captain.mutation(api.leagueSubmissions.save, { base: 0, links: softwareLinks, files, accepted: true });
    const second = await captain.mutation(api.leagueSubmissions.save, { base: 1, links: [...softwareLinks.slice(0, 2), { field: "video", url: "https://youtu.be/baru" }], files, accepted: true });
    vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
    const staff = await account(t, "owner@example.com");
    await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: staff.id, fullName: "Nama owner", campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: Date.now(), memberType: "member", completedAt: Date.now() }));
    const { rows } = await staff.query(api.leagueSubmissions.staffSubmissions, { search: "", track: "all", page: 1, pageSize: 25 });
    expect(rows[0]).toMatchObject({ name: "Tim software", code: "K7M2Q9XA", final: { receipt: second.receipt }, history: [{ receipt: first.receipt, links: expect.arrayContaining([{ field: "video", url: "https://youtu.be/abc" }]) }] });
  });

  it("gives staff a page of the teams that handed in, latest first, by track and by name or code (#787)", async () => {
    const t = setup();
    vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
    const staff = await account(t, "owner@example.com");
    const member = await account(t, "member@example.com");
    const now = Date.now();
    await t.run(async (ctx) => {
      for (const [owner, fullName] of [[staff, "Nama owner"], [member, "Nama member"]] as const) {
        await ctx.db.insert("memberProfiles", { ownerId: owner.id, fullName, campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: now, memberType: "member", completedAt: now });
      }
      // Hours after now each team last saved; Tim Fajar has handed in nothing.
      const teams = [["Tim Hujan", "HUJAN234", "software", 3], ["Tim Pelangi", "PELANGI2", "uiux", 1], ["Tim Senja", "SENJA234", "software", 2], ["Tim Fajar", "FAJAR234", "software", null]] as const;
      for (const [name, code, track, hours] of teams) {
        const teamId = await ctx.db.insert("leagueTeams", { season: leagueSeason, name, track, code, inviteToken: `I${code}`, captainId: staff.id, createdBy: staff.id, createdAt: now, updatedAt: now });
        if (hours === null) continue;
        const submittedAt = now + hours * 3_600_000;
        for (const version of [1, 2]) await ctx.db.insert("leagueSubmissionVersions", { teamId, season: leagueSeason, track, version, draftRevision: 0, receipt: `KR${version}${code}`, links: [], files: [], submittedAt: submittedAt - (2 - version), submittedBy: staff.id, guidebookAccepted: true });
        await ctx.db.patch(teamId, { submittedAt });
      }
    });
    const list = { search: "", track: "all", page: 1, pageSize: 2 };
    const page = (args: Partial<typeof list>) => staff.query(api.leagueSubmissions.staffSubmissions, { ...list, ...args });
    const names = (result: { rows: { name: string }[] }) => result.rows.map((row) => row.name);
    const first = await page({});
    expect(first).toMatchObject({ all: 3, total: 3, page: 1, pageSize: 2, pageCount: 2 });
    expect(names(first)).toEqual(["Tim Hujan", "Tim Senja"]);
    expect(first.rows[0]).toMatchObject({ code: "HUJAN234", final: { receipt: "KR2HUJAN234", submittedBy: "Nama owner" }, history: [{ receipt: "KR1HUJAN234" }] });
    expect(names(await page({ page: 2 }))).toEqual(["Tim Pelangi"]);
    const saved = [...first.rows, ...(await page({ page: 2 })).rows];
    await t.run((ctx) => ctx.db.patch(saved[0]._id, { submittedAt: undefined }));
    // @ts-expect-error Old clients read every versioned team, with at, even without the team's stamp.
    expect(await staff.query(api.leagueSubmissions.staffSubmissions, {})).toEqual(saved.map((row) => ({ ...row, at: row.final.submittedAt })));
    await t.run((ctx) => ctx.db.patch(saved[0]._id, { submittedAt: saved[0].final.submittedAt }));
    // A page past the end comes back as the last one, and a page size outside 1–100 is kept inside it.
    expect(await page({ page: 9 })).toMatchObject({ page: 2, pageCount: 2, rows: [{ name: "Tim Pelangi" }] });
    expect(await page({ pageSize: 500 })).toMatchObject({ pageSize: 100, pageCount: 1 });
    // The track and the search narrow the list before the page is cut; `all` still counts every team that handed in.
    expect(await page({ track: "software", page: 2 })).toMatchObject({ all: 3, total: 2, page: 1, pageCount: 1, rows: [{ name: "Tim Hujan" }, { name: "Tim Senja" }] });
    expect(names(await page({ search: "senja2" }))).toEqual(["Tim Senja"]);
    expect(names(await page({ search: "pelangi" }))).toEqual(["Tim Pelangi"]);
    expect(await page({ track: "uiux", search: "hujan" })).toMatchObject({ all: 3, total: 0, rows: [], page: 1, pageCount: 1 });
    // A member without "Lihat Tech League" is refused.
    expect(await code(member.query(api.leagueSubmissions.staffSubmissions, list))).toBe("FORBIDDEN");
  });
});
