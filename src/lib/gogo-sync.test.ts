import { describe, expect, it } from "vitest";
import { parseFactPush, parseTeacherPush } from "./gogo-sync";

const teacherId = "123456789012345678";
const fact = { text: "Nongkrong tiap Jumat sore", topic: "acara", source: "member", teacherId: null, triggers: [], pinned: false };
const dated = { ...fact, createdAt: 1, lastUsedAt: 2 };
const chat = { kind: "chat", discordId: null };

describe("parseFactPush", () => {
  it("reads every kind of change, ignoring fields it doesn't know", () => {
    expect(parseFactPush({ changes: [
      { op: "create", ref: "1f0c2b3a-0000-4000-8000-000000000000", fact: { ...dated, extra: 1 }, by: chat },
      { op: "update", id: "k57abc", baseVersion: 4, fact, by: { kind: "teacher", discordId: teacherId } },
      { op: "delete", id: "k57abc", baseVersion: 5, reason: "expired", by: { kind: "gogo", discordId: null } },
      { op: "touch", id: "k57abc", lastUsedAt: 9 },
    ] })).toEqual({ ok: true, value: [
      { op: "create", ref: "1f0c2b3a-0000-4000-8000-000000000000", fact: dated, by: { kind: "chat", discordId: null } },
      { op: "update", id: "k57abc", baseVersion: 4, fact, by: { kind: "teacher", discordId: teacherId } },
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
      [{ changes: [{ op: "create", ref: "abcdefgh", fact: { ...dated, source: "admin" }, by: chat }] }, "changes[0].fact.source must be one of staff, trusted, member"],
      [{ changes: [{ op: "create", ref: "abcdefgh", fact: { ...dated, createdAt: -1 }, by: chat }] }, "changes[0].fact.createdAt must be a whole number"],
      [{ changes: [{ op: "create", ref: "abcdefgh", fact: dated, by: { kind: "chat", discordId: teacherId } }] }, "changes[0].by.discordId must be null for chat"],
      [{ changes: [{ op: "update", id: "a", baseVersion: 1, fact, by: { kind: "staff", discordId: null } }] }, "changes[0].by.discordId must be a Discord id"],
      [{ changes: [{ op: "update", id: "a", baseVersion: 1.5, fact, by: chat }] }, "changes[0].baseVersion must be a whole number"],
      [{ changes: [{ op: "delete", id: "a", baseVersion: 1, reason: "bored", by: chat }] }, "changes[0].reason must be one of removed, expired, full"],
      [{ changes: [{ op: "touch", id: 5, lastUsedAt: 1 }] }, "changes[0].id must be a string"],
    ];
    for (const [body, message] of cases) {
      const parsed = parseFactPush(body);
      expect(parsed.ok, message).toBe(false);
      if (!parsed.ok) expect(parsed.message).toContain(message);
    }
  });
});

describe("parseTeacherPush", () => {
  it("reads allows and removes, with an optional name", () => {
    expect(parseTeacherPush({ changes: [
      { op: "allow", discordId: teacherId, name: " Raka ", by: "223456789012345678" },
      { op: "allow", discordId: teacherId, by: "223456789012345678" },
      { op: "remove", discordId: teacherId, by: "223456789012345678" },
    ] })).toEqual({ ok: true, value: [
      { op: "allow", discordId: teacherId, name: "Raka", by: "223456789012345678" },
      { op: "allow", discordId: teacherId, name: null, by: "223456789012345678" },
      { op: "remove", discordId: teacherId, by: "223456789012345678" },
    ] });
  });

  it("refuses a malformed id or a missing Administrator", () => {
    expect(parseTeacherPush({ changes: [{ op: "allow", discordId: "raka", by: "223456789012345678" }] })).toEqual({ ok: false, message: "changes[0].discordId must be a Discord id" });
    expect(parseTeacherPush({ changes: [{ op: "remove", discordId: teacherId }] })).toEqual({ ok: false, message: "changes[0].by must be a Discord id" });
  });
});
