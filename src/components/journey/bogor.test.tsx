import { cleanup, render, screen } from "@testing-library/react";
import Lenis from "lenis";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DariIpbUntukBogor } from "./bogor";

/** A wheel over `target`, as the browser sends it: Lenis takes it when it cancels it. */
function wheel(target: Element, deltaX: number, deltaY: number) {
  const event = new WheelEvent("wheel", { deltaX, deltaY, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe("the skyline and smooth scrolling", () => {
  let lenis: Lenis;
  beforeEach(() => {
    // jsdom has no Web Animations (which `Reveal` only cancels) and no ResizeObserver.
    Element.prototype.getAnimations ??= () => [];
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    // No reduced-motion preference, so Lenis smooths the wheel.
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
    // The provider's smooth scrolling with a fine pointer and motion on (`experience-provider.tsx`).
    lenis = new Lenis({ anchors: true, duration: 0.9 });
  });
  afterEach(() => {
    lenis.destroy();
    cleanup();
    vi.unstubAllGlobals();
  });

  // A vertical wheel left to the browser scrolled the page natively while Lenis, still gliding to its own target,
  // pulled it back: reading down chapter 05 with the pointer over the skyline, the page kept jumping back up.
  it("keeps a vertical wheel over the skyline for the page's smooth scrolling", () => {
    render(<DariIpbUntukBogor />);
    const skyline = screen.getByRole("region", { name: /Dari kampus IPB sampai Kota Bogor/ });
    const place = skyline.querySelector("figure")!;
    expect(wheel(place, 0, 100).defaultPrevented).toBe(true);
    expect(wheel(place, 4, 100).defaultPrevented).toBe(true);
  });

  it("leaves a sideways gesture over the skyline to the browser, which scrolls it on narrow screens", () => {
    render(<DariIpbUntukBogor />);
    const place = screen.getByRole("region", { name: /Dari kampus IPB sampai Kota Bogor/ }).querySelector("figure")!;
    expect(wheel(place, 100, 0).defaultPrevented).toBe(false);
    expect(wheel(place, 100, 30).defaultPrevented).toBe(false);
  });
});
