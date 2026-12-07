/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { leagueSeason, type LeagueTrack } from "../src/lib/league-team";

// The bot API's look-ups by Discord ID (#630, #450): only for an ID linked to an active account, and never a list.

const modules = import.meta.glob("./**/*.ts");
const key = "bot-key-0123456789abcdef";

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return t; }
type T = ReturnType<typeof setup>;

function get(t: T, path: string, authorization: string | null = `Bearer ${key}`) {
  return t.fetch(path, { headers: authorization === null ? {} : { Authorization: authorization } });
}

type Options = { member?: boolean; onboarded?: boolean; deactivated?: boolean; discordId?: string };
/** An account with a verified email, linked to `discordId` when given: an onboarded member unless `member: false`. */
async function account(t: T, email: string, { member = true, onboarded = true, deactivated = false, discordId }: Options = {}) {
  const user = await t.mutation(components.betterAuth.adapter.create, {
    input: { model: "user", data: { name: email.split("@")[0], email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } },
  });
  const ownerId = user._id as string;
  await t.run(async (ctx) => {
    if (member) await ctx.db.insert("memberProfiles", {
      ownerId, fullName: `Nama ${email.split("@")[0]}`, campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: onboarded ? 6 : 3, revision: 1, updatedAt: Date.now(), memberType: "member",
      ...(onboarded ? { completedAt: Date.now() } : {}), ...(deactivated ? { deactivatedAt: Date.now() } : {}),
    });
    if (discordId) await ctx.db.insert("discordLinks", { ownerId, discordId, username: `user${discordId}`, linkedAt: Date.now(), joinStatus: "joined", attempts: 1 });
  });
  return ownerId;
}

/** A team of this season (or `season`) with these accounts in it. */
function team(t: T, track: LeagueTrack, owners: string[], { season = leagueSeason as string, withdrawn = false } = {}) {
  return t.run(async (ctx): Promise<Id<"leagueTeams">> => {
    const teamId = await ctx.db.insert("leagueTeams", {
      season, name: `Tim ${track}`, track, code: "ABCDEF", inviteToken: "GHJKMN", captainId: owners[0], createdBy: owners[0], createdAt: Date.now(), updatedAt: Date.now(),
      ...(withdrawn ? { withdrawnAt: Date.now() } : {}),
    });
    for (const ownerId of owners) await ctx.db.insert("leagueTeamMembers", { teamId, season, ownerId, joinedAt: Date.now() });
    return teamId;
  });
}

const ids = { member: "111111111111111111", participant: "222222222222222222", nobody: "333333333333333333", deactivated: "444444444444444444", forming: "555555555555555555" };
const notLinked = { linked: false, member: false, league: null };

beforeEach(() => {
  vi.stubEnv("BOT_READ_KEY", key);
  vi.stubEnv("SITE_URL", "https://staging.example");
  vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com");
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /bot/v1/discord/<id>/status", () => {
  async function world() {
    const t = setup();
    const member = await account(t, "anggota@example.com", { discordId: ids.member });
    const participant = await account(t, "peserta@example.com", { member: false, discordId: ids.participant });
    await team(t, "uiux", [participant]);
    return { t, member, participant };
  }
  const status = async (t: T, discordId: string) => {
    const response = await get(t, `/bot/v1/discord/${discordId}/status`);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(Object.keys(body).sort()).toEqual(["serverTime", "status"]);
    return body.status;
  };

  it("says a linked member is a member, with no team", async () => {
    const { t } = await world();
    expect(await status(t, ids.member)).toEqual({ linked: true, member: true, league: null });
  });

  it("gives a linked participant who isn't a member their team's category this season, and nothing else", async () => {
    const { t } = await world();
    expect(await status(t, ids.participant)).toEqual({ linked: true, member: false, league: { category: "uiux", categoryName: "UI/UX Design" } });
  });

  it("gives a member in a team both", async () => {
    const { t, member } = await world();
    await team(t, "software", [member]);
    expect(await status(t, ids.member)).toEqual({ linked: true, member: true, league: { category: "software", categoryName: "Software Development" } });
  });

  it("counts a linked account that hasn't finished onboarding as no member", async () => {
    const t = setup();
    await account(t, "baru@example.com", { onboarded: false, discordId: ids.forming });
    expect(await status(t, ids.forming)).toEqual({ linked: true, member: false, league: null });
  });

  it("leaves out a withdrawn team and a team of another season", async () => {
    const { t, member, participant } = await world();
    await team(t, "business", [member], { season: "2025/26" });
    expect(await status(t, ids.member)).toEqual({ linked: true, member: true, league: null });
    const [row] = await t.run((ctx) => ctx.db.query("leagueTeamMembers").withIndex("by_owner", (q) => q.eq("ownerId", participant).eq("season", leagueSeason)).collect());
    await t.run((ctx) => ctx.db.patch(row.teamId, { withdrawnAt: Date.now() }));
    expect(await status(t, ids.participant)).toEqual({ linked: true, member: false, league: null });
  });

  it("answers the same for an unlinked ID, a deactivated account and a deleted one", async () => {
    const { t, participant } = await world();
    await account(t, "nonaktif@example.com", { deactivated: true, discordId: ids.deactivated });
    expect(await status(t, ids.nobody)).toEqual(notLinked);
    expect(await status(t, ids.deactivated)).toEqual(notLinked);
    // The account gone while its link row lingers: still nothing.
    await t.mutation(components.betterAuth.adapter.deleteOne, { input: { model: "user", where: [{ field: "_id", operator: "eq", value: participant }] } });
    expect(await status(t, ids.participant)).toEqual(notLinked);
  });

  it("refuses an ID that isn't a Discord ID, and needs the key", async () => {
    const { t } = await world();
    for (const bad of ["123", "abc", `${ids.member}0000`, "%20"]) {
      const response = await get(t, `/bot/v1/discord/${bad}/status`);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "bad_request", message: "discordId must be a Discord user ID" });
    }
    expect((await get(t, `/bot/v1/discord/${ids.member}/status`, null)).status).toBe(401);
    expect((await get(t, `/bot/v1/discord/${ids.member}`)).status).toBe(404);
    expect((await get(t, "/bot/v1/discord")).status).toBe(404);
  });
});
