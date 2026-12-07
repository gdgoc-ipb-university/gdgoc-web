import { createClient, type AuthFunctions, type GenericCtx } from "@convex-dev/better-auth";
import { convex } from "@convex-dev/better-auth/plugins";
import { betterAuth, type BetterAuthOptions } from "better-auth/minimal";
import { components, internal } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import { internalAction, query } from "./_generated/server";
import authConfig from "./auth.config";
import { isActive, permissionsOf, roleOf } from "./access";
import { discordAuthOptions } from "./discordAuth";
import { recordLink, removeLink } from "./discordLinks";
import { discordSettings } from "../src/lib/discord";
import { CLIENT_IP_HEADER } from "../src/lib/client-ip";

const authFunctions: AuthFunctions = internal.auth;

/**
 * Better Auth's tables live in its component. A Discord account row (#242) carries the site's `discordLinks` row with
 * it: these triggers run in the same transaction as Better Auth's insert or delete.
 */
export const authComponent = createClient<DataModel>(components.betterAuth, {
  authFunctions,
  triggers: {
    account: {
      onCreate: async (ctx, doc) => { if (doc.providerId === "discord") await recordLink(ctx, doc); },
      onDelete: async (ctx, doc) => { if (doc.providerId === "discord") await removeLink(ctx, doc.userId); },
    },
  },
});
export const { onCreate, onDelete } = authComponent.triggersApi();

/** Owners are the verified emails in APPRECIATION_ADMIN_EMAILS; they are never stored in the database. */
export function isOwner(email: string, verified: boolean) {
  const allowed = (process.env.APPRECIATION_ADMIN_EMAILS ?? "")
    .split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
  return verified && allowed.includes(email.toLowerCase());
}

type ReviewerProfile = {
  role?: string; appreciationReviewer?: boolean; deactivatedAt?: number; memberType?: string; division?: string; tagConfirmedAt?: number;
} | null | undefined;

/** The division that prepares Apresiasi posts; its Core Team and BoD review by tag. */
export const REVIEW_DIVISION = "Media & Creative";

/** A Core Team or BoD tag in `division` that staff set or confirmed. Self-declared tags never count. */
export function confirmedInDivision(profile: ReviewerProfile, division: string) {
  return Boolean(profile?.tagConfirmedAt) && (profile?.memberType === "core" || profile?.memberType === "bod") && profile?.division === division;
}

/** A Media & Creative Core Team or BoD tag that staff set or confirmed. Self-declared tags never count. */
export function reviewsByTag(profile: ReviewerProfile) {
  return confirmedInDivision(profile, REVIEW_DIVISION);
}

/**
 * Apresiasi review: owners, active admins, active accounts an owner granted `appreciationReviewer`, and active members
 * with a confirmed Media & Creative Core Team or BoD tag. Since #699 only the parity preview and the sidebar use it;
 * review checks `appreciations.review`.
 */
export function isReviewer(email: string, verified: boolean, profile: ReviewerProfile) {
  if (isOwner(email, verified)) return true;
  if (!verified || !profile || profile.deactivatedAt) return false;
  return profile.role === "admin" || Boolean(profile.appreciationReviewer) || reviewsByTag(profile);
}

type HostEnv = { SITE_URL?: string; LEAGUE_URL?: string; AUTH_COOKIE_DOMAIN?: string };

/**
 * The hosts one login covers (#179). SITE_URL is where Google returns; LEAGUE_URL (Tech League's host) is trusted as an
 * origin and as a callbackURL, so sign-in started on the league lands back there. AUTH_COOKIE_DOMAIN puts every auth
 * cookie, the OAuth state cookie included, on the shared parent domain, so a session on one host is a session on both
 * and signing out of one signs out of both. With both unset, only SITE_URL is trusted and cookies stay host-only.
 */
export function hostOptions(env: HostEnv) {
  const trustedOrigins = [env.SITE_URL, env.LEAGUE_URL].map((url) => url?.trim()).filter((url): url is string => Boolean(url));
  const domain = env.AUTH_COOKIE_DOMAIN?.trim();
  return { trustedOrigins, ...(domain ? { advanced: { crossSubDomainCookies: { enabled: true, domain } } } : {}) };
}

/**
 * Where Better Auth finds the visitor's IP, which keys its rate limiter (#294). The auth route sets CLIENT_IP_HEADER from
 * the request it received; `x-forwarded-for` stays as the fallback. Without a header Better Auth trusts, every request
 * shares one `no-trusted-ip` bucket, and a handful of sign-ins anywhere locks everyone out.
 */
export const ipAddressOptions = { ipAddressHeaders: [CLIENT_IP_HEADER, "x-forwarded-for"] };

/** hostOptions with ipAddressOptions added under the same `advanced`, so the shared cookie domain is kept. */
export function networkOptions(env: HostEnv) {
  const { advanced, ...hosts } = hostOptions(env);
  return { ...hosts, advanced: { ...advanced, ipAddress: ipAddressOptions } };
}

/**
 * The endpoints every open member page calls: its session, its Convex token, and the keys Convex fetches to check that
 * token. They only read, so they skip the rate limit (#269). Counting each one cost three more Convex calls (read the
 * counter, read it again, write it), which was most of the deployment's monthly function calls. Convex also fetches the
 * keys from its own public URL to check every member's token, so those fetches all come from one IP and share one bucket;
 * once it filled, Convex rejected fresh tokens and members stayed signed out after Google sign-in.
 */
export const SESSION_READS = ["/get-session", "/convex/token", "/convex/jwks", "/convex/.well-known/openid-configuration"] as const;

