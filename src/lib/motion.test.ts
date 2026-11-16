import { describe, expect, it } from "vitest";
import { motionBootScript, motionStorageKey, reducedMotionQuery, resolveMotion } from "./motion";

describe("the motion rule", () => {
  it("follows the system setting when the visitor has made no choice", () => {
    expect(resolveMotion({ search: "", stored: null, systemReduced: false })).toBe(true);
    expect(resolveMotion({ search: "", stored: null, systemReduced: true })).toBe(false);
    expect(resolveMotion({ search: "", stored: "sometimes", systemReduced: true })).toBe(false);
  });

  it("lets the visitor's choice win over the system setting, both ways", () => {
    expect(resolveMotion({ search: "", stored: "on", systemReduced: true })).toBe(true);
    expect(resolveMotion({ search: "", stored: "off", systemReduced: false })).toBe(false);
  });

  it("keeps ?motion=off as the still mode whatever was chosen", () => {
    expect(resolveMotion({ search: "?motion=off", stored: "on", systemReduced: false })).toBe(false);
    expect(resolveMotion({ search: "?webgl=off&motion=off", stored: null, systemReduced: false })).toBe(false);
    expect(resolveMotion({ search: "?motion=on", stored: null, systemReduced: true })).toBe(false);
    expect(resolveMotion({ search: "?emotion=off", stored: null, systemReduced: false })).toBe(true);
  });
});

/** Runs the inline script against a made-up page and returns the `data-motion` it wrote. */
function boot({ search = "", stored = null as string | null, systemReduced = false, storage = true }) {
  const dataset: Record<string, string> = {};
  const localStorage = { getItem: (key: string) => { if (!storage) throw new Error("blocked"); return key === motionStorageKey ? stored : null; } };
  const matchMedia = (query: string) => ({ matches: query === reducedMotionQuery && systemReduced });
  new Function("document", "location", "localStorage", "matchMedia", motionBootScript)({ documentElement: { dataset } }, { search }, localStorage, matchMedia);
  return dataset.motion;
}

describe("the script that runs before the first paint", () => {
  it("writes the same answer as the rule for every case", () => {
    for (const search of ["", "?motion=off", "?webgl=off&motion=off", "?emotion=off"])
      for (const stored of [null, "on", "off", "sometimes"])
        for (const systemReduced of [false, true])
          expect(boot({ search, stored, systemReduced }), JSON.stringify({ search, stored, systemReduced }))
            .toBe(resolveMotion({ search, stored, systemReduced }) ? "on" : "off");
  });

  it("falls back to the system setting when storage is blocked", () => {
    expect(boot({ storage: false })).toBe("on");
    expect(boot({ storage: false, systemReduced: true })).toBe("off");
  });
});
