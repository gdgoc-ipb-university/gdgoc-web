/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { giveRole, withSeededRoles } from "./roles.testing";
import { fromJakartaInput, toJakartaInput, type SubmissionFilter } from "../src/lib/assignment";

const modules = import.meta.glob("./**/*.ts");
const page = { numItems: 20, cursor: null };
// Every submission on one page, for tests that read them all.
const everySubmission = { search: "", review: "all", page: 1, pageSize: 100 } as const;
// Everyone who has not submitted on one page, for tests that read them all.
const everyMissing = { page: 1, pageSize: 100 };
const hour = 3600000;
const values = (dueAt = Date.now() + 48 * hour) => ({ title: "Bangun landing page", description: "Buat landing page responsif untuk komunitas.", dueAt: toJakartaInput(dueAt) });

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return withSeededRoles(t); }
async function account(t: ReturnType<typeof setup>, email: string) {
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name: email.split("@")[0], email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const session = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 7 * 24 * hour, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  await t.run((ctx) => ctx.db.insert("memberProfiles", {
    ownerId: user._id, fullName: `Nama ${email.split("@")[0]}`, campus: "IPB University", studyProgram: "Ilmu Komputer",
    nextStep: 4, revision: 4, updatedAt: Date.now(), completedAt: Date.now(), memberType: "member",
  }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}
async function upload(t: ReturnType<typeof setup>, type = "application/pdf", bytes = 2048) {
  return t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })));
}
async function attach(member: Awaited<ReturnType<typeof account>>, t: ReturnType<typeof setup>, assignmentId: Id<"assignments">, name = "laporan.pdf", type = "application/pdf", bytes = 2048) {
  const result = await member.mutation(api.assignments.attachFile, { assignmentId, storageId: await upload(t, type, bytes), name });
  if ("error" in result) throw new Error(result.error);
  return result.fileId;
}
async function world() {
  const t = setup();
  const owner = await account(t, "owner@example.com");
  const member = await account(t, "member@example.com");
  const other = await account(t, "other@example.com");
  return { t, owner, member, other };
}
beforeEach(() => vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com"));
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("assignment management", () => {
  it("lets only admins create, edit, and publish; members never see drafts", async () => {
    const { owner, member } = await world();
    await expect(member.mutation(api.assignments.create, { values: values(), publish: true })).rejects.toThrow("hanya untuk pemegang izin");
    await expect(owner.mutation(api.assignments.create, { values: { ...values(), title: " " }, publish: true })).rejects.toThrow("Lengkapi");
    const id = await owner.mutation(api.assignments.create, { values: values(), publish: false });
    expect(await member.query(api.assignments.list)).toEqual([]);
    expect(await member.query(api.assignments.get, { id })).toBeNull();
    expect(await member.query(api.assignments.get, { id: "not-an-id" })).toBeNull();

    await owner.mutation(api.assignments.update, { id, revision: 0, values: { ...values(), title: "Landing page komunitas" } });
    await expect(owner.mutation(api.assignments.update, { id, revision: 0, values: { ...values(), title: "Versi lama" } })).rejects.toThrow("berubah");
    await owner.mutation(api.assignments.setStatus, { id, revision: 1, status: "published" });
    const [listed] = await member.query(api.assignments.list);
    expect(listed).toMatchObject({ title: "Landing page komunitas", status: "published", submittedAt: null });
    expect((await member.query(api.assignments.get, { id }))?.canManage).toBe(false);
    await expect(member.mutation(api.assignments.setStatus, { id, revision: 2, status: "closed" })).rejects.toThrow("hanya untuk pemegang izin");
  });

  it("keeps assignments with submissions out of draft and deletion", async () => {
    const { t, owner, member } = await world();
    const id = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Selesai", fileIds: [] });
    await expect(owner.mutation(api.assignments.setStatus, { id, revision: 0, status: "draft" })).rejects.toThrow("tidak bisa dikembalikan");
    await expect(owner.mutation(api.assignments.remove, { id, revision: 0 })).rejects.toThrow("tidak bisa dihapus");
    const empty = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    const pending = await attach(member, t, empty);
    await owner.mutation(api.assignments.remove, { id: empty, revision: 0 });
    expect(await t.run((ctx) => ctx.db.get(pending))).toBeNull();
  });
});

describe("tasks without a deadline (#276)", () => {
  it("saves either kind without one, and an edit turns it off and back on", async () => {
    const { t, owner } = await world();
    const row = (id: Id<"assignments">) => t.run((ctx) => ctx.db.get(id));
    const graded = await owner.mutation(api.assignments.create, { values: { ...values(), dueAt: "", noDue: true }, publish: true });
    expect(await row(graded)).not.toHaveProperty("dueAt");
    const flag = { flag: "GDGOC{kapan-saja}", maxPoints: "100", minPoints: "20", decrement: "10" };
    const flagTask = await owner.mutation(api.assignments.create, { values: { ...values(), noDue: true, flag }, publish: true });
    expect(await row(flagTask)).toMatchObject({ kind: "flag" });
    expect(await row(flagTask)).not.toHaveProperty("dueAt");

    const id = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    const off = { ...values(), noDue: true };
    await owner.mutation(api.assignments.update, { id, revision: 0, values: off });
    expect(await row(id)).not.toHaveProperty("dueAt");
    // A retry of that save is not a conflict.
    await owner.mutation(api.assignments.update, { id, revision: 0, values: off });
    const due = toJakartaInput(Date.now() + 72 * hour);
    await owner.mutation(api.assignments.update, { id, revision: 1, values: { ...values(), dueAt: due } });
    expect((await row(id))?.dueAt).toBe(fromJakartaInput(due));
    // A tab from before the option sends no `noDue`, so it still needs a date.
    await expect(owner.mutation(api.assignments.update, { id, revision: 2, values: { ...values(), dueAt: "" } })).rejects.toThrow("Lengkapi");
  });

  it("lists them after the dated ones, open and closed, and never marks their work late", async () => {
    const { t, owner, member } = await world();
    const create = async (title: string, dueAt: number | undefined, status: "published" | "closed" = "published") => {
      const id = await owner.mutation(api.assignments.create, { values: { ...values(dueAt ?? Date.now() + hour), title }, publish: true });
      await t.run((ctx) => ctx.db.patch(id, { status, ...(dueAt === undefined ? { dueAt: undefined } : {}) }));
      return id;
    };
    const anytime = await create("Kapan saja", undefined);
    await create("Lusa", Date.now() + 48 * hour);
    await create("Besok", Date.now() + 24 * hour);
    await create("Ditutup tanpa tenggat", undefined, "closed");
    await create("Ditutup lama", Date.now() + hour, "closed");
    await create("Ditutup baru", Date.now() + 2 * hour, "closed");
    const list = await member.query(api.assignments.list);
    expect(list.map((item) => item.title)).toEqual(["Besok", "Lusa", "Kapan saja", "Ditutup baru", "Ditutup lama", "Ditutup tanpa tenggat"]);
    expect(list[2]).toMatchObject({ _id: anytime, dueAt: null });

    // Days after every dated task here was due (sessions in this test last a week).
    vi.useFakeTimers({ now: Date.now() + 5 * 24 * hour });
    await member.mutation(api.assignments.submit, { assignmentId: anytime, revision: 0, answer: "Lima hari kemudian.", fileIds: [] });
    expect((await member.query(api.assignments.get, { id: anytime }))?.submission).toMatchObject({ late: false });
    expect((await member.query(api.assignments.list)).find((item) => item._id === anytime)).toMatchObject({ late: false, submittedAt: expect.any(Number) });
    expect((await owner.query(api.assignments.submissions, { id: anytime, ...everySubmission })).rows[0]).toMatchObject({ late: false });
    expect((await owner.query(api.assignments.adminList, { paginationOpts: page })).page.find((item) => item._id === anytime)).toMatchObject({ submissionCount: 1, lateCount: 0 });
  });
});

describe("rich instructions (#288)", () => {
  const text = (value: string, marks?: unknown[]) => ({ type: "text", text: value, ...(marks ? { marks } : {}) });
  const doc = (...content: unknown[]) => JSON.stringify({ type: "doc", content });
  const fieldError = (text: string) => ({ data: { fields: { description: expect.stringContaining(text) } } });

  it("stores the sanitized document with its plain text, and a tab from before the editor clears it", async () => {
    const { t, owner, member } = await world();
    const row = (id: Id<"assignments">) => t.run((ctx) => ctx.db.get(id));
    const sent = doc(
      { type: "heading", attrs: { level: 2, id: "langkah" }, content: [text("Langkah")] },
      { type: "paragraph", content: [text("Gabung Discord", [{ type: "link", attrs: { href: "https://discord.gg/contoh", target: "_blank" } }])] },
    );
    const id = await owner.mutation(api.assignments.create, { values: { ...values(), description: "diabaikan", descriptionDoc: sent }, publish: true });
    const saved = await row(id);
    expect(saved?.description).toBe("Langkah\nGabung Discord");
    expect(JSON.parse(saved!.descriptionDoc!)).toEqual({ type: "doc", content: [
      { type: "heading", attrs: { level: 2 }, content: [text("Langkah")] },
      { type: "paragraph", content: [text("Gabung Discord", [{ type: "link", attrs: { href: "https://discord.gg/contoh" } }])] },
    ] });
    // Members get the document with the task; the list's summary stays plain text.
    expect((await member.query(api.assignments.get, { id }))?.assignment.descriptionDoc).toBe(saved?.descriptionDoc);
    expect((await member.query(api.assignments.list, {})).find((item) => item._id === id)?.summary).toBe("Langkah\nGabung Discord");

    const edit = { ...values(), descriptionDoc: doc({ type: "paragraph", content: [text("Versi baru")] }) };
    await owner.mutation(api.assignments.update, { id, revision: 0, values: edit });
    // A retry of an acknowledged save is not a conflict.
    await owner.mutation(api.assignments.update, { id, revision: 0, values: edit });
    expect(await row(id)).toMatchObject({ description: "Versi baru", revision: 1 });
    await owner.mutation(api.assignments.update, { id, revision: 1, values: values() });
    expect(await row(id)).not.toHaveProperty("descriptionDoc");
    expect((await row(id))?.description).toBe(values().description);
  });

  it("counts the limit as the editor does, and refuses empty or unknown documents", async () => {
    const { t, owner } = await world();
    // 1,500 paragraphs of four characters: 6,000 for the editor, though the plain-text copy adds 1,499 line breaks.
    const paragraphs = (count: number) => Array.from({ length: count }, () => ({ type: "paragraph", content: [text("abcd")] }));
    const full = await owner.mutation(api.assignments.create, { values: { ...values(), descriptionDoc: doc(...paragraphs(1500)) }, publish: false });
    expect((await t.run((ctx) => ctx.db.get(full)))?.description).toHaveLength(7499);
    const over = doc(...paragraphs(1500), { type: "paragraph", content: [text("x")] });
    await expect(owner.mutation(api.assignments.create, { values: { ...values(), descriptionDoc: over }, publish: false })).rejects.toMatchObject(fieldError("6000"));
    await expect(owner.mutation(api.assignments.create, { values: { ...values(), descriptionDoc: doc({ type: "paragraph" }, { type: "horizontalRule" }) }, publish: false }))
      .rejects.toMatchObject(fieldError("Jelaskan"));
    await expect(owner.mutation(api.assignments.create, { values: { ...values(), descriptionDoc: doc({ type: "image", attrs: { src: "https://x" } }) }, publish: false }))
      .rejects.toMatchObject(fieldError("Format instruksi"));
  });
});

describe("rich feedback and revision notes (#288)", () => {
  const paragraph = (text: string, marks?: unknown[]) => ({ type: "paragraph", content: [{ type: "text", text, ...(marks ? { marks } : {}) }] });
  const doc = (...content: unknown[]) => JSON.stringify({ type: "doc", content });

  it("stores the document with its plain text, in the history too, and an older tab's plain text clears it", async () => {
    const { t, owner, member } = await world();
    const id = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Versi 1", fileIds: [] });
    const [row] = (await owner.query(api.assignments.submissions, { id, ...everySubmission })).rows;
    const link = paragraph("Lihat contoh", [{ type: "link", attrs: { href: "https://example.com/contoh" } }]);
    await owner.mutation(api.assignments.review, { submissionId: row._id, submissionRevision: 1, score: 90, feedback: "diabaikan", feedbackDoc: doc(paragraph("Rapi.", [{ type: "bold" }]), link, { type: "paragraph" }) });
    const reviewed = (await member.query(api.assignments.get, { id }))?.submission;
    expect(reviewed?.feedback).toBe("Rapi.\nLihat contoh");
    expect(JSON.parse(reviewed!.feedbackDoc!)).toEqual({ type: "doc", content: [paragraph("Rapi.", [{ type: "bold" }]), link] });
    expect((await owner.query(api.assignments.submissions, { id, ...everySubmission })).rows[0].feedbackDoc).toBe(reviewed?.feedbackDoc);

    await owner.mutation(api.assignments.requestRevision, { submissionId: row._id, submissionRevision: 1, note: "", noteDoc: doc(link) });
    expect((await member.query(api.assignments.get, { id }))?.submission).toMatchObject({ score: 90, feedback: "Lihat contoh", feedbackDoc: doc(link), revisionRequestedAt: expect.any(Number) });
    const history = await t.run((ctx) => ctx.db.query("submissionReviews").withIndex("by_submission", (q) => q.eq("submissionId", row._id)).collect());
    expect(history.map((entry) => [entry.feedback, entry.feedbackDoc])).toEqual([["Rapi.\nLihat contoh", reviewed?.feedbackDoc], ["Lihat contoh", doc(link)]]);

    await owner.mutation(api.assignments.review, { submissionId: row._id, submissionRevision: 1, score: 80, feedback: " Teks biasa " });
    expect((await member.query(api.assignments.get, { id }))?.submission).toMatchObject({ feedback: "Teks biasa", feedbackDoc: null });
  });

  it("counts the limit as the editor does, and refuses unknown documents and empty notes", async () => {
    const { owner, member } = await world();
    const id = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Versi 1", fileIds: [] });
    const [row] = (await owner.query(api.assignments.submissions, { id, ...everySubmission })).rows;
    const lines = (count: number) => Array.from({ length: count }, () => paragraph("abcd"));
    const review = (feedbackDoc: string) => owner.mutation(api.assignments.review, { submissionId: row._id, submissionRevision: 1, feedback: "", feedbackDoc });
    // 500 lines of four characters is 2,000 for the editor, though the plain text adds 499 line breaks.
    await review(doc(...lines(500)));
    await expect(review(doc(...lines(500), paragraph("x")))).rejects.toThrow("2000 karakter");
    await expect(review(doc({ type: "image", attrs: { src: "https://x" } }))).rejects.toThrow("Format umpan balik tidak dikenali");
    await expect(owner.mutation(api.assignments.requestRevision, { submissionId: row._id, submissionRevision: 1, note: "isi lama", noteDoc: doc({ type: "paragraph" }) })).rejects.toThrow("perlu direvisi");
  });
});

describe("assignment audience", () => {
  async function tag(t: ReturnType<typeof setup>, account: { id: string }, memberType: "member" | "core" | "bod") {
    await t.run(async (ctx) => {
      const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", account.id)).unique();
      await ctx.db.patch(profile!._id, { memberType });
    });
  }
  async function groups() {
    const { t, owner, member, other } = await world();
    const core = await account(t, "core@example.com");
    await tag(t, core, "core");
    await tag(t, other, "bod");
    return { t, owner, member, core, bod: other };
  }

  it("gives new assignments to Members by default and refuses an empty audience", async () => {
    const { t, owner, member, core } = await groups();
    const id = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    expect((await t.run((ctx) => ctx.db.get(id)))?.audience).toEqual(["member"]);
    expect(await member.query(api.assignments.list)).toHaveLength(1);
    expect(await core.query(api.assignments.list)).toEqual([]);
    await expect(owner.mutation(api.assignments.create, { values: { ...values(), audience: [] }, publish: true })).rejects.toThrow("Lengkapi");
  });

  it("shows and accepts a Core Team assignment for the core team only", async () => {
    const { t, owner, member, core, bod } = await groups();
    const id = await owner.mutation(api.assignments.create, { values: { ...values(), audience: ["core"] }, publish: true });
    for (const outsider of [member, bod]) {
      expect(await outsider.query(api.assignments.list)).toEqual([]);
      expect(await outsider.query(api.assignments.get, { id })).toBeNull();
      await expect(outsider.mutation(api.assignments.generateUploadUrl, { assignmentId: id })).rejects.toThrow("tidak ditemukan");
      await expect(outsider.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Coba", fileIds: [] })).rejects.toThrow("tidak ditemukan");
      const storageId = await upload(t);
      expect(await outsider.mutation(api.assignments.attachFile, { assignmentId: id, storageId, name: "a.pdf" })).toEqual({ error: expect.stringContaining("tidak ditemukan") });
      expect(await t.run((ctx) => ctx.db.system.get("_storage", storageId))).toBeNull();
    }
    expect(await core.query(api.assignments.list)).toHaveLength(1);
    expect((await core.query(api.assignments.get, { id }))?.assignment._id).toBe(id);
    await attach(core, t, id);
    await core.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Selesai", fileIds: [] });
    // Staff see every assignment whatever its audience.
    expect((await owner.query(api.assignments.get, { id }))?.canManage).toBe(true);
    expect(await owner.query(api.assignments.missing, { id, ...everyMissing })).toMatchObject({ active: 1, submitted: 1, rows: [] });
  });

  it("treats BoD as its own group and all three groups as everyone", async () => {
    const { owner, member, core, bod } = await groups();
    const coreOnly = await owner.mutation(api.assignments.create, { values: { ...values(), audience: ["core"] }, publish: true });
    const board = await owner.mutation(api.assignments.create, { values: { ...values(), title: "Rapat BoD", audience: ["bod"] }, publish: true });
    const everyone = await owner.mutation(api.assignments.create, { values: { ...values(), title: "Semua", audience: ["bod", "member", "core"] }, publish: true });
    expect((await bod.query(api.assignments.list)).map((item) => item._id).sort()).toEqual([board, everyone].sort());
    expect((await core.query(api.assignments.list)).map((item) => item._id).sort()).toEqual([coreOnly, everyone].sort());
    expect((await member.query(api.assignments.list)).map((item) => item._id)).toEqual([everyone]);
    const all = await owner.query(api.assignments.missing, { id: everyone, ...everyMissing });
    expect(all.active).toBe(3);
    expect((await owner.query(api.assignments.get, { id: everyone }))?.assignment.audience).toEqual(["member", "core", "bod"]);
  });

  it("reads assignments from before audiences as Core Team only, and old tabs keep that on edit", async () => {
    const { t, owner, member, core } = await groups();
    const id = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    await t.run((ctx) => ctx.db.patch(id, { audience: undefined }));
    expect(await member.query(api.assignments.get, { id })).toBeNull();
    expect(await core.query(api.assignments.list)).toHaveLength(1);
    expect(await owner.query(api.assignments.missing, { id, ...everyMissing })).toMatchObject({ active: 1, rows: [{ name: "Nama core" }] });
    await owner.mutation(api.assignments.update, { id, revision: 0, values: values() });
    expect((await t.run((ctx) => ctx.db.get(id)))?.audience).toEqual(["core"]);
    expect(await member.query(api.assignments.list)).toEqual([]);
  });

  it("hides an assignment from members dropped from its audience and keeps their submission for staff", async () => {
    const { owner, member, core } = await groups();
    const id = await owner.mutation(api.assignments.create, { values: { ...values(), audience: ["member", "core"] }, publish: true });
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Sudah", fileIds: [] });
    await owner.mutation(api.assignments.update, { id, revision: 0, values: { ...values(), audience: ["core"] } });
    expect(await member.query(api.assignments.list)).toEqual([]);
    expect(await member.query(api.assignments.get, { id })).toBeNull();
    await expect(member.mutation(api.assignments.submit, { assignmentId: id, revision: 1, answer: "Lagi", fileIds: [] })).rejects.toThrow("tidak ditemukan");
    expect((await owner.query(api.assignments.submissions, { id, ...everySubmission })).rows.map((row) => row.answer)).toEqual(["Sudah"]);
    expect(await owner.query(api.assignments.missing, { id, ...everyMissing })).toMatchObject({ active: 1, submitted: 0, rows: [{ name: "Nama core" }] });
    expect(await core.query(api.assignments.list)).toHaveLength(1);
  });
});

describe("assignment slugs", () => {
  it("derives unique slugs, keeps renamed links working, and never shadows static routes", async () => {
    const { owner, member } = await world();
    const first = await owner.mutation(api.assignments.create, { values: { ...values(), slug: "" }, publish: true });
    const second = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    const reserved = await owner.mutation(api.assignments.create, { values: { ...values(), slug: "Baru" }, publish: false });
    const slugs = async () => (await owner.query(api.assignments.adminList, { paginationOpts: page })).page.map((item) => [item._id, item.slug]);
    expect(Object.fromEntries(await slugs())).toEqual({ [first]: "bangun-landing-page", [second]: "bangun-landing-page-2", [reserved]: "baru-2" });
    expect(await owner.query(api.assignments.slugPreview, { slug: "Bangun Landing Page" })).toBe("bangun-landing-page-3");
    expect(await owner.query(api.assignments.slugPreview, { slug: "bangun-landing-page", id: first })).toBe("bangun-landing-page");
    await expect(member.query(api.assignments.slugPreview, { slug: "x" })).rejects.toThrow("hanya untuk pemegang izin");

    expect(await owner.mutation(api.assignments.update, { id: first, revision: 0, values: { ...values(), slug: "Landing Komunitas" } })).toBe("landing-komunitas");
    expect((await member.query(api.assignments.get, { id: "landing-komunitas" }))?.assignment._id).toBe(first);
    expect((await member.query(api.assignments.get, { id: "bangun-landing-page" }))?.assignment.slug).toBe("landing-komunitas");
    expect((await member.query(api.assignments.get, { id: first }))?.assignment.slug).toBe("landing-komunitas");
    // The old slug still belongs to the first assignment, so the second keeps its own variant.
    expect(await owner.query(api.assignments.slugPreview, { slug: "bangun-landing-page", id: second })).toBe("bangun-landing-page-2");
    expect(await owner.query(api.assignments.slugPreview, { slug: "bangun-landing-page" })).toBe("bangun-landing-page-3");
    // Saving without a slug keeps the current one.
    expect(await owner.mutation(api.assignments.update, { id: first, revision: 1, values: { title: "Judul baru", description: "Instruksi.", dueAt: values().dueAt } })).toBe("landing-komunitas");

    await owner.mutation(api.assignments.remove, { id: reserved, revision: 0 });
    expect(await owner.query(api.assignments.slugPreview, { slug: "baru" })).toBe("baru-2");
  });
});

describe("assignment submission", () => {
  it("submits text with files, flags late work, and shows it only to the owner and admins", async () => {
    const { t, owner, member, other } = await world();
    const id = await owner.mutation(api.assignments.create, { values: values(Date.now() + hour), publish: true });
    const fileId = await attach(member, t, id);
    await expect(other.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "", fileIds: [fileId] })).rejects.toThrow("tidak ditemukan");
    await expect(member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: " ", fileIds: [] })).rejects.toThrow("Tulis jawaban");
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Link demo ada di laporan.", fileIds: [fileId] });

    const mine = await member.query(api.assignments.get, { id });
    expect(mine?.submission).toMatchObject({ answer: "Link demo ada di laporan.", revision: 1, late: false });
    expect(mine?.files).toEqual([expect.objectContaining({ name: "laporan.pdf", attached: true, url: expect.any(String) })]);
    expect((await other.query(api.assignments.get, { id }))?.submission).toBeNull();
    expect((await other.query(api.assignments.get, { id }))?.files).toEqual([]);
    await expect(member.query(api.assignments.submissions, { id, ...everySubmission })).rejects.toThrow("hanya untuk pemegang izin");

    vi.useFakeTimers({ now: Date.now() + 2 * hour });
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 1, answer: "Revisi setelah tenggat.", fileIds: [fileId] });
    const [row] = (await owner.query(api.assignments.submissions, { id, ...everySubmission })).rows;
    expect(row).toMatchObject({ name: "Nama member", email: "member@example.com", answer: "Revisi setelah tenggat.", late: true });
    expect(row.files).toHaveLength(1);
    expect((await owner.query(api.assignments.adminList, { paginationOpts: page })).page[0]).toMatchObject({ submissionCount: 1, lateCount: 1 });
    expect((await member.query(api.assignments.list))[0]).toMatchObject({ late: true, submittedAt: expect.any(Number) });
  });

  it("lets staff score and comment on a submission, keeps history, and flags resubmissions", async () => {
    const { t, owner, member, other } = await world();
    const id = await owner.mutation(api.assignments.create, { values: { ...values(), maxScore: "50" }, publish: true });
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Versi 1", fileIds: [] });
    const [first] = (await owner.query(api.assignments.submissions, { id, ...everySubmission })).rows;
    expect(first).toMatchObject({ revision: 1, score: null, feedback: null, reviewedAt: null, reviewerName: null, stale: false });
    await expect(member.mutation(api.assignments.review, { submissionId: first._id, submissionRevision: 1, score: 40, feedback: "" })).rejects.toThrow("hanya untuk pemegang izin");
    await expect(owner.mutation(api.assignments.review, { submissionId: first._id, submissionRevision: 1, score: 60, feedback: "" })).rejects.toThrow("0 sampai 50");
    await expect(owner.mutation(api.assignments.review, { submissionId: first._id, submissionRevision: 1, score: 4.5, feedback: "" })).rejects.toThrow("bilangan bulat");
    await expect(owner.mutation(api.assignments.review, { submissionId: first._id, submissionRevision: 1, feedback: "  " })).rejects.toThrow("Isi nilai");
    await owner.mutation(api.assignments.review, { submissionId: first._id, submissionRevision: 1, score: 45, feedback: " Rapi. Tambahkan pengujian. " });

    const mine = await member.query(api.assignments.get, { id });
    expect(mine?.submission).toMatchObject({ score: 45, feedback: "Rapi. Tambahkan pengujian.", reviewerName: "Nama owner", stale: false, reviewedAt: expect.any(Number) });
    expect(mine?.assignment.maxScore).toBe(50);
    expect((await member.query(api.assignments.list))[0]).toMatchObject({ score: 45, maxScore: 50, stale: false });
    expect((await other.query(api.assignments.get, { id }))?.submission).toBeNull();
    expect((await owner.query(api.assignments.adminList, { paginationOpts: page })).page[0]).toMatchObject({ reviewedCount: 1 });

    // A resubmission keeps the score but is flagged, and a review of the old revision is refused.
    vi.useFakeTimers({ now: Date.now() + hour });
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 1, answer: "Versi 2", fileIds: [] });
    expect((await member.query(api.assignments.get, { id }))?.submission).toMatchObject({ score: 45, stale: true });
    expect((await owner.query(api.assignments.adminList, { paginationOpts: page })).page[0]).toMatchObject({ reviewedCount: 0 });
    await expect(owner.mutation(api.assignments.review, { submissionId: first._id, submissionRevision: 1, score: 50, feedback: "" })).rejects.toThrow("memperbarui kirimannya");
    await owner.mutation(api.assignments.review, { submissionId: first._id, submissionRevision: 2, feedback: "Versi 2 lebih jelas." });
    expect((await member.query(api.assignments.get, { id }))?.submission).toMatchObject({ score: null, feedback: "Versi 2 lebih jelas.", stale: false });
    const history = await t.run((ctx) => ctx.db.query("submissionReviews").withIndex("by_submission", (q) => q.eq("submissionId", first._id)).collect());
    expect(history.map((row) => [row.score ?? null, row.feedback])).toEqual([[45, "Rapi. Tambahkan pengujian."], [null, "Versi 2 lebih jelas."]]);
  });

  it("lists active members who have not submitted, leaving out staff and deactivated accounts", async () => {
    const { t, owner, member } = await world(); // `other` from world() is the one who never submits
    const idle = await account(t, "idle@example.com");
    const admin = await account(t, "admin@example.com");
    await giveRole(t, owner, admin.id, "admin");
    await owner.mutation(api.dashboard.setActive, { ownerId: idle.id, active: false });
    const id = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    await expect(member.query(api.assignments.missing, { id, ...everyMissing })).rejects.toThrow("hanya untuk pemegang izin");
    expect(await owner.query(api.assignments.missing, { id, ...everyMissing })).toMatchObject({ active: 2, submitted: 0 });
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Selesai", fileIds: [] });
    const result = await admin.query(api.assignments.missing, { id, ...everyMissing });
    expect(result).toMatchObject({ active: 2, submitted: 1 });
    expect(result.rows.map((row) => [row.name, row.email, row.campus])).toEqual([["Nama other", "other@example.com", "IPB University"]]);
  });

  it("scores through a rubric: points per criterion, total as the score, and the rubric's sum as the maximum", async () => {
    const { t, owner, member } = await world();
    const rubric = [{ name: " Kejelasan masalah ", max: "40" }, { name: "Eksekusi", max: "60" }];
    await expect(owner.mutation(api.assignments.create, { values: { ...values(), rubric: [{ name: "", max: "10" }] }, publish: true })).rejects.toThrow("Lengkapi isian");
    await expect(owner.mutation(api.assignments.create, { values: { ...values(), rubric: [{ name: "A", max: "0" }] }, publish: true })).rejects.toThrow("Lengkapi isian");
    const id = await owner.mutation(api.assignments.create, { values: { ...values(), maxScore: "7", rubric }, publish: true });
    const detail = await member.query(api.assignments.get, { id });
    expect(detail?.assignment).toMatchObject({ maxScore: 100, rubric: [{ name: "Kejelasan masalah", max: 40 }, { name: "Eksekusi", max: 60 }] });
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Brief", fileIds: [] });
    const [row] = (await owner.query(api.assignments.submissions, { id, ...everySubmission })).rows;
    await expect(owner.mutation(api.assignments.review, { submissionId: row._id, submissionRevision: 1, score: 80, feedback: "" })).rejects.toThrow("memakai rubrik");
    await expect(owner.mutation(api.assignments.review, { submissionId: row._id, submissionRevision: 1, points: [30], feedback: "" })).rejects.toThrow("2 kriteria");
    await expect(owner.mutation(api.assignments.review, { submissionId: row._id, submissionRevision: 1, points: [30, 61], feedback: "" })).rejects.toThrow("Eksekusi");
    await owner.mutation(api.assignments.review, { submissionId: row._id, submissionRevision: 1, points: [30, 55], feedback: "Bagus." });
    const scored = [{ name: "Kejelasan masalah", max: 40, points: 30 }, { name: "Eksekusi", max: 60, points: 55 }];
    expect((await member.query(api.assignments.get, { id }))?.submission).toMatchObject({ score: 85, breakdown: scored, feedback: "Bagus." });
    expect((await owner.query(api.assignments.submissions, { id, ...everySubmission })).rows[0]).toMatchObject({ score: 85, breakdown: scored });
    // Editing the rubric later keeps the criteria the review was scored against.
    await owner.mutation(api.assignments.update, { id, revision: 0, values: { ...values(), rubric: [{ name: "Masalah", max: "50" }, { name: "Eksekusi", max: "50" }] } });
    expect((await member.query(api.assignments.get, { id }))?.submission).toMatchObject({ score: 85, breakdown: scored });
    // Feedback alone clears the points along with the score.
    await owner.mutation(api.assignments.review, { submissionId: row._id, submissionRevision: 1, feedback: "Lihat catatan." });
    expect((await member.query(api.assignments.get, { id }))?.submission).toMatchObject({ score: null, breakdown: null });
    const history = await t.run((ctx) => ctx.db.query("submissionReviews").withIndex("by_submission", (q) => q.eq("submissionId", row._id)).collect());
    expect(history.map((entry) => entry.breakdown ?? null)).toEqual([scored, null]);
    // Removing the rubric falls back to a plain maximum, and points from a tab that still shows the rubric are refused.
    await owner.mutation(api.assignments.update, { id, revision: 1, values: { ...values(), maxScore: "10", rubric: [] } });
    await expect(owner.mutation(api.assignments.review, { submissionId: row._id, submissionRevision: 1, points: [5, 5], feedback: "" })).rejects.toThrow("tidak lagi memakai rubrik");
    expect((await member.query(api.assignments.get, { id }))?.assignment).toMatchObject({ maxScore: 10 });
    expect((await member.query(api.assignments.get, { id }))?.assignment.rubric).toBeUndefined();
  });

  it("exports every submission with its review for staff, with emails for owners only", async () => {
    const { t, owner, member, other } = await world();
    const admin = await account(t, "admin@example.com");
    await giveRole(t, owner, admin.id, "admin");
    const id = await owner.mutation(api.assignments.create, { values: { ...values(), rubric: [{ name: "Ide", max: "40" }, { name: "Eksekusi", max: "60" }] }, publish: true });
    const fileId = await attach(member, t, id, "laporan.pdf");
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Brief", fileIds: [fileId] });
    await other.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Brief lain", fileIds: [] });
    const [first] = (await owner.query(api.assignments.submissions, { id, ...everySubmission })).rows.filter((row) => row.email === "member@example.com");
    await owner.mutation(api.assignments.review, { submissionId: first._id, submissionRevision: 1, points: [30, 50], feedback: "Rapi." });

    await expect(member.query(api.assignments.exportPage, { id, paginationOpts: page })).rejects.toThrow("hanya untuk pemegang izin");
    const firstPage = await owner.query(api.assignments.exportPage, { id, paginationOpts: { numItems: 1, cursor: null } });
    expect(firstPage).toMatchObject({ includesEmail: true, isDone: false });
    const rest = await owner.query(api.assignments.exportPage, { id, paginationOpts: { numItems: 1, cursor: firstPage.continueCursor } });
    const rows = [...firstPage.page, ...rest.page];
    expect(rows.find((row) => row.email === "member@example.com")).toMatchObject({
      name: "Nama member", campus: "IPB University", score: 80, feedback: "Rapi.", reviewerName: "Nama owner", fileNames: ["laporan.pdf"],
      breakdown: [{ name: "Ide", max: 40, points: 30 }, { name: "Eksekusi", max: 60, points: 50 }],
    });
    expect(rows.find((row) => row.email === "other@example.com")).toMatchObject({ score: null, breakdown: null, reviewedAt: null, fileNames: [] });
    const forAdmin = await admin.query(api.assignments.exportPage, { id, paginationOpts: page });
    expect(forAdmin.includesEmail).toBe(false);
    expect(forAdmin.page.map((row) => row.email)).toEqual(["", ""]);
  });

  it("reopens one member's submission on a revision request, even after closing, until they resubmit", async () => {
    const { t, owner, member, other } = await world();
    const id = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Versi pertama", fileIds: [] });
    await other.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Versi lain", fileIds: [] });
    const rows = (await owner.query(api.assignments.submissions, { id, ...everySubmission })).rows;
    const mine = rows.find((row) => row.email === "member@example.com")!;
    await owner.mutation(api.assignments.review, { submissionId: mine._id, submissionRevision: 1, score: 70, feedback: "" });

    await expect(member.mutation(api.assignments.requestRevision, { submissionId: mine._id, submissionRevision: 1, note: "Revisi" })).rejects.toThrow("hanya untuk pemegang izin");
    await expect(owner.mutation(api.assignments.requestRevision, { submissionId: mine._id, submissionRevision: 1, note: "  " })).rejects.toThrow("perlu direvisi");
    await expect(owner.mutation(api.assignments.requestRevision, { submissionId: mine._id, submissionRevision: 0, note: "Revisi" })).rejects.toThrow("Muat ulang");
    await owner.mutation(api.assignments.requestRevision, { submissionId: mine._id, submissionRevision: 1, note: "Tambahkan pengujian." });
    expect((await member.query(api.assignments.get, { id }))?.submission).toMatchObject({ score: 70, feedback: "Tambahkan pengujian.", revisionRequestedAt: expect.any(Number), stale: false });
    expect((await member.query(api.assignments.list))[0]).toMatchObject({ revisionRequestedAt: expect.any(Number) });
    expect((await owner.query(api.assignments.adminList, { paginationOpts: page })).page[0]).toMatchObject({ submissionCount: 2, reviewedCount: 0 });

    // Closing stops everyone except the member asked to revise.
    await owner.mutation(api.assignments.setStatus, { id, revision: 0, status: "closed" });
    await expect(other.mutation(api.assignments.submit, { assignmentId: id, revision: 1, answer: "Terlambat", fileIds: [] })).rejects.toThrow("ditutup");
    await expect(other.mutation(api.assignments.generateUploadUrl, { assignmentId: id })).rejects.toThrow("ditutup");
    await member.mutation(api.assignments.generateUploadUrl, { assignmentId: id });
    await attach(member, t, id, "revisi.pdf");
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 1, answer: "Versi kedua", fileIds: [] });
    expect((await member.query(api.assignments.get, { id }))?.submission).toMatchObject({ revision: 2, score: 70, revisionRequestedAt: null, stale: true });
    await expect(member.mutation(api.assignments.submit, { assignmentId: id, revision: 2, answer: "Versi ketiga", fileIds: [] })).rejects.toThrow("ditutup");

    // A request can be withdrawn before the member answers it.
    await owner.mutation(api.assignments.requestRevision, { submissionId: mine._id, submissionRevision: 2, note: "Satu lagi." });
    await owner.mutation(api.assignments.cancelRevision, { submissionId: mine._id });
    expect((await member.query(api.assignments.get, { id }))?.submission).toMatchObject({ revisionRequestedAt: null });
    await expect(member.mutation(api.assignments.submit, { assignmentId: id, revision: 2, answer: "Versi ketiga", fileIds: [] })).rejects.toThrow("ditutup");

    const history = await t.run((ctx) => ctx.db.query("submissionReviews").withIndex("by_submission", (q) => q.eq("submissionId", mine._id)).collect());
    expect(history.map((entry) => [entry.score ?? null, entry.feedback, entry.revisionRequested ?? false])).toEqual([[70, "", false], [70, "Tambahkan pengujian.", true], [70, "Satu lagi.", true]]);
  });

  it("lets members staff add as reviewers score one assignment, without emails and without managing it", async () => {
    const { t, owner, member, other } = await world();
    const mentor = await account(t, "mentor@example.com");
    const admin = await account(t, "admin@example.com");
    await giveRole(t, owner, admin.id, "admin");
    const id = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    const elsewhere = await owner.mutation(api.assignments.create, { values: { ...values(), title: "Tugas lain" }, publish: true });
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Jawaban", fileIds: [] });
    await member.mutation(api.assignments.submit, { assignmentId: elsewhere, revision: 0, answer: "Jawaban lain", fileIds: [] });

    // Before the grant the mentor is an ordinary member.
    await expect(mentor.query(api.assignments.submissions, { id, ...everySubmission })).rejects.toThrow("penilai tugas ini");
    await expect(mentor.mutation(api.assignments.setReviewer, { id, ownerId: mentor.id, reviewer: true })).rejects.toThrow("hanya untuk pemegang izin");
    await expect(owner.mutation(api.assignments.setReviewer, { id, ownerId: admin.id, reviewer: true })).rejects.toThrow("sudah bisa menilai");
    await expect(owner.mutation(api.assignments.setReviewer, { id, ownerId: "missing", reviewer: true })).rejects.toThrow("tidak ditemukan");
    await owner.mutation(api.assignments.setReviewer, { id, ownerId: mentor.id, reviewer: true });
    await owner.mutation(api.assignments.setReviewer, { id, ownerId: mentor.id, reviewer: true }); // already a reviewer: no-op
    expect((await owner.query(api.assignments.get, { id }))?.reviewers).toEqual([{ ownerId: mentor.id, name: "Nama mentor" }]);

    const detail = await mentor.query(api.assignments.get, { id });
    expect(detail).toMatchObject({ canManage: false, canReview: true, reviewers: [] });
    const [row] = (await mentor.query(api.assignments.submissions, { id, ...everySubmission })).rows;
    expect(row).toMatchObject({ name: "Nama member", email: "", answer: "Jawaban" });
    expect((await mentor.query(api.assignments.exportPage, { id, paginationOpts: page })).includesEmail).toBe(false);
    const missing = await mentor.query(api.assignments.missing, { id, ...everyMissing });
    expect(missing.rows.map((entry) => [entry.name, entry.email])).toEqual([["Nama other", ""]]);
    expect(missing.active).toBe(2); // member and other; the mentor reviews instead of submitting
    expect(await mentor.query(api.assignments.reviewing)).toMatchObject([{ _id: id, submissionCount: 1, waiting: 1 }]);

    await mentor.mutation(api.assignments.review, { submissionId: row._id, submissionRevision: 1, score: 80, feedback: "Rapi." });
    await mentor.mutation(api.assignments.requestRevision, { submissionId: row._id, submissionRevision: 1, note: "Tambahkan contoh." });
    await mentor.mutation(api.assignments.cancelRevision, { submissionId: row._id });
    expect((await member.query(api.assignments.get, { id }))?.submission).toMatchObject({ score: 80, reviewerName: "Nama mentor", revisionRequestedAt: null });

    // Nothing beyond this assignment's reviews.
    const [other_] = (await owner.query(api.assignments.submissions, { id: elsewhere, ...everySubmission })).rows;
    await expect(mentor.mutation(api.assignments.review, { submissionId: other_._id, submissionRevision: 1, score: 10, feedback: "" })).rejects.toThrow("penilai tugas ini");
    await expect(mentor.mutation(api.assignments.setStatus, { id, revision: 0, status: "closed" })).rejects.toThrow("hanya untuk pemegang izin");
    await expect(mentor.mutation(api.assignments.update, { id, revision: 0, values: values() })).rejects.toThrow("hanya untuk pemegang izin");

    // Removing the grant ends access; deactivated members cannot be added.
    await owner.mutation(api.assignments.setReviewer, { id, ownerId: mentor.id, reviewer: false });
    await expect(mentor.query(api.assignments.submissions, { id, ...everySubmission })).rejects.toThrow("penilai tugas ini");
    expect(await mentor.query(api.assignments.reviewing)).toEqual([]);
    await owner.mutation(api.dashboard.setActive, { ownerId: other.id, active: false });
    await expect(owner.mutation(api.assignments.setReviewer, { id, ownerId: other.id, reviewer: true })).rejects.toThrow("Aktifkan kembali");
  });

  // convex-test does not record upload content types; see src/lib/assignment.test.ts for type checks.
  it("validates uploads on the server and deletes rejected files", async () => {
    const { t, owner, member, other } = await world();
    const id = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    for (const [name, type, bytes, message] of [
      ["virus.exe", "application/octet-stream", 100, "Gunakan PDF"],
      ["besar.pdf", "application/pdf", 10 * 1024 * 1024 + 1, "maksimal 10 MB"],
    ] as const) {
      const storageId = await upload(t, type, bytes);
      expect(await member.mutation(api.assignments.attachFile, { assignmentId: id, storageId, name })).toEqual({ error: expect.stringContaining(message) });
      expect(await t.run((ctx) => ctx.db.system.get("_storage", storageId))).toBeNull();
    }
    const storageId = await upload(t);
    const first = await member.mutation(api.assignments.attachFile, { assignmentId: id, storageId, name: "a/b\\laporan.pdf" });
    expect(await member.mutation(api.assignments.attachFile, { assignmentId: id, storageId, name: "laporan.pdf" })).toEqual(first);
    await expect(other.mutation(api.assignments.attachFile, { assignmentId: id, storageId, name: "curian.pdf" })).rejects.toThrow("tidak ditemukan");
    expect((await member.query(api.assignments.get, { id }))?.files[0]).toMatchObject({ name: "ablaporan.pdf", attached: false });
  });

  it("replaces files on resubmission and is retry-safe", async () => {
    const { t, owner, member } = await world();
    const id = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    const first = await attach(member, t, id, "v1.pdf");
    const submissionId = await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Versi 1", fileIds: [first] });
    expect(await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Versi 1", fileIds: [first] })).toBe(submissionId);
    await expect(member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Tab lama", fileIds: [] })).rejects.toThrow("berubah");
    await expect(member.mutation(api.assignments.removeFile, { fileId: first })).rejects.toThrow("bagian dari kiriman");

    const second = await attach(member, t, id, "v2.zip", "application/zip");
    const firstStorage = (await t.run((ctx) => ctx.db.get(first)))!.storageId;
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 1, answer: "Versi 2", fileIds: [second] });
    expect(await t.run((ctx) => ctx.db.get(first))).toBeNull();
    expect(await t.run((ctx) => ctx.db.system.get("_storage", firstStorage))).toBeNull();
    expect((await member.query(api.assignments.get, { id }))?.files.map((file) => file.name)).toEqual(["v2.zip"]);
  });

  it("stores rich answers through the allowlist and derives the plain text", async () => {
    const { owner, member } = await world();
    const id = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    const doc = { type: "doc", content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Hasil" }] },
      { type: "paragraph", content: [{ type: "text", text: "Demo", marks: [{ type: "bold" }, { type: "link", attrs: { href: "javascript:alert(1)" } }] }] },
    ] };
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "ignored", answerDoc: JSON.stringify(doc), fileIds: [] });
    const saved = (await member.query(api.assignments.get, { id }))?.submission;
    expect(saved?.answer).toBe("Hasil\nDemo");
    expect(JSON.parse(saved!.answerDoc!).content[1].content[0]).toEqual({ type: "text", text: "Demo", marks: [{ type: "bold" }] });
    expect((await owner.query(api.assignments.submissions, { id, ...everySubmission })).rows[0].answerDoc).toBe(saved?.answerDoc);

    await expect(member.mutation(api.assignments.submit, { assignmentId: id, revision: 1, answer: "", answerDoc: JSON.stringify({ type: "doc", content: [{ type: "image", attrs: { src: "https://x" } }] }), fileIds: [] })).rejects.toThrow("Format jawaban");
    const long = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x".repeat(5001) }] }] };
    await expect(member.mutation(api.assignments.submit, { assignmentId: id, revision: 1, answer: "", answerDoc: JSON.stringify(long), fileIds: [] })).rejects.toThrow("maksimal 5000");
    const empty = { type: "doc", content: [{ type: "paragraph" }] };
    await expect(member.mutation(api.assignments.submit, { assignmentId: id, revision: 1, answer: "", answerDoc: JSON.stringify(empty), fileIds: [] })).rejects.toThrow("Tulis jawaban");

    // A tab from before rich answers sends plain text, which clears the stored document.
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 1, answer: "Teks biasa", fileIds: [] });
    const plain = (await member.query(api.assignments.get, { id }))?.submission;
    expect(plain).toMatchObject({ answer: "Teks biasa", answerDoc: null, revision: 2 });
  });

  it("removes pending uploads and unregistered files after a day, keeping submitted work", async () => {
    const { t, owner, member } = await world();
    const id = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    const kept = await attach(member, t, id, "kirim.pdf");
    const pending = await attach(member, t, id, "lupa.pdf");
    const stray = await upload(t);
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "", fileIds: [kept] });
    await t.mutation(internal.assignments.cleanupUploads);
    expect(await t.run((ctx) => ctx.db.get(pending))).not.toBeNull();

    vi.useFakeTimers({ now: Date.now() + 25 * hour });
    await t.mutation(internal.assignments.cleanupUploads);
    expect(await t.run((ctx) => ctx.db.get(pending))).toBeNull();
    expect(await t.run((ctx) => ctx.db.system.get("_storage", stray))).toBeNull();
    expect(await t.run((ctx) => ctx.db.get(kept))).not.toBeNull();
  });
});

