import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScenePreloader } from "./scene-preloader";

const motion = vi.hoisted(() => ({ animated: false }));
vi.mock("./experience-provider", () => ({ useExperience: () => ({ animated: motion.animated }) }));

beforeEach(() => {
  vi.useFakeTimers();
  motion.animated = false;
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute("open"); });
  // jsdom lays nothing out: give the dialog a 1280 x 720 screen.
  Object.defineProperty(HTMLDialogElement.prototype, "clientWidth", { configurable: true, value: 1280 });
  Object.defineProperty(HTMLDialogElement.prototype, "clientHeight", { configurable: true, value: 720 });
});
afterEach(() => { cleanup(); vi.useRealTimers(); document.body.style.overflow = ""; });

const dialog = () => document.querySelector<HTMLDialogElement>("dialog.scene-preloader");
const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe("loading screen", () => {
  it("is a modal dialog with the name and the status as real text, and decoration hidden", () => {
    render(<ScenePreloader status="loading" />);
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledOnce();
    expect(document.body.style.overflow).toBe("hidden");
    expect(screen.getByRole("heading", { name: "GDGoC IPB", hidden: true })).toBeTruthy();
    expect(screen.getByRole("status", { hidden: true }).textContent).toBe("Menyiapkan kampus 3D");
    for (const part of [".pixel-clusters", ".pixel-mark", ".preloader-stage", ".decode-fx"])
      expect(dialog()!.querySelector(part)?.closest("[aria-hidden='true']")).toBeTruthy();
    expect(dialog()!.querySelectorAll(".pixel-mark i")).toHaveLength(54);
    expect(dialog()!.querySelector(".preloader-dino svg")).toBeTruthy();
  });

  it("with motion off, plays nothing and closes as soon as the scene is ready", () => {
    const onFinish = vi.fn();
    const { rerender } = render(<ScenePreloader status="loading" onFinish={onFinish} />);
    tick(5000);
    expect(dialog()!.hasAttribute("data-play")).toBe(false);
    rerender(<ScenePreloader status="ready" onFinish={onFinish} />);
    tick(20);
    expect(dialog()).toBeNull();
    expect(onFinish).toHaveBeenCalledOnce();
    expect(document.body.style.overflow).toBe("");
  });

  it("skips the intro when the scene is already ready, and dissolves in blocks", () => {
    motion.animated = true;
    const onFinish = vi.fn();
    render(<ScenePreloader status="ready" onFinish={onFinish} />);
    tick(20);
    expect(dialog()!.dataset.play).toBe("skip");
    tick(20);
    expect(dialog()!.classList.contains("is-revealing")).toBe(true);
    expect(dialog()!.querySelectorAll(".preloader-cells i")).toHaveLength(16 * 9);
    expect(onFinish).not.toHaveBeenCalled();
    // A shorter dissolve than after the intro: the scene was ready, so the screen does not linger.
    tick(380);
    expect(dialog()).toBeNull();
    expect(onFinish).toHaveBeenCalledOnce();
  });

  it("plays the intro while the scene loads, keeps the text, and lets the mark form before it dissolves", () => {
    motion.animated = true;
    const { rerender } = render(<ScenePreloader status="loading" />);
    tick(590);
    expect(dialog()!.hasAttribute("data-play")).toBe(false);
    tick(20);
    expect(dialog()!.dataset.play).toBe("intro");
    const [name, state] = Array.from(dialog()!.querySelectorAll<HTMLElement>("[data-decode]"));
    expect([name.dataset.decode, state.dataset.decode]).toEqual(["wait", "wait"]);
    tick(400);
    expect(state.dataset.decode).toBe("run");
    expect(state.querySelector(".decode-text")!.textContent).toBe("Menyiapkan kampus 3D");
    expect(name.querySelector(".decode-text")!.textContent).toBe("GDGoC");
    // Ready half a second into the intro: the intro is not cut short, and the screen waits for the mark.
    rerender(<ScenePreloader status="ready" />);
    tick(120);
    expect(dialog()!.dataset.play).toBe("intro");
    expect(dialog()!.classList.contains("is-revealing")).toBe(false);
    tick(800);
    expect(dialog()!.classList.contains("is-revealing")).toBe(true);
    expect([name.dataset.decode, state.dataset.decode]).toEqual(["", ""]);
    tick(640);
    expect(dialog()).toBeNull();
  });

  it("says so when the scene falls back to the still image", () => {
    render(<ScenePreloader status="fallback" />);
    expect(screen.getByRole("status", { hidden: true }).textContent).toBe("Menyiapkan tampilan kampus");
  });
});
