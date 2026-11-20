import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { motionStorageKey, reducedMotionQuery } from "@/lib/motion";
import { ExperienceProvider, useExperience } from "./experience-provider";
import { MotionSwitch } from "./motion-switch";

const lenis = vi.hoisted(() => ({ created: 0, destroyed: 0 }));
vi.mock("lenis", () => ({ default: class { constructor() { lenis.created += 1; } destroy() { lenis.destroyed += 1; } start() {} stop() {} } }));

let systemReduced = false;
let reducedListeners: (() => void)[] = [];

beforeEach(() => {
  systemReduced = false; reducedListeners = []; lenis.created = 0; lenis.destroyed = 0;
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
  delete document.documentElement.dataset.motion;
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() { return query === reducedMotionQuery ? systemReduced : query === "(pointer: fine)"; },
    addEventListener: (_: string, listener: () => void) => { if (query === reducedMotionQuery) reducedListeners.push(listener); },
    removeEventListener() {},
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function Probe() {
  const { animated, forced } = useExperience();
  return <output>{animated ? "moving" : "still"}{forced ? " forced" : ""}</output>;
}
const mount = () => render(<ExperienceProvider><Probe /><MotionSwitch /></ExperienceProvider>);
const state = () => screen.getByRole("status").textContent;
const motionSwitch = () => screen.getByRole("switch", { name: "Animasi" });

describe("the site's motion state", () => {
  it("follows the system setting while the visitor has made no choice, and writes it on <html>", () => {
    mount();
    expect(state()).toBe("moving");
    expect(document.documentElement.dataset.motion).toBe("on");
    expect(lenis.created).toBe(1);
    systemReduced = true;
    act(() => reducedListeners.forEach((listener) => listener()));
    expect(state()).toBe("still");
    expect(document.documentElement.dataset.motion).toBe("off");
    expect(lenis.destroyed).toBe(1);
  });

  it("lets the switch turn motion off, remembers it, and stops smooth scrolling", async () => {
    mount();
    expect(motionSwitch().getAttribute("aria-checked")).toBe("true");
    await userEvent.click(motionSwitch());
    expect(state()).toBe("still");
    expect(motionSwitch().getAttribute("aria-checked")).toBe("false");
    expect(window.localStorage.getItem(motionStorageKey)).toBe("off");
    expect(document.documentElement.dataset.motion).toBe("off");
    expect(lenis.destroyed).toBe(1);
    cleanup();
    mount();
    expect(state()).toBe("still");
  });

  it("lets a stored choice of on win over the system's reduced-motion setting", async () => {
    systemReduced = true;
    mount();
    expect(state()).toBe("still");
    await userEvent.click(motionSwitch());
    expect(state()).toBe("moving");
    expect(window.localStorage.getItem(motionStorageKey)).toBe("on");
  });

  it("keeps ?motion=off still whatever is stored, with the switch disabled", () => {
    window.localStorage.setItem(motionStorageKey, "on");
    window.history.replaceState(null, "", "/?motion=off");
    mount();
    expect(state()).toBe("still forced");
    expect(motionSwitch().hasAttribute("disabled")).toBe(true);
    expect(lenis.created).toBe(0);
  });

  it("follows a choice made in another tab", () => {
    mount();
    window.localStorage.setItem(motionStorageKey, "off");
    act(() => { window.dispatchEvent(new StorageEvent("storage", { key: motionStorageKey })); });
    expect(state()).toBe("still");
  });

  it("still switches for the visit when storage is blocked", async () => {
    const blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    mount();
    await userEvent.click(motionSwitch());
    expect(state()).toBe("still");
    blocked.mockRestore();
  });
});
