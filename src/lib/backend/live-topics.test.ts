import { describe, expect, it } from "vitest";
import { liveTopics } from "./live-topics";

describe("API change notices", () => {
  it("keeps guests, skipped reads and reads without a producer off the socket", () => {
    expect(liveTopics("bogorRun:leaderboard", {}, {}, undefined)).toEqual([]);
    expect(liveTopics("leaguePayments:current", {}, { status: "pending" }, undefined, "team1")).toEqual([]);
    expect(liveTopics("techSupport:queue", "skip", undefined, "staff")).toEqual([]);
    expect(liveTopics("leaguePayments:staffPayments", {}, {}, "staff", "team1")).toEqual([]);
    expect(liveTopics("techSupport:mine", {}, {}, "member")).toEqual([]);
  });

  it("watches a view ending on the actor's account only while the banner is present", () => {
    expect(liveTopics("viewAs:current", {}, { mode: "user" }, "actor")).toEqual([{ topic: "member:actor", query: "viewAs.current" }]);
    expect(liveTopics("viewAs:current", {}, null, "actor")).toEqual([]);
  });

  it("uses the resolved flag task ID for slugs and refreshes the staff list on the same attempt", () => {
    const notice = [{ topic: "challenge:task1", query: "assignments.get" }];
    const args = { id: "old-slug" };
    for (const key of [{ id: "task1" }, { _id: "task1" }]) {
      expect(liveTopics("assignments:get", args, { assignment: { ...key, kind: "flag" } }, "student")).toEqual(notice);
    }
    expect(liveTopics("flags:solves", { id: "task1", page: 2 }, {}, "staff")).toEqual(notice);
    expect(liveTopics("assignments:get", args, { assignment: { _id: "task2", kind: "submission" } }, "student")).toEqual([]);
    expect(liveTopics("assignments:get", args, null, "student")).toEqual([]);
  });

  it("never mistakes a payment, member or withdrawal request for the participant's team", () => {
    const team = { _id: "team1", members: [{ _id: "member1" }] };
    const notice = [{ topic: "team:team1", query: "league.mine" }];
    expect(liveTopics("league:mine", {}, { team }, "member")).toEqual(notice);
    expect(liveTopics("league:mine", {}, { team: { id: "team1" } }, "member")).toEqual(notice);
    expect(liveTopics("league:mine", {}, { team: null }, "member", "oldTeam")).toEqual([]);
    expect(liveTopics("leaguePayments:current", {}, { _id: "attempt" }, "member")).toEqual([]);
    expect(liveTopics("leagueWithdrawals:current", {}, { team: { _id: "request" } }, "member", team._id))
      .toEqual([{ topic: "team:team1", query: "leagueWithdrawals.current" }]);
  });

  it("keeps listening before the first code but only polls in-flight payments on disconnect", () => {
    const watch = (status: string | null) => liveTopics("leaguePayments:current", {}, status && { status }, "captain", "team1");
    const payment = { topic: "team:team1", query: "leaguePayments.current" };
    for (const status of ["claimed", "pending"]) expect(watch(status)).toEqual([{ ...payment, paymentCodeLive: true }]);
    for (const status of [null, "paid", "expired", "failed"]) expect(watch(status)).toEqual([{ ...payment, paymentCodeLive: false }]);
  });

  it.each([
    ["flags:board", "board:challenge", "flags.board"],
    ["bogorRun:board", "board:run", "bogorRun.board"],
    ["bogorRun:leaderboard", "board:run", "bogorRun.leaderboard"],
    ["leagueDocuments:current", "team:team1", "leagueDocuments.current"],
    ["leagueSubmissions:current", "team:team1", "leagueSubmissions.current"],
    ["leagueDocuments:reviewTeams", "staff:documents", "leagueDocuments.reviewTeams"],
    ["leagueDocuments:reviewTeam", "staff:documents", "leagueDocuments.reviewTeam"],
    ["leagueWithdrawals:staffList", "staff:withdrawals", "leagueWithdrawals.staffList"],
    ["techSupport:queue", "staff:support", "techSupport.queue"],
  ])("routes %s independently of filters and pagination", (name, topic, query) => {
    expect(liveTopics(name, { page: 2 }, {}, "member", "team1")).toEqual([{ topic, query }]);
  });

  it.each(["teams", "summary"])("updates staff %s from both review queues", (read) => {
    const query = `leagueStaff.${read}`;
    expect(liveTopics(`leagueStaff:${read}`, {}, {}, "staff")).toEqual([{ topic: "staff:documents", query }, { topic: "staff:withdrawals", query }]);
  });
});