describe("Kelola tugas a page at a time (#685)", () => {
  it("counts each status after the search, matches the title or slug, and pages", async () => {
    const { owner, member } = await world();
    const landing = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    const poster = await owner.mutation(api.assignments.create, { values: { ...values(), title: "Desain poster acara" }, publish: true });
    await owner.mutation(api.assignments.setStatus, { id: poster, revision: 0, status: "closed" });
    const draft = await owner.mutation(api.assignments.create, { values: { ...values(), title: "Wawancara pengguna", slug: "riset-ux" }, publish: false });
    const list = (args: { search?: string; status?: "all" | "draft" | "published" | "closed"; page?: number; pageSize?: number }) =>
      owner.query(api.assignments.staffList, { search: "", status: "all", page: 1, pageSize: 25, ...args });

    const all = await list({});
    expect(all).toMatchObject({ total: 3, counts: { all: 3, draft: 1, published: 1, closed: 1 } });
    expect(new Set(all.rows.map((row) => row._id))).toEqual(new Set([landing, poster, draft]));
    // Rows carry the start of the instructions, not the whole task.
    expect(all.rows[0]).toMatchObject({ summary: "Buat landing page responsif untuk komunitas.", submissionCount: 0 });
    expect(all.rows[0]).not.toHaveProperty("description");
    expect(all.rows[0]).not.toHaveProperty("descriptionDoc");

    expect((await list({ status: "closed" })).rows.map((row) => row._id)).toEqual([poster]);
    expect(await list({ search: "POSTER" })).toMatchObject({ rows: [{ _id: poster }], counts: { all: 1, draft: 0, published: 0, closed: 1 } });
    expect((await list({ search: "riset" })).rows.map((row) => row._id)).toEqual([draft]);
    expect(await list({ search: "poster", status: "draft" })).toMatchObject({ rows: [], total: 0, counts: { all: 1, closed: 1 } });
    expect(await list({ pageSize: 1, page: 2 })).toMatchObject({ total: 3, page: 2, pageCount: 3, rows: [expect.anything()] });
    expect(await list({ pageSize: 1, page: 9 })).toMatchObject({ page: 3 });
    await expect(member.query(api.assignments.staffList, { search: "", status: "all", page: 1, pageSize: 25 })).rejects.toThrow("hanya untuk pemegang izin");
  });
});

