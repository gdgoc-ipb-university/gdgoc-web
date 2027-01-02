import { describe, expect, it } from "vitest";
import { discordLinkLimit, LINK_RETRIES, linkRetryWait, linkTriesAvailable, nextLinkTryIn } from "gdgoc-api/packages/shared/src/lib/discord";

describe("starting a Discord link, per account (#329)", () => {
  it("gives a fresh account the full bucket and refills one try every 12 seconds, up to five", () => {
    expect(linkTriesAvailable(null, 0)).toBe(discordLinkLimit.tries);
    expect(linkTriesAvailable({ tokens: 0, tokensAt: 0 }, 6_000)).toBe(0.5);
    expect(linkTriesAvailable({ tokens: 4, tokensAt: 0 }, 60_000)).toBe(5);
    expect(nextLinkTryIn(0.5)).toBe(6_000);
    expect(nextLinkTryIn(0)).toBe(12_000);
  });

  it("waits as the site asks after a 429, up to a minute, and backs off after an overloaded server", () => {
    expect(linkRetryWait(429, 12, 0)).toBe(12_000);
    expect(linkRetryWait(429, undefined, 0)).toBe(15_000);
    expect(linkRetryWait(429, 120, 0)).toBeNull();
    expect([0, 1, 2].map((attempt) => linkRetryWait(503, undefined, attempt))).toEqual([2_000, 5_000, 10_000]);
    expect(linkRetryWait(500, undefined, LINK_RETRIES)).toBeNull();
  });

  it("shows a refusal with a reason at once", () => {
    for (const status of [400, 401, 403, undefined]) expect(linkRetryWait(status, 5, 0)).toBeNull();
  });
});
