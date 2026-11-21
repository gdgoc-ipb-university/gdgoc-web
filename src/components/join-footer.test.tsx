import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JoinFooter } from "./join-footer";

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
    const { container } = render(<JoinFooter />);
    const heading = screen.getByRole("heading", { level: 2, name: "Jadi bagian dari GDGoC IPB" });
    expect(heading.id).toBe("join-heading");
    expect(heading.textContent).toBe("Jadi bagian dari GDGoC IPB");
    const tiles = container.querySelector(".finale-tiles")!;
    expect(tiles.getAttribute("aria-hidden")).toBe("true");
    expect(Array.from(tiles.querySelectorAll("i"), (tile) => tile.getAttribute("data-letter")).join("")).toBe("GDGOCIPB");
    expect(Array.from(tiles.querySelectorAll("i"), (tile) => tile.getAttribute("data-color"))).toEqual(["blue", "red", "yellow", "blue", "green", "red", "yellow", "green"]);
    expect(tiles.textContent).toBe("");
  });

  it("puts the pixel clusters in the section as hidden decoration", () => {
    const { container } = render(<JoinFooter />);
    const clusters = container.querySelector("footer#join > .finale-clusters > .pixel-clusters")!;
    expect(clusters.getAttribute("aria-hidden")).toBe("true");
    expect(clusters.querySelectorAll("svg.pixel-cluster")).toHaveLength(4);
  });

  it("with motion on, makes the title and the clusters wait below the fold and play when they arrive", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top: 5000 } as DOMRect);
    motion.animated = true;
    const { container } = render(<JoinFooter />);
    const waiting = Array.from(container.querySelectorAll<HTMLElement>("[data-enter]"));
    expect(waiting.map((node) => [node.className, node.dataset.enter])).toEqual([["finale-title", "wait"], ["pixel-clusters", "wait"]]);
    for (const observed of observers)
      observed.callback(observed.targets.map((target) => ({ target, isIntersecting: true })) as IntersectionObserverEntry[], {} as IntersectionObserver);
    expect(waiting.map((node) => node.dataset.enter)).toEqual(["go", "go"]);
  });

  it("with motion off, leaves everything on show", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top: 5000 } as DOMRect);
    const { container } = render(<JoinFooter />);
    expect(Array.from(container.querySelectorAll<HTMLElement>("[data-enter]"), (node) => node.dataset.enter)).toEqual(["", ""]);
    expect(observers).toHaveLength(0);
  });
});