describe("a task's submissions a page at a time (#685)", () => {
  it("counts each review state after the name search, newest first, and pages", async () => {
    const { t, owner, member, other } = await world();
    const third = await account(t, "third@example.com");
    const id = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    for (const who of [member, other, third]) await who.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Selesai", fileIds: [] });
    const list = (args: Partial<{ search: string; review: SubmissionFilter; page: number; pageSize: number }>) => owner.query(api.assignments.submissions, { id, ...everySubmission, ...args });
    const names = async (args: Parameters<typeof list>[0]) => (await list(args)).rows.map((row) => row.name);

    const all = await list({});
    expect(all).toMatchObject({ total: 3, submitted: 3, late: 0, counts: { all: 3, waiting: 3, reviewed: 0, revision: 0 } });
    expect(all.rows.map((row) => row.name)).toEqual(["Nama third", "Nama other", "Nama member"]);
    const [, sent, first] = all.rows;
    await owner.mutation(api.assignments.review, { submissionId: first._id, submissionRevision: 1, score: 90, feedback: "Rapi." });
    await owner.mutation(api.assignments.requestRevision, { submissionId: sent._id, submissionRevision: 1, note: "Tambahkan README." });
    expect((await list({})).counts).toEqual({ all: 3, waiting: 1, reviewed: 1, revision: 1 });
    expect(await names({ review: "waiting" })).toEqual(["Nama third"]);
    expect(await names({ review: "reviewed" })).toEqual(["Nama member"]);
    expect(await names({ review: "revision" })).toEqual(["Nama other"]);

    // A submission changed after its review waits for a new one; a resubmitted revision does too.
    vi.useFakeTimers({ now: Date.now() + hour });
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 1, answer: "Versi 2", fileIds: [] });
    await other.mutation(api.assignments.submit, { assignmentId: id, revision: 1, answer: "Dengan README", fileIds: [] });
    expect(await list({ review: "waiting" })).toMatchObject({ total: 3, counts: { waiting: 3, reviewed: 0, revision: 0 } });

    expect(await list({ search: "other" })).toMatchObject({ total: 1, rows: [{ name: "Nama other" }], counts: { all: 1, waiting: 1 } });
    expect(await list({ search: "tidak ada" })).toMatchObject({ total: 0, rows: [], counts: { all: 0 }, submitted: 3 });
    expect(await list({ pageSize: 1, page: 2 })).toMatchObject({ total: 3, page: 2, pageCount: 3, rows: [expect.anything()] });
    expect(await list({ pageSize: 1, page: 9 })).toMatchObject({ page: 3 });
    await expect(member.query(api.assignments.submissions, { id, ...everySubmission })).rejects.toThrow("hanya untuk pemegang izin");
  });
});

