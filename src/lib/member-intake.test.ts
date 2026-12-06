import { describe, expect, it } from "vitest";
import { memberIntakeState } from "./member-intake";

describe("member intake 2026/27", () => {
  it.each([
    { at: "2026-11-09T23:59:59+07:00", state: "upcoming" },
    { at: "2026-11-09T17:00:00Z", state: "open" }, // 00:00 WIB on 10 November
    { at: "2026-11-20T12:00:00+07:00", state: "open" },
    { at: "2026-11-30T23:59:59+07:00", state: "open" },
    { at: "2026-12-01T00:00:00+07:00", state: "closed" },
  ])("is $state at $at, open from midnight WIB on 10 November to the end of 30 November", ({ at, state }) => {
    expect(memberIntakeState(Date.parse(at))).toBe(state);
  });
});
