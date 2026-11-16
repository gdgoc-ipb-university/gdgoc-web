// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { armEntrances } from "./entrance";

type Observed = { callback: IntersectionObserverCallback; targets: Element[] };
let observers: Observed[] = [];
const decodeText = `<span data-decode=""><span class="decode-text">Tiga misi,</span><span class="decode-fx"></span></span>`;

beforeEach(() => {
  vi.useFakeTimers();
  observers = [];
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
  vi.stubGlobal("IntersectionObserver", class {
    observed: Observed;
    constructor(callback: IntersectionObserverCallback) { this.observed = { callback, targets: [] }; observers.push(this.observed); }
    observe(target: Element) { this.observed.targets.push(target); }
    unobserve(target: Element) { this.observed.targets = this.observed.targets.filter((each) => each !== target); }
    disconnect() { this.observed.targets = []; }
  });
  // An element's `data-top` stands in for where it sits on the page.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return { top: Number(this.dataset.top ?? 0) } as DOMRect;
  });
  document.body.innerHTML = `<div id="root"><p id="near" data-enter="" data-top="300"></p><h2 id="far" data-enter="" data-top="2000">${decodeText}${decodeText}</h2><p id="plain" data-top="3000"></p></div>`;
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const root = () => document.getElementById("root")!;
const state = (id: string) => document.getElementById(id)!.dataset.enter;
const decodes = () => Array.from(document.querySelectorAll<HTMLElement>("#far [data-decode]"), (text) => text.dataset.decode);
const arrive = (id: string, isIntersecting = true) =>
  observers[0].callback([{ target: document.getElementById(id)!, isIntersecting } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);

describe("entrances", () => {
  it("leaves what is already on screen alone and makes what is below the fold wait", () => {
    armEntrances(root());
    expect([state("near"), state("far")]).toEqual(["", "wait"]);
    expect(decodes()).toEqual(["wait", "wait"]);
    expect(observers[0].targets.map((target) => target.id)).toEqual(["far"]);
  });

  it("plays once when the element arrives, decoding its lines in order", () => {
    armEntrances(root());
    arrive("far", false);
    expect(state("far")).toBe("wait");
    arrive("far");
    expect(state("far")).toBe("go");
    expect(observers[0].targets).toEqual([]);
    vi.advanceTimersByTime(200);
    expect(decodes()).toEqual(["run", "wait"]);
    vi.advanceTimersByTime(300);
    expect(decodes()[1]).toBe("run");
    vi.advanceTimersByTime(600);
    expect(decodes()).toEqual(["", ""]);
    arrive("far");
    expect(state("far")).toBe("go");
  });

  it("puts everything still waiting back on show when it stops", () => {
    const stop = armEntrances(root());
    stop();
    expect(state("far")).toBe("");
    expect(decodes()).toEqual(["", ""]);
  });

  it("creates no observer when nothing has to wait", () => {
    document.getElementById("far")!.dataset.top = "100";
    armEntrances(root());
    expect(observers).toHaveLength(0);
  });
});
