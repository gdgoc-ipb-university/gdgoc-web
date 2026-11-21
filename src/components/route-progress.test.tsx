import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { onRouterTransitionStart } from "@/instrumentation-client";
import { RouteProgress } from "./route-progress";

const location = vi.hoisted(() => ({ pathname: "/dashboard", search: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.search),
}));

let reduced = false;
beforeEach(() => {
  vi.useFakeTimers();
  reduced = false;
  location.pathname = "/dashboard"; location.search = "";
  window.history.replaceState(null, "", "/dashboard");
  window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce") })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const bar = (container: HTMLElement) => container.querySelector(".route-progress")!;
const navigate = (url: string) => act(() => { onRouterTransitionStart(url); });
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe("RouteProgress", () => {
  it("shows while a slow navigation is under way and finishes when the new route renders", () => {
    const { container, rerender } = render(<RouteProgress />);
    expect(bar(container).getAttribute("data-phase")).toBe("idle");
    navigate("/dashboard/tugas");
    wait(100);
    expect(bar(container).getAttribute("data-phase")).toBe("idle");
    wait(600);
    expect(bar(container).getAttribute("data-phase")).toBe("active");

    location.pathname = "/dashboard/tugas";
    rerender(<RouteProgress />);
    expect(bar(container).getAttribute("data-phase")).toBe("finishing");
    wait(450);
    expect(bar(container).getAttribute("data-phase")).toBe("idle");
  });

  it("does not flash on a navigation that renders within the delay", () => {
    const { container, rerender } = render(<RouteProgress />);
    navigate("/dashboard/profil");
    location.pathname = "/dashboard/profil";
    rerender(<RouteProgress />);
    wait(1_000);
    expect(bar(container).getAttribute("data-phase")).toBe("idle");
  });

  it("finishes on a query change, and ignores links to the page already shown", () => {
    const { container, rerender } = render(<RouteProgress />);
    navigate("/dashboard#main");
    wait(1_000);
    expect(bar(container).getAttribute("data-phase")).toBe("idle");

    navigate("/dashboard?tab=semua");
    wait(300);
    expect(bar(container).getAttribute("data-phase")).toBe("active");
    location.search = "tab=semua";
    rerender(<RouteProgress />);
    expect(bar(container).getAttribute("data-phase")).toBe("finishing");
  });

  it("with reduced motion, shows a still full bar and drops it at once", () => {
    reduced = true;
    const { container, rerender } = render(<RouteProgress />);
    navigate("/dashboard/papan-skor");
    wait(1_000);
    expect(bar(container).getAttribute("data-phase")).toBe("active");
    expect((bar(container).firstElementChild as HTMLElement).style.transform).toBe("scaleX(1)");
    location.pathname = "/dashboard/papan-skor";
    rerender(<RouteProgress />);
    expect(bar(container).getAttribute("data-phase")).toBe("idle");
  });

  it("is hidden from assistive tech", () => {
    const { container } = render(<RouteProgress />);
    expect(bar(container).getAttribute("aria-hidden")).toBe("true");
  });
});
