import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { action, fileOpenAction, requireUploadsOpen } from "./functions";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { dashboardAccess, openedBy, permissionsOf } from "./access";
import { logAccess } from "./accessLog";
import { myTeam } from "./league";
import { bucket, writer } from "./leagueSubmissions";
import {
  fileFormats, fileProblem, formatOf, imageProblem, matchesFormat, signedUrlSeconds, storedFileName, submissionLimits, workField, type FileField, type FileFormat,
} from "../src/lib/league-submission";
import { leagueSeason } from "../src/lib/league-team";
import { imageFacts } from "../src/lib/profile-photo";
import { attachment, presign, sha256Hex, type BucketConfig } from "../src/lib/s3-sign";

// A Tech League team's submission files (#180, PRD 8.6), kept in a private Cloudflare R2 bucket. The bytes never pass
// through Convex on the way up: an action signs a short-lived `PUT` address for one object, one content type and one
// size, and the browser uploads straight to the bucket. Then an action reads the object back once, checks its size and
// its type by its own bytes, computes the SHA-256 and only then hands the file to the captain's form. A stored upload is
// part of the submission only once a save names it (leagueSubmissions.ts); one that is never saved stays in the bucket
// and is never shown as handed in. Convex keeps the key, name, size, type and hash (`leagueUploads`). Objects live under
// the team's internal code (#192).

function fail(code: string, message: string): never { throw new ConvexError({ code, message }); }
const notReady = "Unggahan berkas belum siap. Tautan tetap bisa disimpan; coba unggah lagi nanti.";

/** The file field of the team's category, or a refusal. */
function fileField(track: Parameters<typeof workField>[0], key: string) {
  const field = workField(track, key);
  if (field?.kind !== "file") fail("VALIDATION", "Butir ini bukan berkas kategori timmu.");
  return field;
}

/** A stored upload as the form shows it before it is saved: the shape `worksOf` gives a file of the submission. */
const storedFile = (upload: Doc<"leagueUploads">) => ({ field: upload.field, uploadId: upload._id, name: upload.name, size: upload.size, type: upload.type, sha256: upload.sha256 ?? "", uploadedAt: upload.checkedAt ?? upload.createdAt });
type Settled = { error?: string; file?: ReturnType<typeof storedFile> };

/** Checks the captain, the window, the field and the file's declared type and size, then records a pending upload. */
export const claim = internalMutation({
  args: { field: v.string(), name: v.string(), type: v.string(), size: v.number() },
  handler: async (ctx, args) => {
    const { user, team } = await writer(ctx);
    if (!bucket()) fail("UPLOADS_OFF", notReady);
    const field = fileField(team.track, args.field);
    const problem = fileProblem(field, args.type, args.size);
    if (problem) fail("VALIDATION", problem);
    const now = Date.now();
    const recent = await ctx.db.query("leagueUploads").withIndex("by_team", (q) => q.eq("teamId", team._id).gt("createdAt", now - submissionLimits.windowMs)).collect();
    if (recent.length >= submissionLimits.uploadsPerHour) fail("RATE_LIMITED", "Timmu terlalu sering mengunggah. Coba lagi sebentar lagi.");
    const format = formatOf(field, args.type)!;
    const key = `${leagueSeason.replace(/\W+/g, "-")}/${team.code}/${field.key}/${crypto.randomUUID()}.${fileFormats[format].extension}`;
    const name = args.name.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 200) || `${field.key}.${fileFormats[format].extension}`;
    const uploadId = await ctx.db.insert("leagueUploads", { teamId: team._id, season: leagueSeason, field: field.key, format, key, name, type: args.type, size: args.size, status: "pending", createdBy: user._id, createdAt: now });
    return { uploadId, key };
  },
});

/**
 * Gives the captain an address to upload one file to, for five minutes. The signature covers the content type and the
 * exact size the server accepted, so the bucket refuses anything else. `confirm` must follow the upload.
 */
export const request = action({
  args: { field: v.string(), name: v.string(), type: v.string(), size: v.number() },
  handler: async (ctx, args): Promise<{ uploadId: Id<"leagueUploads">; url: string }> => {
    requireUploadsOpen();
    const { uploadId, key } = await ctx.runMutation(internal.leagueUploads.claim, args);
    const config = bucket();
    if (!config) fail("UPLOADS_OFF", notReady);
    const url = await presign(config, { method: "PUT", key, expiresIn: signedUrlSeconds, now: Date.now(), headers: { "content-type": args.type, "content-length": String(args.size) } });
    return { uploadId, url };
  },
});

/** A pending upload of the caller's team, for its captain: where the object is and what it must be. */
export const pending = internalQuery({
  args: { uploadId: v.id("leagueUploads") },
  handler: async (ctx, { uploadId }) => {
    const { user, team } = await myTeam(ctx);
    const upload = await ctx.db.get(uploadId);
    if (!upload || upload.teamId !== team._id || team.captainId !== user._id) fail("NOT_FOUND", "Unggahan ini tidak ditemukan.");
    return { key: upload.key, field: upload.field, format: upload.format as FileFormat, size: upload.size, status: upload.status, track: team.track, file: upload.status === "stored" ? storedFile(upload) : undefined };
  },
});

/**
 * Reads an uploaded object back once and checks it against what was declared: its size, its first bytes for its
 * format, and a picture's pixel size where the field asks one. Returns the size and SHA-256 the server saw, or why the
 * file is refused. The registration documents (leagueDocuments.ts) pass through here too.
 */
