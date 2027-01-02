import { describe, expect, it } from "vitest";
import { parseActivityPush, parseChannelPush, parseFactPush, parseImport, parseTeacherPush } from "gdgoc-api/packages/shared/src/lib/gogo-sync";

const teacherId = "123456789012345678";
const admin = "223456789012345678";
const fact = { kind: "fact", text: "Nongkrong tiap Jumat sore", topic: "acara", source: "member", teacherId: null, triggers: [], pinned: false };
const dated = { ...fact, createdAt: 1, lastUsedAt: 2 };
const chat = { kind: "chat", discordId: null };

describe("parseFactPush", () => {
  it("reads every kind of change, naming a fact by id or by ref, ignoring fields it doesn't know", () => {
    expect(parseFactPush({ changes: [
      { op: "create", ref: "1f0c2b3a-0000-4000-8000-000000000000", fact: { ...dated, extra: 1 }, by: chat },
      { op: "update", ref: "1f0c2b3a-0000-4000-8000-000000000000", baseVersion: 0, fact, by: { kind: "teacher", discordId: teacherId } },
      { op: "delete", id: "k57abc", baseVersion: 5, reason: "expired", by: { kind: "gogo", discordId: null } },
      { op: "touch", id: "k57abc", lastUsedAt: 9 },
    ] })).toEqual({ ok: true, value: [
      { op: "create", ref: "1f0c2b3a-0000-4000-8000-000000000000", fact: dated, by: { kind: "chat", discordId: null } },
      { op: "update", ref: "1f0c2b3a-0000-4000-8000-000000000000", baseVersion: 0, fact, by: { kind: "teacher", discordId: teacherId } },
      { op: "delete", id: "k57abc", baseVersion: 5, reason: "expired", by: { kind: "gogo", discordId: null } },
      { op: "touch", id: "k57abc", lastUsedAt: 9 },
    ] });
  });

  it("names the first field that's wrong", () => {
    const cases: [unknown, string][] = [
      [[], "body must be an object"],
      [{}, "changes must be an array"],
      [{ changes: Array(101).fill({ op: "touch", id: "a", lastUsedAt: 1 }) }, "changes holds at most 100"],
      [{ changes: [{ op: "merge" }] }, "changes[0].op must be one of create, update, delete, touch"],
      [{ changes: [{ op: "create", ref: "x", fact: dated, by: chat }] }, "changes[0].ref must be the fact's ref"],
      [{ changes: [{ op: "create", ref: "abcdefgh", fact: { ...dated, kind: "joke" }, by: chat }] }, "changes[0].fact.kind must be one of fact, rule"],
      [{ changes: [{ op: "create", ref: "abcdefgh", fact: { ...dated, source: "admin" }, by: chat }] }, "changes[0].fact.source must be one of staff, trusted, member"],
      [{ changes: [{ op: "create", ref: "abcdefgh", fact: { ...dated, createdAt: -1 }, by: chat }] }, "changes[0].fact.createdAt must be a whole number"],
      [{ changes: [{ op: "create", ref: "abcdefgh", fact: dated, by: { kind: "chat", discordId: teacherId } }] }, "changes[0].by.discordId must be null for chat"],
      [{ changes: [{ op: "update", id: "a", baseVersion: 1, fact, by: { kind: "staff", discordId: null } }] }, "changes[0].by.discordId must be a Discord id"],
      [{ changes: [{ op: "update", id: "a", baseVersion: 1.5, fact, by: chat }] }, "changes[0].baseVersion must be a whole number"],
      [{ changes: [{ op: "delete", id: "a", baseVersion: 1, reason: "bored", by: chat }] }, "changes[0].reason must be one of removed, expired, full"],
      [{ changes: [{ op: "touch", id: 5, lastUsedAt: 1 }] }, "changes[0].id must be a string"],
      [{ changes: [{ op: "touch", lastUsedAt: 1 }] }, "changes[0] must name the fact by exactly one of id or ref"],
      [{ changes: [{ op: "touch", id: "a", ref: "abcdefgh", lastUsedAt: 1 }] }, "changes[0] must name the fact by exactly one of id or ref"],
    ];
    for (const [body, message] of cases) {
      const parsed = parseFactPush(body);
      expect(parsed.ok, message).toBe(false);
      if (!parsed.ok) expect(parsed.message).toContain(message);
    }
  });
});

