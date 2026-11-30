import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hero } from "./hero";

const motion = vi.hoisted(() => ({ animated: false }));
const preloader = vi.hoisted(() => ({ finish: () => {} }));
vi.mock("./experience-provider", () => ({ useExperience: () => ({ animated: motion.animated }) }));
vi.mock("./campus-environment", () => ({ CampusEnvironment: () => null }));
vi.mock("./member-intake-popup", () => ({ MemberIntakePopup: ({ ready }: { ready: boolean }) => <output>{ready ? "popup may open" : "popup waits"}</output> }));
vi.mock("./scene-preloader", () => ({ ScenePreloader: ({ onFinish }: { onFinish: () => void }) => { preloader.finish = onFinish; return null; } }));

beforeEach(() => { vi.useFakeTimers(); motion.animated = false; });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const hero = () => document.querySelector<HTMLElement>("section.hero")!;
const decodes = () => Array.from(hero().querySelectorAll<HTMLElement>("h1 [data-decode]"), (text) => text.dataset.decode);

describe("hero", () => {
  it("titles the page with two slabs of real text, blue then red", () => {
    render(<Hero oprecOpen />);
    expect(screen.getByRole("heading", { level: 1, name: "Belajar teknologi bareng GDGoC IPB" })).toBeTruthy();
    expect(Array.from(hero().querySelectorAll("h1 .slab"), (slab) => slab.getAttribute("data-color"))).toEqual(["blue", "red"]);
    expect(hero().hasAttribute("data-revealed")).toBe(false);
  });

  it("marks itself revealed once the loading screen has gone, and decodes the two lines one after the other", () => {
    motion.animated = true;
    render(<Hero oprecOpen />);
    act(() => preloader.finish());
    expect(hero().getAttribute("data-revealed")).toBe("");
    expect(decodes()).toEqual(["wait", "wait"]);
    act(() => { vi.advanceTimersByTime(200); });
    expect(decodes()).toEqual(["run", "wait"]);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(decodes()).toEqual(["", ""]);
    // The member intake popup waits for the entrance to finish.
    expect(screen.getByRole("status").textContent).toBe("popup waits");
    act(() => { vi.advanceTimersByTime(300); });
    expect(screen.getByRole("status").textContent).toBe("popup may open");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Belajar teknologi bareng GDGoC IPB");
  });

  it("with motion off, reveals without playing anything", () => {
    render(<Hero oprecOpen />);
    act(() => preloader.finish());
    expect(hero().getAttribute("data-revealed")).toBe("");
    expect(decodes()).toEqual(["", ""]);
    expect(screen.getByRole("status").textContent).toBe("popup waits");
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByRole("status").textContent).toBe("popup may open");
  });
});

describe("hero while the member oprec is closed (#464)", () => {
  it("leads to the ways to join instead of the sign-up, and keeps the intake popup shut", () => {
    render(<Hero oprecOpen={false} />);
    expect(screen.queryByRole("link", { name: /Gabung member/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Cara bergabung/ }).getAttribute("href")).toBe("/bergabung");
    act(() => preloader.finish());
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByRole("status").textContent).toBe("popup waits");
  });

  it("asks members to join while it is open", () => {
    render(<Hero oprecOpen />);
    expect(screen.getByRole("link", { name: /Gabung member/ }).getAttribute("href")).toBe("/dashboard");
  });
});