describe("who has not submitted, a page at a time (#685)", () => {
  it("pages the list by name with the page's emails, and gives the whole list to copy", async () => {
    const { t, owner, member, other } = await world();
    const third = await account(t, "third@example.com");
    const reviewer = await account(t, "reviewer@example.com");
    const id = await owner.mutation(api.assignments.create, { values: values(), publish: true });
    await owner.mutation(api.assignments.setReviewer, { id, ownerId: reviewer.id, reviewer: true });
    // The owner and the task's reviewer are not expected to submit; the rest come by name.
    expect(await owner.query(api.assignments.missing, { id, page: 2, pageSize: 2 })).toMatchObject({
      active: 3, submitted: 0, total: 3, page: 2, pageCount: 2, rows: [{ key: third.id, name: "Nama third", email: "third@example.com", unclaimed: false }],
    });
    expect(await owner.query(api.assignments.missing, { id, page: 9, pageSize: 2 })).toMatchObject({ page: 2 });
    await member.mutation(api.assignments.submit, { assignmentId: id, revision: 0, answer: "Selesai", fileIds: [] });
    expect(await owner.query(api.assignments.missingContacts, { id })).toEqual([{ name: "Nama other", email: "other@example.com" }, { name: "Nama third", email: "third@example.com" }]);
    // A reviewer gets names only.
    expect((await reviewer.query(api.assignments.missing, { id, ...everyMissing })).rows.map((row) => [row.name, row.email])).toEqual([["Nama other", ""], ["Nama third", ""]]);
    expect(await reviewer.query(api.assignments.missingContacts, { id })).toEqual([{ name: "Nama other", email: "" }, { name: "Nama third", email: "" }]);
    await expect(other.query(api.assignments.missingContacts, { id })).rejects.toThrow("hanya untuk pemegang izin");
  });
});