export async function readBack(config: BucketConfig, field: FileField, upload: { key: string; format: FileFormat; size: number }): Promise<{ size: number; sha256: string } | { error: string }> {
  let response: Response;
  try { response = await fetch(await presign(config, { method: "GET", key: upload.key, expiresIn: 60, now: Date.now() })); } catch { fail("RETRY", "Penyimpanan berkas tidak menjawab. Coba lagi."); }
  if (response.status === 404) fail("RETRY", "Berkasmu belum sampai. Unggah ulang.");
  if (!response.ok) fail("RETRY", `Penyimpanan berkas menjawab ${response.status}. Coba lagi.`);
  const tooLarge = `${field.label} melebihi batas ukurannya.`;
  if (Number(response.headers.get("content-length") ?? 0) > field.maxBytes) { await response.body?.cancel(); return { error: tooLarge }; }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > field.maxBytes) return { error: tooLarge };
  if (bytes.length !== upload.size) return { error: "Berkas yang sampai tidak utuh. Unggah ulang." };
  if (!matchesFormat(upload.format, bytes)) return { error: `Isi berkas ini bukan ${fileFormats[upload.format].label}. Simpan ulang dalam format itu, lalu unggah lagi.` };
  const picture = imageProblem(field, field.image ? imageFacts(bytes) : null);
  if (picture) return { error: picture };
  return { size: bytes.length, sha256: await sha256Hex(bytes) };
}

/**
 * After the browser has uploaded: reads the object back (`readBack`), and accepts it only if its size is the one
 * declared, its first bytes are those of its format, and a poster has the pixel size the guidebooks ask. The SHA-256 is
 * the server's own. An accepted file comes back as the form shows it (`file`); a refused one says why.
 */
export const confirm = action({
  args: { uploadId: v.id("leagueUploads") },
  handler: async (ctx, { uploadId }): Promise<Settled> => {
    const upload = await ctx.runQuery(internal.leagueUploads.pending, { uploadId });
    if (upload.status !== "pending") return upload.file ? { file: upload.file } : { error: "Berkas ini ditolak. Unggah ulang." };
    const config = bucket();
    if (!config) fail("UPLOADS_OFF", notReady);
    return ctx.runMutation(internal.leagueUploads.settle, { uploadId, ...(await readBack(config, fileField(upload.track, upload.field), upload)) });
  },
});

/** Records what `confirm` found. A file is stored only for the captain, inside the window; the save decides whether it is handed in. */
export const settle = internalMutation({
  args: { uploadId: v.id("leagueUploads"), size: v.optional(v.number()), sha256: v.optional(v.string()), error: v.optional(v.string()) },
  handler: async (ctx, { uploadId, size, sha256, error }): Promise<Settled> => {
    const upload = await ctx.db.get(uploadId);
    if (!upload || upload.status !== "pending") return upload?.status === "stored" ? { file: storedFile(upload) } : { error: error ?? "Berkas ini ditolak. Unggah ulang." };
    const now = Date.now();
    if (error || size === undefined || !sha256) {
      await ctx.db.patch(uploadId, { status: "rejected", error: error ?? "Tidak terbaca.", checkedAt: now });
      return { error: error ?? "Berkas ini tidak terbaca. Unggah ulang." };
    }
    const { team } = await writer(ctx);
    if (upload.teamId !== team._id) fail("NOT_FOUND", "Unggahan ini tidak ditemukan.");
    await ctx.db.patch(uploadId, { status: "stored", size, sha256, checkedAt: now });
    return { file: storedFile({ ...upload, status: "stored", size, sha256, checkedAt: now }) };
  },
});

/**
 * Who may fetch a stored file, and under which name: a member of its team, under the name they uploaded it with; or
 * staff, under the team's code, category and item, with a line in the owners' log. During a view (#810), as the account
 * the view shows, and every open is logged under the staff account.
 */
export const access = internalMutation({
  args: { uploadId: v.id("leagueUploads") },
  handler: async (ctx, { uploadId }) => {
    const caller = await dashboardAccess(ctx, { opening: true });
    const upload = await ctx.db.get(uploadId);
    const team = upload && await ctx.db.get(upload.teamId);
    if (!caller || !upload || !team || upload.status !== "stored") fail("NOT_FOUND", "Berkas ini tidak ditemukan.");
    const member = await ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", caller.user._id).eq("season", team.season)).first();
    const own = member?.teamId === team._id && caller.active;
    if (!own && !(await permissionsOf(ctx, caller)).has("league.view")) fail("NOT_FOUND", "Berkas ini tidak ditemukan.");
    const name = own ? upload.name : storedFileName(team.code, team.track, upload.field, upload.format as FileFormat);
    if (!own || caller.viewAs) await logAccess(ctx, { ...openedBy(caller), targetId: team.captainId ?? "", change: "leagueFileDownload", from: team.name, to: name });
    return { key: upload.key, name };
  },
});

/** A download address for one stored file, for five minutes: for the file's own team, or for staff (logged). */
export const download = fileOpenAction({
  args: { uploadId: v.id("leagueUploads") },
  handler: async (ctx, { uploadId }): Promise<string> => {
    const { key, name } = await ctx.runMutation(internal.leagueUploads.access, { uploadId });
    const config = bucket();
    if (!config) fail("UPLOADS_OFF", "Penyimpanan berkas belum siap.");
    return presign(config, { method: "GET", key, expiresIn: signedUrlSeconds, now: Date.now(), query: { "response-content-disposition": attachment(name) } });
  },
});
