import { cleanup, render, screen } from "@testing-library/react";
import { communityLinks } from "gdgoc-api/packages/shared/src/lib/community";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JoinFooterView } from "./join-footer";

const motion = vi.hoisted(() => ({ animated: false }));
vi.mock("./experience-provider", () => ({ useExperience: () => ({ animated: motion.animated }) }));
vi.mock("./bogor-run", () => ({ BogorRun: ({ invitation, children }: { invitation?: ReactNode; children?: ReactNode }) => <>{invitation}{children}</> }));
vi.mock("./reveal", () => ({ Reveal: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

type Observed = { callback: IntersectionObserverCallback; targets: Element[] };
let observers: Observed[] = [];

beforeEach(() => {
  motion.animated = false; observers = [];
  vi.stubGlobal("IntersectionObserver", class {
    observed: Observed;
    constructor(callback: IntersectionObserverCallback) { this.observed = { callback, targets: [] }; observers.push(this.observed); }
    observe(target: Element) { this.observed.targets.push(target); }
    unobserve() {}
    disconnect() {}
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("the finale over the join section", () => {
  it("titles the section in real text, with the letter tiles as hidden decoration", () => {
    const { container } = render(<JoinFooterView oprec={{ open: true, message: null }} />);
    expect(screen.getByRole("heading", { level: 2, name: "Jadi bagian dari GDGoC IPB" })).toBeTruthy();
    const tiles = container.querySelector(".finale-tiles")!;
    expect(tiles.getAttribute("aria-hidden")).toBe("true");
    expect(tiles.textContent).toBe("");
  });

  it("with motion on, makes the title and the clusters wait below the fold and play when they arrive", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top: 5000 } as DOMRect);
    motion.animated = true;
    const { container } = render(<JoinFooterView oprec={{ open: true, message: null }} />);
    const waiting = Array.from(container.querySelectorAll<HTMLElement>("[data-enter]"));
    expect(waiting.map((node) => [node.className, node.dataset.enter])).toEqual([["finale-title", "wait"], ["pixel-clusters", "wait"]]);
    for (const observed of observers)
      observed.callback(observed.targets.map((target) => ({ target, isIntersecting: true })) as IntersectionObserverEntry[], {} as IntersectionObserver);
    expect(waiting.map((node) => node.dataset.enter)).toEqual(["go", "go"]);
  });

  it("with motion off, leaves everything on show", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top: 5000 } as DOMRect);
    const { container } = render(<JoinFooterView oprec={{ open: true, message: null }} />);
    expect(Array.from(container.querySelectorAll<HTMLElement>("[data-enter]"), (node) => node.dataset.enter)).toEqual(["", ""]);
    expect(observers).toHaveLength(0);
  });
});

describe("the join section while the member oprec is closed (#464)", () => {
  it("asks visitors to the Discord server with the owners' message, and offers no sign-up", () => {
    render(<JoinFooterView oprec={{ open: false, message: "Batch berikutnya dibuka sekitar Februari." }} />);
    expect(screen.queryByRole("link", { name: /Gabung member/ })).toBeNull();
    expect(screen.getAllByRole("link", { name: /Gabung server Discord/ })[0].getAttribute("href")).toBe(communityLinks.discord);
    expect(document.querySelector(".join-note")?.textContent).toContain("Batch berikutnya dibuka sekitar Februari.");
  });

  it("asks members to sign up while it is open", () => {
    render(<JoinFooterView oprec={{ open: true, message: null }} />);
    expect(screen.getByRole("link", { name: /Gabung member/ }).getAttribute("href")).toBe("/dashboard");
  });
});