describe("a member's Tugas a page at a time (#787)", () => {
  it("pages the open tasks soonest first and the closed ones latest first, with the member's own submissions and solves", async () => {
    const { t, owner, member } = await world();
    const now = Date.now();
    const task = (title: string, status: "draft" | "published" | "closed", dueAt: number | undefined, extra: { audience?: ("member" | "core")[]; kind?: "flag" } = {}) =>
      t.run((ctx) => ctx.db.insert("assignments", { title, description: `Instruksi ${title}`, dueAt, status, revision: 0, createdBy: owner.id, createdAt: now, updatedAt: now, audience: ["member"], ...extra }));
    const open: Id<"assignments">[] = [];
    for (let index = 1; index <= 12; index++) open.push(await task(`Buka ${index}`, "published", now + index * hour));
    await task("Kapan saja", "published", undefined);
    const flag = await task("Cari flag", "published", now + 100 * hour, { kind: "flag" });
    const closed: Id<"assignments">[] = [];
    for (let index = 1; index <= 7; index++) closed.push(await task(`Tutup ${index}`, "closed", now - index * hour));
    await task("Masih draft", "draft", now + hour);
    await task("Khusus Core Team", "published", now + hour, { audience: ["core"] });
    await t.run(async (ctx) => {
      await ctx.db.insert("assignmentSubmissions", { assignmentId: open[1], ownerId: member.id, answer: "Selesai", revision: 1, submittedAt: now, score: 80, reviewedAt: now + 1 });
      await ctx.db.insert("assignmentSubmissions", { assignmentId: closed[6], ownerId: member.id, answer: "Telat", revision: 1, submittedAt: now - 6 * hour });
      await ctx.db.insert("flagSolves", { assignmentId: flag, ownerId: member.id, points: 300, place: 1, solvedAt: now - 5 });
    });
    const read = (args: { status: "published" | "closed"; page?: number; pageSize?: number }) => member.query(api.assignments.mine, { page: 1, pageSize: 5, ...args });

    const first = await read({ status: "published" });
    expect(first).toMatchObject({ counts: { published: 14, closed: 7 }, total: 14, page: 1, pageSize: 5, pageCount: 3 });
    expect(first.rows.map((row) => row.title)).toEqual(["Buka 1", "Buka 2", "Buka 3", "Buka 4", "Buka 5"]);
    expect(first.rows[1]).toMatchObject({ submittedAt: now, score: 80, reviewedAt: now + 1, stale: false, summary: "Instruksi Buka 2" });
    expect(first.rows[0]).toMatchObject({ submittedAt: null, score: null });
    // Past the end comes back to the last page; tasks without a deadline come last.
    const last = await read({ status: "published", page: 9 });
    expect(last).toMatchObject({ page: 3, pageCount: 3 });
    expect(last.rows.map((row) => [row.title, row.points, row.submittedAt])).toEqual([["Buka 11", null, null], ["Buka 12", null, null], ["Cari flag", 300, now - 5], ["Kapan saja", null, null]]);
    expect((await read({ status: "published", pageSize: 500 })).pageSize).toBe(100);

    const ended = await read({ status: "closed", page: 2 });
    expect(ended).toMatchObject({ total: 7, page: 2, pageCount: 2 });
    expect(ended.rows.map((row) => [row.title, row.status, row.submittedAt])).toEqual([["Tutup 6", "closed", null], ["Tutup 7", "closed", now - 6 * hour]]);

    // Only members who finished onboarding and are active.
    await expect(t.query(api.assignments.mine, { status: "published", page: 1, pageSize: 5 })).rejects.toThrow();
    await owner.mutation(api.dashboard.setActive, { ownerId: member.id, active: false });
    await expect(read({ status: "published" })).rejects.toThrow("dinonaktifkan");
  });
});
