import { describe, expect, it } from "vitest";
import { leaderInitial, team } from "./team";

describe("team page", () => {
  it("keeps the copy free of em dashes", () => {
    expect(JSON.stringify(team)).not.toContain("—");
  });

  it("falls back to the role's letter while a name is not set", () => {
    expect(leaderInitial({ name: "dika", role: "Lead" })).toBe("D");
    expect(leaderInitial({ name: null, role: "Co-Lead" })).toBe("C");
  });
});
