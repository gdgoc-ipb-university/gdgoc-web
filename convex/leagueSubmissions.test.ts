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

/** Puts stored uploads in the team's draft, as a finished upload does. */
async function attach(t: Test, teamId: Id<"leagueTeams">, captainId: string, fields: string[], sha256?: string) {
  await t.run(async (ctx) => {
    const draft = await ctx.db.query("leagueSubmissions").withIndex("by_team", (q) => q.eq("teamId", teamId)).unique();
    const files = [...(draft?.files ?? [])];
    for (const field of fields) {
      const uploadId = await ctx.db.insert("leagueUploads", {
        teamId, season: leagueSeason, field, format: "pdf", key: `2026-27/K7M2Q9XA/${field}/x.pdf`, name: `${field}.pdf`, type: "application/pdf", size: 1234,
        status: "stored", sha256: sha256 ?? Buffer.from(field).toString("hex").padEnd(64, "0"), createdBy: captainId, createdAt: Date.now(), checkedAt: Date.now(),
      });
      files.splice(0, files.length, ...files.filter((item) => item.field !== field), { field, uploadId });
    }
    const row = { files, revision: (draft?.revision ?? 0) + 1, updatedAt: Date.now(), updatedBy: captainId };
    if (draft) await ctx.db.patch(draft._id, row);
    else await ctx.db.insert("leagueSubmissions", { teamId, season: leagueSeason, links: [], ...row });
  });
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
  it("lets only the captain of a registered team save, and tells the others why", async () => {
    const t = setup();
    const unpaid = await team(t, "uiux", false);
    await expect(unpaid.captain.mutation(api.leagueSubmissions.saveDraft, { links: [] })).rejects.toMatchObject({ data: { code: "NOT_REGISTERED", message: expect.stringContaining("menu Pendaftaran") } });
    expect(await unpaid.mate.query(api.leagueSubmissions.current, {})).toMatchObject({ registered: false, captain: false, track: "uiux", draft: null, final: null });
    const paid = await team(t);
    expect(await code(paid.mate.mutation(api.leagueSubmissions.saveDraft, { links: softwareLinks }))).toBe("FORBIDDEN");
    expect(await code(paid.mate.mutation(api.leagueSubmissions.submit, { revision: 1, accepted: true }))).toBe("FORBIDDEN");
    expect(await paid.captain.mutation(api.leagueSubmissions.saveDraft, { links: softwareLinks })).toBe(1);
    // A team staff imported as paid counts as registered too.
    await t.run((ctx) => ctx.db.patch(unpaid.teamId, { registration: { paid: true, importedAt: Date.now(), importedBy: "staff" } }));
    expect(await unpaid.captain.mutation(api.leagueSubmissions.saveDraft, { links: [{ field: "desain", url: "figma.com/file/x" }] })).toBe(1);
    expect(await t.query(api.leagueSubmissions.current, {})).toBeNull();
  });

  it("follows the window on the server's clock: from 21 December to 23.59 WIB on 6 January", async () => {
    const t = setup();
    const { captain, teamId } = await team(t);
    const save = (url: string) => code(captain.mutation(api.leagueSubmissions.saveDraft, { links: [{ field: "aplikasi", url }] }));
    at("2026-12-20T23:59:59+07:00");
    await expect(captain.mutation(api.leagueSubmissions.saveDraft, { links: [] })).rejects.toMatchObject({ data: { code: "CLOSED", message: expect.stringMatching(/dibuka/) } });
    at("2026-12-21T00:00:00+07:00");
    expect(await save("https://a.example.com")).toBe("OK");
    await attach(t, teamId, captain.id, softwareFiles);
    await captain.mutation(api.leagueSubmissions.saveDraft, { links: softwareLinks });
    const revision = (await captain.query(api.leagueSubmissions.current, {}))!.draft!.revision;
    at("2027-01-06T23:59:59+07:00");
    expect(await captain.mutation(api.leagueSubmissions.submit, { revision, accepted: true })).toMatchObject({ version: 1 });
    expect(await save("https://b.example.com")).toBe("OK");
    at("2027-01-07T00:00:00+07:00");
    await expect(captain.mutation(api.leagueSubmissions.saveDraft, { links: softwareLinks })).rejects.toMatchObject({ data: { code: "CLOSED", message: expect.stringMatching(/ditutup/) } });
    expect(await code(captain.mutation(api.leagueSubmissions.submit, { revision: revision + 1, accepted: true }))).toBe("CLOSED");
    // A retry of what was handed in before the deadline still answers with its receipt.
    expect(await captain.mutation(api.leagueSubmissions.submit, { revision, accepted: true })).toMatchObject({ version: 1 });
  });

  it("opens early only under staging's switch, and still closes at the deadline", async () => {
    const t = setup();
    const { captain } = await team(t);
    at("2026-12-06T10:00:00+07:00");
    expect(await code(captain.mutation(api.leagueSubmissions.saveDraft, { links: softwareLinks }))).toBe("CLOSED");
    expect((await captain.query(api.leagueSubmissions.current, {}))!.early).toBe(false);
    for (const value of ["1", "TRUE", "yes"]) { vi.stubEnv("LEAGUE_SUBMISSIONS_OPEN", value); expect(await code(captain.mutation(api.leagueSubmissions.saveDraft, { links: softwareLinks }))).toBe("CLOSED"); }
    vi.stubEnv("LEAGUE_SUBMISSIONS_OPEN", "true");
    expect(await code(captain.mutation(api.leagueSubmissions.saveDraft, { links: softwareLinks }))).toBe("OK");
    expect((await captain.query(api.leagueSubmissions.current, {}))!.early).toBe(true);
    expect((await captain.query(api.league.mine, {}))).toMatchObject({ submissionsOpenEarly: true });
    at("2027-01-07T00:00:00+07:00");
    expect(await code(captain.mutation(api.leagueSubmissions.saveDraft, { links: [] }))).toBe("CLOSED");
  });

  it("closes at staging's close time when one is set, and ignores a value that is not a date-time", async () => {
    const t = setup();
    const { captain, teamId } = await team(t);
    at("2026-12-22T10:00:00+07:00");
    const deadline = Date.parse("2027-01-06T23:59:59.999+07:00");
    for (const value of ["besok", "2026-12-22", "2026-12-22T09:00:00"]) {
      vi.stubEnv("LEAGUE_SUBMISSIONS_CLOSES_AT", value);
      expect(await code(captain.mutation(api.leagueSubmissions.saveDraft, { links: softwareLinks }))).toBe("OK");
      expect(await captain.query(api.league.mine, {})).toMatchObject({ submissionsClosesAt: deadline });
    }
    await attach(t, teamId, captain.id, softwareFiles);
    const { draft } = (await captain.query(api.leagueSubmissions.current, {}))!;
    vi.stubEnv("LEAGUE_SUBMISSIONS_CLOSES_AT", "2026-12-22T09:00:00+07:00");
    expect(await captain.query(api.league.mine, {})).toMatchObject({ submissionsClosesAt: Date.parse("2026-12-22T09:00:00+07:00") });
    const refusal = await captain.mutation(api.leagueSubmissions.submit, { revision: draft!.revision, accepted: true }).catch((error) => error.data);
    expect(refusal).toEqual({ code: "CLOSED", message: "Pengumpulan karya sudah ditutup pada Selasa, 22 Desember 2026, 09.00 WIB." });
    expect(await code(captain.mutation(api.leagueSubmissions.saveDraft, { links: [] }))).toBe("CLOSED");
    expect(await code(captain.mutation(api.leagueUploads.remove, { field: "poster" }))).toBe("CLOSED");
    expect(await code(captain.action(api.leagueUploads.request, { field: "poster", name: "poster.png", type: "image/png", size: 1000 }))).toBe("CLOSED");
    // A later close keeps it open past the moment it would have closed.
    vi.stubEnv("LEAGUE_SUBMISSIONS_CLOSES_AT", "2026-12-22T11:00:00+07:00");
    expect((await captain.mutation(api.leagueSubmissions.submit, { revision: draft!.revision, accepted: true })).version).toBe(1);
  });

  it("saves the category's links as https addresses, and names each one that is wrong", async () => {
    const t = setup();
    const { captain, mate } = await team(t);
    await expect(captain.mutation(api.leagueSubmissions.saveDraft, { links: [{ field: "repositori", url: "https://bitbucket.org/tim/x" }, { field: "video", url: "tidak ada" }, { field: "aplikasi", url: "tim.example.com" }] }))
      .rejects.toMatchObject({ data: { code: "VALIDATION", fields: { repositori: expect.any(String), video: expect.any(String) } } });
    expect(await captain.query(api.leagueSubmissions.current, {})).toMatchObject({ draft: null });
    // Items of another category are dropped; an empty address clears the item.
    expect(await captain.mutation(api.leagueSubmissions.saveDraft, { links: [...softwareLinks, { field: "desain", url: "https://figma.com/x" }] })).toBe(1);
    expect((await mate.query(api.leagueSubmissions.current, {}))!.draft).toMatchObject({ revision: 1, files: [], links: [
      { field: "repositori", url: "https://github.com/tim/proyek" }, { field: "aplikasi", url: "https://tim.example.com/" }, { field: "video", url: "https://youtu.be/abc" }] });
    expect(await captain.mutation(api.leagueSubmissions.saveDraft, { links: softwareLinks })).toBe(1);
    expect(await captain.mutation(api.leagueSubmissions.saveDraft, { links: softwareLinks.slice(0, 2) })).toBe(2);
    expect((await mate.query(api.leagueSubmissions.current, {}))!.draft!.links.map((item) => item.field)).toEqual(["repositori", "aplikasi"]);
  });

  it("hands in a complete draft once per revision, and keeps every version", async () => {
    const t = setup();
    const { captain, mate, teamId } = await team(t);
    expect(await code(captain.mutation(api.leagueSubmissions.submit, { revision: 0, accepted: true }))).toBe("INCOMPLETE");
    await captain.mutation(api.leagueSubmissions.saveDraft, { links: softwareLinks });
    await attach(t, teamId, captain.id, ["proposal"]);
    expect(await code(captain.mutation(api.leagueSubmissions.submit, { revision: 2, accepted: true }))).toBe("INCOMPLETE");
    await attach(t, teamId, captain.id, ["poster", "orisinalitas"]);
    expect(await code(captain.mutation(api.leagueSubmissions.submit, { revision: 2, accepted: true }))).toBe("CONFLICT");
    expect(await code(captain.mutation(api.leagueSubmissions.submit, { revision: 3, accepted: false }))).toBe("VALIDATION");
    const first = await captain.mutation(api.leagueSubmissions.submit, { revision: 3, accepted: true });
    expect(first).toMatchObject({ version: 1, receipt: expect.stringMatching(receiptPattern), submittedAt: Date.now() });
    // A double tap or a retry after a lost answer: the same version, nothing new written.
    at("2026-12-22T10:05:00+07:00");
    expect(await captain.mutation(api.leagueSubmissions.submit, { revision: 3, accepted: true })).toEqual(first);
    expect(await t.run((ctx) => ctx.db.query("leagueSubmissionVersions").collect())).toHaveLength(1);
    expect((await t.run((ctx) => ctx.db.get(teamId)))!.submittedAt).toBe(first.submittedAt);
    // Every member sees what was handed in, with each file's name, size and hash, and never the team code.
    const seen = (await mate.query(api.leagueSubmissions.current, {}))!;
    expect(seen).toMatchObject({ versions: 1, final: { version: 1, receipt: first.receipt, submittedBy: "Nama kapten-software", draftRevision: 3, links: [{ field: "repositori" }, { field: "aplikasi" }, { field: "video" }] } });
    expect(seen.final!.files.map((file) => [file.field, file.name, file.size, file.sha256])).toEqual(softwareFiles.map((field) => [field, `${field}.pdf`, 1234, Buffer.from(field).toString("hex").padEnd(64, "0")]));
    expect(JSON.stringify(seen)).not.toContain("K7M2Q9XA");
    // The team replaces its work before the deadline: a new version, the old one kept, the latest shown.
    await captain.mutation(api.leagueSubmissions.saveDraft, { links: [...softwareLinks.slice(0, 2), { field: "video", url: "https://youtu.be/baru" }] });
    const second = await captain.mutation(api.leagueSubmissions.submit, { revision: 4, accepted: true });
    expect(second).toMatchObject({ version: 2 });
    expect(second.receipt).not.toBe(first.receipt);
    expect(await mate.query(api.leagueSubmissions.current, {})).toMatchObject({ versions: 2, final: { version: 2, links: expect.arrayContaining([{ field: "video", url: "https://youtu.be/baru" }]) } });
    const kept = await t.run((ctx) => ctx.db.query("leagueSubmissionVersions").collect());
    expect(kept.map((row) => [row.version, row.draftRevision, row.track, row.links.find((item) => item.field === "video")?.url]))
      .toEqual([[1, 3, "software", "https://youtu.be/abc"], [2, 4, "software", "https://youtu.be/baru"]]);
  });

  it("refuses to hand in while two items hold the very same file, naming both", async () => {
    const t = setup();
    const { captain, teamId } = await team(t, "business");
    await attach(t, teamId, captain.id, ["keuangan", "poster"]);
    await attach(t, teamId, captain.id, ["proposal", "bmc", "orisinalitas"], "cd".repeat(32));
    const { draft } = (await captain.query(api.leagueSubmissions.current, {}))!;
    const refusal = await captain.mutation(api.leagueSubmissions.submit, { revision: draft!.revision, accepted: true }).catch((error) => error.data);
    expect(refusal).toEqual({ code: "DUPLICATE", message: "Proposal, Business Model Canvas, dan Surat Pernyataan Orisinalitas berisi berkas yang sama persis. Unggah berkas yang benar untuk tiap butir, lalu kumpulkan." });
    // Once each item has its own file, the same draft goes in.
    await attach(t, teamId, captain.id, ["bmc"]);
    await attach(t, teamId, captain.id, ["orisinalitas"]);
    const fixed = (await captain.query(api.leagueSubmissions.current, {}))!.draft!;
    expect((await captain.mutation(api.leagueSubmissions.submit, { revision: fixed.revision, accepted: true })).version).toBe(1);
  });

  it("waits for every member's registration documents before handing in, uploaded being enough", async () => {
    const t = setup();
    const { captain, mate, teamId } = await team(t, "software", true, false);
    await captain.mutation(api.leagueSubmissions.saveDraft, { links: softwareLinks });
    await attach(t, teamId, captain.id, softwareFiles);
    const submit = async () => captain.mutation(api.leagueSubmissions.submit, { revision: (await captain.query(api.leagueSubmissions.current, {}))!.draft!.revision, accepted: true });
    expect(await mate.query(api.leagueSubmissions.current, {})).toMatchObject({ documentsMissing: 6 });
    await expect(submit()).rejects.toMatchObject({ data: { code: "DOCUMENTS", message: "Dokumen pendaftaran timmu belum lengkap: 6 dokumen belum diunggah. Unggah dulu di menu Dokumen, lalu kumpulkan karya." } });
    await documents(t, teamId, "waiting", ["pelajar", "instagram"]);
    expect(await code(submit())).toBe("DOCUMENTS");
    // One asked again still counts as uploaded, so a late "Minta ulang" never locks a team out of Karya.
    await documents(t, teamId, "again", ["twibbon"]);
    expect(await captain.query(api.leagueSubmissions.current, {})).toMatchObject({ documentsMissing: 0 });
    expect((await submit()).version).toBe(1);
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

  it("compares a draft with the latest version by content, and sets it back on request", async () => {
    const t = setup();
    const { captain, mate, teamId } = await team(t);
    await documents(t, teamId);
    await attach(t, teamId, captain.id, ["proposal", "poster", "orisinalitas"]);
    const links = [{ field: "repositori", url: "github.com/tim/karya" }, { field: "aplikasi", url: "https://karya.example.com" }, { field: "video", url: "https://youtu.be/abc" }];
    const revision = await captain.mutation(api.leagueSubmissions.saveDraft, { links });
    const first = await captain.mutation(api.leagueSubmissions.submit, { revision, accepted: true });
    expect(await mate.query(api.leagueSubmissions.current, {})).toMatchObject({ unsent: false, versions: 1 });
    // Status Tim's Karya step reads the same from `league.mine`.
    const mine = await mate.query(api.league.mine, {});
    expect(mine.eligible && mine.team?.works).toMatchObject({ draft: true, version: 1, submittedAt: expect.any(Number) });
    // The same file uploaded again is a newer revision with the same content: no change, and no new version.
    await attach(t, teamId, captain.id, ["poster"]);
    const again = (await captain.query(api.leagueSubmissions.current, {}))!;
    expect(again.draft!.revision).toBeGreaterThan(revision);
    expect(again.unsent).toBe(false);
    expect(await captain.mutation(api.leagueSubmissions.submit, { revision: again.draft!.revision, accepted: true })).toEqual(first);
    // Taking a file out and changing a link are changes, for the team and for staff.
    await captain.mutation(api.leagueUploads.remove, { field: "proposal" });
    await captain.mutation(api.leagueSubmissions.saveDraft, { links: [...links.slice(0, 2), { field: "video", url: "https://youtu.be/xyz" }] });
    const changed = (await mate.query(api.leagueSubmissions.current, {}))!;
    expect(changed.unsent).toBe(true);
    expect(changed.draft!.files.map((file) => file.field)).not.toContain("proposal");
    // Only the captain sets the draft back; it then lists the version's files and links again.
    expect(await code(mate.mutation(api.leagueSubmissions.restore, {}))).toBe("FORBIDDEN");
    await captain.mutation(api.leagueSubmissions.restore, {});
    const restored = (await captain.query(api.leagueSubmissions.current, {}))!;
    expect(restored.unsent).toBe(false);
    expect(restored.draft!.files.map((file) => file.field).sort()).toEqual(["orisinalitas", "poster", "proposal"]);
    expect(restored.draft!.links.find((link) => link.field === "video")?.url).toBe("https://youtu.be/abc");
    expect(restored.versions).toBe(1);
    // Nothing to set back to before the first version, and not after the deadline.
    at("2027-01-07T00:00:00+07:00");
    expect(await code(captain.mutation(api.leagueSubmissions.restore, {}))).toBe("CLOSED");
  });

  it("lets UI/UX Design leave only its separate design system link empty", async () => {
    const t = setup();
    const { captain, teamId } = await team(t, "uiux");
    await attach(t, teamId, captain.id, ["proposal", "riwayat", "poster", "orisinalitas"]);
    expect(await code(captain.mutation(api.leagueSubmissions.submit, { revision: 1, accepted: true }))).toBe("INCOMPLETE");
    await captain.mutation(api.leagueSubmissions.saveDraft, { links: [{ field: "desain", url: "https://www.figma.com/design/abc" }] });
    expect(await captain.mutation(api.leagueSubmissions.submit, { revision: 2, accepted: true })).toMatchObject({ version: 1 });
  });

  it("limits how often a team hands in within an hour", async () => {
    const t = setup();
    const { captain, teamId } = await team(t, "business");
    await attach(t, teamId, captain.id, ["proposal", "bmc", "keuangan", "poster"]);
    let revision = 1;
    for (let round = 0; round < submissionLimits.submitsPerHour; round++) {
      await attach(t, teamId, captain.id, ["orisinalitas"], `${round}`.padEnd(64, "a"));
      expect(await captain.mutation(api.leagueSubmissions.submit, { revision: ++revision, accepted: true })).toMatchObject({ version: round + 1 });
    }
    await attach(t, teamId, captain.id, ["orisinalitas"], "f".repeat(64));
    expect(await code(captain.mutation(api.leagueSubmissions.submit, { revision: ++revision, accepted: true }))).toBe("RATE_LIMITED");
    at("2026-12-22T11:00:01+07:00");
    expect(await captain.mutation(api.leagueSubmissions.submit, { revision, accepted: true })).toMatchObject({ version: submissionLimits.submitsPerHour + 1 });
  });

  it("shows staff each team's draft and latest version", async () => {
    const t = setup();
    const { captain, teamId } = await team(t);
    await team(t, "business");
    vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
    const owner = await account(t, "owner@example.com");
    await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: owner.id, fullName: "Nama owner", campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 1, updatedAt: Date.now(), memberType: "member", completedAt: Date.now() }));
    // A team that has saved nothing is not listed.
    expect(await owner.query(api.leagueSubmissions.staffSubmissions, {})).toEqual([]);
    await captain.mutation(api.leagueSubmissions.saveDraft, { links: softwareLinks });
    await attach(t, teamId, captain.id, softwareFiles);
    const [draft] = await owner.query(api.leagueSubmissions.staffSubmissions, {});
    expect(draft).toMatchObject({ name: "Tim software", code: "K7M2Q9XA", final: null, versions: 0, draftChanged: false, draft: { revision: 2 } });
    at("2026-12-23T08:00:00+07:00");
    await captain.mutation(api.leagueSubmissions.submit, { revision: 2, accepted: true });
    const [handed, ...rest] = await owner.query(api.leagueSubmissions.staffSubmissions, {});
    expect(rest).toEqual([]);
    expect(handed).toMatchObject({ versions: 1, draftChanged: false, at: Date.parse("2026-12-23T08:00:00+07:00"), final: { version: 1, submittedBy: "Nama kapten-software", links: [{ field: "repositori", url: "https://github.com/tim/proyek" }, {}, {}] } });
    expect(handed.final!.files.map((file) => file.name)).toEqual(["proposal.pdf", "poster.pdf", "orisinalitas.pdf"]);
    // The captain changes a link after handing in: staff see the draft has moved on.
    await captain.mutation(api.leagueSubmissions.saveDraft, { links: [{ field: "repositori", url: "gitlab.com/tim/proyek" }, ...softwareLinks.slice(1)] });
    expect((await owner.query(api.leagueSubmissions.staffSubmissions, {}))[0]).toMatchObject({ versions: 1, draftChanged: true, final: { links: [{ url: "https://github.com/tim/proyek" }, {}, {}] } });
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
    const rows = await staff.query(api.leagueSubmissions.staffSubmissions, {});
    expect(rows[0]).toMatchObject({ versions: 2, final: { receipt: second.receipt }, history: [{ receipt: first.receipt, links: expect.arrayContaining([{ field: "video", url: "https://youtu.be/abc" }]) }] });
  });
});