/**
 * The two requests a Google sign-in makes: starting it, and Google's return (#320). They skip the rate limit too. Members
 * in one room share one IP address (campus Wi-Fi, one carrier's NAT), so Better Auth's 3 per 10 seconds on `/sign-in*`
 * refused the fourth member to press "Masuk", and requests counted together write one `rateLimit` row, where concurrent
 * writes conflicted and answered 500. Google is the only sign-in, so no password is guessed on either path: the start
 * only returns Google's URL (it refuses Discord, discordAuth.ts), and the callback needs a state this site issued.
 */
export const SIGN_IN_PATHS = ["/sign-in/social", "/callback/google"] as const;

/**
 * Paths a room of members calls together (#329), out of the limit per IP for the same reasons as sign-in: starting a
 * Discord link, Discord's return, and signing out. Linking is limited per account instead (`discord.startLink`); the
 * callback needs a state that start issued; signing out only ends the caller's own session.
 */
export const ACCOUNT_PATHS = ["/link-social", "/callback/discord", "/sign-out"] as const;

/**
 * Better Auth's health check, which Uptime Kuma calls every minute straight on the Convex site URL (#472). It takes no
 * input and reads nothing, so it skips the rate limit too. Counted, it cost three more Convex calls per check, and on
 * 30 Nov 2026 it answered 429 and posted a sign-in alert while sign-in worked.
 */
export const HEALTH_CHECKS = ["/ok"] as const;

/** Every other path keeps the database rate limit per client IP, such as Better Auth's own unlink, which the site doesn't use. */
export const rateLimit = {
  enabled: true, storage: "database", window: 60, max: 60,
  customRules: Object.fromEntries([...SESSION_READS, ...SIGN_IN_PATHS, ...ACCOUNT_PATHS, ...HEALTH_CHECKS].map((path) => [path, false])),
} satisfies BetterAuthOptions["rateLimit"];

/**
 * The session and its user ride in a signed cookie for five minutes (#269), so the session and token checks an open
 * member page makes read no tables in that time. The cost: a session revoked elsewhere keeps working here until then.
 */
export const sessionCache = { cookieCache: { enabled: true, maxAge: 5 * 60 } } satisfies BetterAuthOptions["session"];

/**
 * How long a Convex token lasts (#269). Every open member tab fetches a new one before the old one expires, hidden or
 * not, and Convex then runs every query the tab watches again for the new token. An hour, against Better Auth's default
 * of 15 minutes, makes that a quarter as often. Signing out clears the token, but a copy taken earlier stays valid
 * until it expires.
 */
export const TOKEN_SECONDS = 60 * 60;

/**
 * Google is the only sign-in. Discord, once its four settings are on the deployment, can only be linked to a signed-in
 * account (discordAuth.ts), and its callback stays on SITE_URL like Google's.
 */
export const createAuth = (ctx: GenericCtx<DataModel>) => {
  // `/link-social` runs in an HTTP action, which can write the account's try; any other context only checks (#329).
  const discord = discordAuthOptions(discordSettings(process.env), (userId) => "runMutation" in ctx
    ? ctx.runMutation(internal.discord.startLink, { userId })
    : ctx.runQuery(internal.discord.linkProblem, { userId }));
  return betterAuth({
    appName: "GDGoC IPB",
    baseURL: process.env.SITE_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    ...networkOptions({ SITE_URL: process.env.SITE_URL, LEAGUE_URL: process.env.LEAGUE_URL, AUTH_COOKIE_DOMAIN: process.env.AUTH_COOKIE_DOMAIN }),
    database: authComponent.adapter(ctx),
    socialProviders: {
      ...process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          prompt: "select_account" as const,
        },
      } : {},
      ...discord.socialProviders,
    },
    account: { encryptOAuthTokens: true, accountLinking: discord.accountLinking },
    hooks: { before: discord.before },
    session: sessionCache,
    rateLimit,
    plugins: [convex({ authConfig, jwks: process.env.JWKS, jwt: { expirationSeconds: TOKEN_SECONDS } })],
  });
};

/**
 * The token signing key in use, as JSON for the deployment's JWKS variable (#269). With JWKS set, minting a Convex token
 * reads no table, and Convex checks tokens against the key in auth.config.ts instead of fetching /convex/jwks for each
 * new token. This returns the key already in the table, never a new one, so tokens issued before the switch stay valid:
 * `npx convex run auth:getLatestJwks | npx convex env set JWKS`.
 */
export const getLatestJwks = internalAction({ args: {}, handler: async (ctx) => await createAuth(ctx).api.getLatestJwks() });

export const configuration = query({
  args: {},
  handler: () => ({ googleEnabled: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) }),
});

export const viewer = query({
  args: {},
  handler: async (ctx) => {
    const user = await authComponent.safeGetAuthUser(ctx);
    if (!user) return null;
    const profile = await ctx.db.query("memberProfiles").withIndex("by_owner", (q) => q.eq("ownerId", user._id)).unique();
    const role = roleOf(user.email, user.emailVerified, profile);
    const reviews = user.emailVerified && (await permissionsOf(ctx, { user, profile, role, active: isActive(role, profile) })).has("appreciations.review");
    return {
      id: user._id, name: profile?.fullName || user.name, email: user.email, memberType: profile?.memberType ?? null,
      // Apresiasi review (`appreciations.review`), which the editor and the hub show reviewers.
      isAdmin: reviews,
      // Owners finish the kenalan whatever the member oprec says (memberOprec.admitCompletion), so onboarding asks.
      owner: isOwner(user.email, user.emailVerified),
    };
  },
});
