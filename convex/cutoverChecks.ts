import type { QueryCtx } from "./_generated/server";
import { getLatestJwks, onCreate, onDelete } from "./auth";
import { read } from "./botApi";
import { clock } from "./leaguePayments";
import { download, request } from "./leagueUploads";
import { stop } from "./viewAs";
import { skipCron } from "./cronTasks";
import { build, type Build } from "./cutoverBuild";

export type Deployment = Build & { cronGuard: boolean; cronsPaused: boolean; paymentHeld: boolean };

// Check the registrations actually installed by the bundle, not an environment mode.
const probes = [clock, request, stop, download, read, getLatestJwks, onCreate, onDelete];

export function deployment(): Deployment {
  if (!build || !/^[a-f0-9]{40}$/.test(build.revision) || !/^[a-f0-9]{64}$/.test(build.cycle)) throw Error("Unreviewed deployment");
  const { target, mode } = build;
  const [cloud, site] = {
    staging: ["https://proficient-bandicoot-256.convex.cloud", "https://proficient-bandicoot-256.convex.site"],
    production: ["https://convex.gdgocipb.com", "https://convex-site.gdgocipb.com"],
  }[target];
  if (process.env.CONVEX_CLOUD_URL !== cloud || process.env.CONVEX_SITE_URL !== site) throw Error("Wrong deployment");
  if (!probes.every((fn) => ("cutoverBarrier" in fn ? fn.cutoverBarrier : undefined) === (mode === "live" ? undefined : mode))) {
    throw Error("Incomplete barrier");
  }
  const cronsPaused = process.env.CRONS_PAUSED === "true";
  const paymentHeld = ["payment", "all"].includes(process.env.LEAGUE_MAINTENANCE ?? "") &&
    !process.env.LEAGUE_MAINTENANCE_FROM && !process.env.LEAGUE_MAINTENANCE_UNTIL;
  return { ...build, cronGuard: skipCron() === cronsPaused, cronsPaused, paymentHeld };
}

// Longest delay: 1h (Discord 429 cap and view expiry). Discord backoff and Gogo retries
// take at most 30m per hop, role reconcile 220s, board refresh 10s, payment retry 5s;
// other jobs run immediately. Each retry creates a fresh row. Six hours leaves room
// for action runtime and queueing; operators must check older history separately.
const jobWindowMs = 6 * 60 * 60_000;

// Check creation time, not due time: future jobs still block.
// A read-limit error stops the controller; never infer idle from a partial page.
export async function jobsClear(ctx: QueryCtx) {
  const work = await ctx.db.system.query("_scheduled_functions")
    .withIndex("by_creation_time", (q) => q.gt("_creationTime", Date.now() - jobWindowMs))
    .filter((q) => q.and(
      q.neq(q.field("state.kind"), "success"), q.neq(q.field("state.kind"), "canceled"),
    )).first();
  return !work;
}

export async function paymentsClear(ctx: QueryCtx) {
  for (const state of ["claimed", "pending"] as const) {
    if (await ctx.db.query("leaguePayments").withIndex("by_status", (q) => q.eq("status", state)).first()) return false;
  }
  return !(await ctx.db.query("leaguePaymentEvents").withIndex("by_outcome", (q) => q.eq("outcome", "received")).first());
}
