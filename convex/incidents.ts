import type { GenericCtx } from "@convex-dev/better-auth";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import {
  ALERT_WINDOW_MS, ALERTED_HEADER, alertKey, alertMessage, callbackError, hostOf, isFailureStatus, pathOf, postAlert,
  responseError, thrownError, type Failure, addIps, limiterIp,
} from "../src/lib/incident-alert";

/** How often one isolate asks the table about a failing key. Failures in between are only counted in memory. */
export const CLAIM_EVERY_MS = 60 * 1000;

/**
 * Whether to post a failure now (#303). One row per key holds its last post; within ALERT_WINDOW_MS the failure and the
 * ones the isolate held back (`held`) are added to `suppressed`, and their IPs (`ip` and `ips`) to the row's `ips`
 * (#621); the next post reports both. A post returns the IPs held back, not the failure's own, which the post shows.
 */
export const claim = internalMutation({
  args: { key: v.string(), held: v.number(), ips: v.optional(v.array(v.string())), ip: v.optional(v.string()) },
  handler: async (ctx, { key, held, ips = [], ip }) => {
    const now = Date.now();
    const row = await ctx.db.query("incidentAlerts").withIndex("by_key", (q) => q.eq("key", key)).unique();
    if (!row) {
      await ctx.db.insert("incidentAlerts", { key, lastPostedAt: now, suppressed: 0 });
      return { post: true, suppressed: held, heldIps: addIps([], ips) };
    }
    if (now - row.lastPostedAt < ALERT_WINDOW_MS) {
      await ctx.db.patch(row._id, { suppressed: row.suppressed + held + 1, ips: addIps(row.ips ?? [], [...ips, ip ?? null]) });
      return { post: false, suppressed: 0, heldIps: [] };
    }
    await ctx.db.patch(row._id, { lastPostedAt: now, suppressed: 0, ips: [] });
    return { post: true, suppressed: row.suppressed + held, heldIps: addIps(row.ips ?? [], ips) };
  },
});

type AuthHandler = (request: Request) => Promise<Response>;
type Claim = (key: string, held: number, ips: string[], ip: string | null) => Promise<{ post: boolean; suppressed: number; heldIps: string[] }>;
type Deps = { webhookUrl: string; host: string; claim: Claim; post?: (content: string) => Promise<number>; now?: () => number };

/**
 * Per isolate: when each key last asked the table, and the failures held back since. It only helps while an isolate stays
 * warm across requests; on a fresh one, each failure asks the table once.
 */
const isolateKeys = new Map<string, { claimedAt: number; held: number; ips: string[] }>();

/**
 * The auth handler with alerts: a 5xx or 429 response, a thrown error, or an OAuth callback sent to the error page for a
 * server-side reason posts to the incident channel, at most once per key every ALERT_WINDOW_MS. A successful request
 * runs no extra function. Responses Convex alerted on carry ALERTED_HEADER, so the site's route doesn't repeat them.
 */
export function alertingHandler(handler: AuthHandler, deps: Deps, keys = isolateKeys): AuthHandler {
  const now = deps.now ?? Date.now;
  const post = deps.post ?? ((content: string) => postAlert(deps.webhookUrl, content));

  async function report(failure: Failure, key: string, ip: string | null) {
    const at = now();
    const seen = keys.get(key);
    if (seen && at - seen.claimedAt < CLAIM_EVERY_MS) {
      seen.held += 1;
      seen.ips = addIps(seen.ips, [ip]);
      return;
    }
    keys.set(key, { claimedAt: at, held: 0, ips: [] });
    try {
      const { post: due, suppressed, heldIps } = await deps.claim(key, seen?.held ?? 0, seen?.ips ?? [], ip);
      if (!due) return;
      const status = await post(alertMessage({ source: "Convex", host: deps.host, failure, at, suppressed, ip, heldIps }));
      console.log(`Incident alert for ${key}: webhook answered ${status}`);
    } catch (error) {
      console.error(`Incident alert for ${key} failed: ${thrownError(error)}`);
    }
  }

  return async (request) => {
    const method = request.method;
    const path = pathOf(request.url);
    const ip = limiterIp(request.headers);
    let response: Response;
    try {
      response = await handler(request);
    } catch (error) {
      console.error(error);
      await report({ method, path, status: 500, error: thrownError(error) }, alertKey(path, 500), ip);
      return new Response(null, { status: 500, headers: { [ALERTED_HEADER]: "1" } });
    }
    const reason = callbackError(path, response);
    if (reason) {
      await report({ method, path, status: response.status, error: `callback sent the member to the error page: ${reason}` }, alertKey(path, reason), ip);
      return response;
    }
    if (!isFailureStatus(response.status)) return response;
    await report({ method, path, status: response.status, error: await responseError(response) }, alertKey(path, response.status), ip);
    const headers = new Headers(response.headers);
    headers.set(ALERTED_HEADER, "1");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };
}

/**
 * Wraps createAuth for `registerRoutes` in http.ts, so every auth route Convex serves alerts on failure, the JWKS fetch
 * Convex makes to itself included. Without INCIDENT_WEBHOOK_URL, or outside an HTTP action, it returns auth unchanged.
 */
export function withAuthAlerts<Auth extends { handler: AuthHandler }>(createAuth: (ctx: GenericCtx<DataModel>) => Auth) {
  return (ctx: GenericCtx<DataModel>): Auth => {
    const auth = createAuth(ctx);
    const webhookUrl = process.env.INCIDENT_WEBHOOK_URL?.trim();
    if (!webhookUrl || !("runMutation" in ctx)) return auth;
    const claimKey: Claim = (key, held, ips, ip) => ctx.runMutation(internal.incidents.claim, { key, held, ips, ...(ip ? { ip } : {}) });
    return { ...auth, handler: alertingHandler(auth.handler, { webhookUrl, host: hostOf(process.env.CONVEX_SITE_URL), claim: claimKey }) };
  };
}
