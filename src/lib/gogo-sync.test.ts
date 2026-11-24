import { describe, expect, it } from "vitest";
import { parseFactPush, parseTeacherPush } from "./gogo-sync";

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
