import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { authComponent, confirmedInDivision, isOwner } from "./auth";
import { leagueSeason } from "../src/lib/league-team";

export type DashboardRole = "owner" | "admin" | "member";

/** Owners are the configured allowlist; admins are promoted in the dashboard. Apresiasi review is a separate permission (auth.isReviewer). */
export function roleOf(email: string, verified: boolean, profile: Doc<"memberProfiles"> | null): DashboardRole {
  if (isOwner(email, verified)) return "owner";
  return profile?.role === "admin" ? "admin" : "member";
}

export function isActive(role: DashboardRole, profile: Doc<"memberProfiles"> | null) {
  return role === "owner" || !profile?.deactivatedAt;
}

export async function dashboardAccess(ctx: QueryCtx | MutationCtx) {
  const user = await authComponent.safeGetAuthUser(ctx);
  if (!user?.emailVerified) return null;
  const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", user._id)).unique();
  const role = roleOf(user.email, user.emailVerified, profile);
  return { user, profile, role, active: isActive(role, profile) };
}

const unauthenticated = () => new ConvexError({ code: "UNAUTHENTICATED", message: "Masuk kembali dengan akun Google untuk melanjutkan." });
const deactivated = () => new ConvexError({ code: "DEACTIVATED", message: "Akun ini sedang dinonaktifkan. Hubungi admin GDGoC IPB." });

export async function requireMember(ctx: QueryCtx | MutationCtx) {
  const access = await dashboardAccess(ctx);
  if (!access) throw unauthenticated();
  if (!access.profile?.completedAt) throw new ConvexError({ code: "ONBOARDING", message: "Selesaikan perkenalan terlebih dahulu." });
  if (!access.active) throw deactivated();
  return { ...access, profile: access.profile };
}

/**
 * The caller's Tech League standing (#458): `dashboardAccess` (a member profile is not needed) plus their participant
 * profile this season, or null when signed out or the email is not verified.
 */
export async function participantAccess(ctx: QueryCtx | MutationCtx) {
  const access = await dashboardAccess(ctx);
  if (!access) return null;
  const participant = await ctx.db.query("leagueParticipants").withIndex("by_owner", (q) => q.eq("ownerId", access.user._id).eq("season", leagueSeason)).unique();
  return { ...access, participant };
}

/** Signed in and not a member account that staff deactivated: what saving a participant profile needs. */
export async function requireLeagueAccount(ctx: QueryCtx | MutationCtx) {
  const access = await participantAccess(ctx);
  if (!access) throw unauthenticated();
  if (!access.active) throw deactivated();
  return access;
}

/**
 * Every Tech League function's check in place of `requireMember` (#458, PRD 8.2, D19): signed in with a verified email,
 * not a member account that staff deactivated, and a participant profile this season. Members and non-members alike;
 * staff functions keep `requireStaff`.
 */
export async function requireParticipant(ctx: QueryCtx | MutationCtx) {
  const access = await requireLeagueAccount(ctx);
  if (!access.participant) throw new ConvexError({ code: "PROFILE", message: "Lengkapi profil peserta Tech League terlebih dahulu." });
  return { ...access, participant: access.participant };
}

export async function requireStaff(ctx: QueryCtx | MutationCtx) {
  const access = await requireMember(ctx);
  if (access.role === "member") throw new ConvexError({ code: "FORBIDDEN", message: "Akses ini hanya untuk admin GDGoC IPB." });
  return access;
}

/** The division that supplies Tech Support's mentors; its Core Team and BoD handle the queue by tag, as Media & Creative review Apresiasi. */
export const TECH_SUPPORT_DIVISION = "Technical";

/** A Technical Core Team or BoD tag that staff set or confirmed. Self-declared tags never count. */
export function handlesTechSupportByTag(profile: Doc<"memberProfiles"> | null) {
  return confirmedInDivision(profile, TECH_SUPPORT_DIVISION);
}

/**
 * The Tech Support queue (#92): owners, and active accounts that are admins, hold a confirmed Technical Core Team or BoD
 * tag, or were granted `techSupportHandler` by an owner (anyone else, such as Community & External staff). Leaving
 * Technical or being deactivated ends it. The one check the queue, the viewer and the sidebar use.
 */
export function handlesTechSupport(role: DashboardRole, profile: Doc<"memberProfiles"> | null) {
  if (role === "owner") return true;
  if (!profile || profile.deactivatedAt) return false;
  return role === "admin" || Boolean(profile.techSupportHandler) || handlesTechSupportByTag(profile);
}

export async function requireTechSupportHandler(ctx: QueryCtx | MutationCtx) {
  const access = await requireMember(ctx);
  if (!handlesTechSupport(access.role, access.profile)) throw new ConvexError({ code: "FORBIDDEN", message: "Akses ini hanya untuk pengelola Tech Support." });
  return access;
}

/**
 * Review of Tech League registration documents (#520): owners, and active accounts that are admins or were granted
 * `leagueDocumentReviewer` by an owner. The one check the queue, the viewer and the sidebar use.
 */
export function handlesLeagueDocuments(role: DashboardRole, profile: Doc<"memberProfiles"> | null) {
  if (role === "owner") return true;
  if (!profile || profile.deactivatedAt) return false;
  return role === "admin" || Boolean(profile.leagueDocumentReviewer);
}

export async function requireLeagueDocumentReviewer(ctx: QueryCtx | MutationCtx) {
  const access = await requireMember(ctx);
  if (!handlesLeagueDocuments(access.role, access.profile)) throw new ConvexError({ code: "FORBIDDEN", message: "Akses ini hanya untuk pemeriksa dokumen Tech League." });
  return access;
}

/**
 * The Gogo page (#405, #673): owners, and active accounts that are admins or were granted `gogoModerator` (Moderator
 * Discord) by an owner. The grant opens this page and nothing else; every other staff check stays `requireStaff`.
 */
export function managesGogo(role: DashboardRole, profile: Doc<"memberProfiles"> | null) {
  if (role === "owner") return true;
  if (!profile || profile.deactivatedAt) return false;
  return role === "admin" || Boolean(profile.gogoModerator);
}

/** Gogo's trusted teachers: owners and active moderators. Admins see the list without the grant. */
export function managesGogoTeachers(role: DashboardRole, profile: Doc<"memberProfiles"> | null) {
  if (role === "owner") return true;
  return Boolean(profile?.gogoModerator) && !profile?.deactivatedAt;
}

export async function requireGogoManager(ctx: QueryCtx | MutationCtx) {
  const access = await requireMember(ctx);
  if (!managesGogo(access.role, access.profile)) throw new ConvexError({ code: "FORBIDDEN", message: "Akses ini hanya untuk pengurus dan moderator Discord." });
  return access;
}

export async function requireGogoTeacherManager(ctx: QueryCtx | MutationCtx) {
  const access = await requireGogoManager(ctx);
  if (!managesGogoTeachers(access.role, access.profile)) throw new ConvexError({ code: "FORBIDDEN", message: "Hanya pemilik dan moderator Discord yang bisa mengubah pengajar Gogo." });
  return access;
}

/** Who can ask for a Tech Support mentor: any active, onboarded member, with no community tag required (#92). Narrow it here. */
export async function requireTechSupportRequester(ctx: QueryCtx | MutationCtx) {
  return requireMember(ctx);
}
