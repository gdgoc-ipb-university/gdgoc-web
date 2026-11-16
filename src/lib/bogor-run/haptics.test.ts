import { afterEach, describe, expect, it, vi } from "vitest";
import { buzz, CRASH_BUZZ } from "./haptics";

afterEach(() => { vi.unstubAllGlobals(); });

describe("crash buzz", () => {
  it("is one short vibration", () => {
    expect(CRASH_BUZZ).toBeGreaterThan(0);
    expect(CRASH_BUZZ).toBeLessThan(100);
  });

  it("asks the browser once and reports what it said", () => {
    const vibrate = vi.fn(() => true);
    vi.stubGlobal("navigator", { vibrate });
    expect(buzz(CRASH_BUZZ)).toBe(true);
    expect(vibrate.mock.calls).toEqual([[CRASH_BUZZ]]);
    vibrate.mockReturnValue(false); // no user gesture yet, or blocked by a permissions policy
    expect(buzz(CRASH_BUZZ)).toBe(false);
  });

  it("does nothing where there is no Vibration API, and never throws", () => {
    vi.stubGlobal("navigator", {}); // Safari on iOS
    expect(buzz(CRASH_BUZZ)).toBe(false);
    vi.stubGlobal("navigator", { vibrate: () => { throw new Error("blocked"); } });
    expect(buzz(CRASH_BUZZ)).toBe(false);
    vi.stubGlobal("navigator", undefined); // the server render
    expect(buzz(CRASH_BUZZ)).toBe(false);
  });
});