describe("parseTeacherPush", () => {
  it("reads allows and removes with their base versions, a name optional, and a sweep's remove without an Administrator", () => {
    expect(parseTeacherPush({ changes: [
      { op: "allow", discordId: teacherId, name: " Raka ", by: admin, baseVersion: 0 },
      { op: "allow", discordId: teacherId, by: admin, baseVersion: 1 },
      { op: "remove", discordId: teacherId, by: admin, baseVersion: 1 },
      { op: "remove", discordId: teacherId, by: null, reason: "left", baseVersion: 2 },
    ] })).toEqual({ ok: true, value: [
      { op: "allow", discordId: teacherId, name: "Raka", by: admin, baseVersion: 0 },
      { op: "allow", discordId: teacherId, name: null, by: admin, baseVersion: 1 },
      { op: "remove", discordId: teacherId, by: admin, baseVersion: 1 },
      { op: "remove", discordId: teacherId, by: null, baseVersion: 2 },
    ] });
  });

  it("refuses a malformed id, a missing base version, or no Administrator without a reason", () => {
    expect(parseTeacherPush({ changes: [{ op: "allow", discordId: "raka", by: admin, baseVersion: 0 }] })).toEqual({ ok: false, message: "changes[0].discordId must be a Discord id" });
    expect(parseTeacherPush({ changes: [{ op: "allow", discordId: teacherId, by: admin }] })).toMatchObject({ ok: false, message: expect.stringContaining("changes[0].baseVersion") });
    expect(parseTeacherPush({ changes: [{ op: "allow", discordId: teacherId, by: null, baseVersion: 0 }] })).toEqual({ ok: false, message: "changes[0].by must be a Discord id" });
    expect(parseTeacherPush({ changes: [{ op: "remove", discordId: teacherId, by: null, baseVersion: 0 }] })).toEqual({ ok: false, message: "changes[0].by may be null only with reason left" });
  });
});

describe("parseChannelPush", () => {
  it("reads the channel list and refuses repeats and bad ids", () => {
    expect(parseChannelPush({ channels: [{ id: "1571107405788618853", name: " ngobrol ", category: "", position: 3, envChat: true }] }))
      .toEqual({ ok: true, value: [{ id: "1571107405788618853", name: "ngobrol", category: null, position: 3, envChat: true }] });
    const twice = { id: "1571107405788618853", name: "a", category: null, position: 1, envChat: false };
    expect(parseChannelPush({ channels: [twice, twice] })).toEqual({ ok: false, message: "channels[1].id is listed twice" });
    expect(parseChannelPush({ channels: [{ ...twice, id: "general" }] })).toEqual({ ok: false, message: "channels[0].id must be a Discord id" });
  });
});

describe("parseActivityPush", () => {
  const now = Date.parse("2026-11-23T20:00:00+07:00");
  const use = { used: 1, cap: 10 };
  const limits = { answers: use, chimeIns: use, digests: use, triage: use };
  const counts = { answers: 1, chimeIns: 0, reactions: 2, requests: 3, limited: 0, learned: 1, costMicroUsd: 300 };

  it("takes today and seven days back, DMs together, with limits or without", () => {
    const parsed = parseActivityPush({ days: [{ day: "2026-11-16", channels: [{ channelId: "dm", ...counts }], limits }, { day: "2026-11-23", channels: [] }] }, now);
    expect(parsed).toEqual({ ok: true, value: { days: [{ day: "2026-11-16", channels: [{ channelId: "dm", ...counts }], limits }, { day: "2026-11-23", channels: [], limits: null }], skipped: [] } });
  });

  it("skips real days outside the window and lists them, instead of refusing the rest", () => {
    expect(parseActivityPush({ days: [{ day: "2026-11-15", channels: [], limits }, { day: "2026-11-24", channels: [] }, { day: "2026-11-23", channels: [] }] }, now))
      .toEqual({ ok: true, value: { days: [{ day: "2026-11-23", channels: [], limits: null }], skipped: ["2026-11-15", "2026-11-24"] } });
  });

  it("refuses a malformed day, negative counts and half-given limits", () => {
    expect(parseActivityPush({ days: [{ day: "23-11-2026", channels: [] }] }, now)).toEqual({ ok: false, message: "days[0].day must be a WIB day, YYYY-MM-DD" });
    expect(parseActivityPush({ days: [{ day: "2026-11-23", channels: [{ channelId: "dm", ...counts, answers: -1 }] }] }, now)).toMatchObject({ ok: false, message: expect.stringContaining("channels[0].answers") });
    expect(parseActivityPush({ days: [{ day: "2026-11-23", channels: [], limits: { ...limits, triage: undefined } }] }, now)).toMatchObject({ ok: false, message: "days[0].limits.triage must be an object" });
  });
});

describe("parseImport", () => {
  it("reads facts with their dates and teachers with or without a name or who allowed them", () => {
    expect(parseImport({ facts: [{ ref: "abcdefgh", fact: dated }], teachers: [{ discordId: teacherId, name: null, allowedAt: 5, by: null }, { discordId: teacherId, allowedAt: 6 }] }))
      .toEqual({ ok: true, value: { facts: [{ ref: "abcdefgh", fact: dated }], teachers: [{ discordId: teacherId, name: null, allowedAt: 5, by: null }, { discordId: teacherId, name: null, allowedAt: 6, by: null }] } });
    expect(parseImport({ facts: Array(301).fill({ ref: "abcdefgh", fact: dated }), teachers: [] })).toEqual({ ok: false, message: "facts holds at most 300" });
  });
});
