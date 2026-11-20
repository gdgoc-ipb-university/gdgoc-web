import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRouteProgress, routeKey, trickle, type ProgressState } from "./route-progress";

function setup(reduced = false) {
  const states: ProgressState[] = [];
  const progress = createRouteProgress({ onChange: (state) => states.push(state), reducedMotion: () => reduced, delay: 150, trickle: 300, fade: 450, timeout: 15_000 });
  return { progress, states };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("route progress", () => {
  it("waits before showing, so a quick navigation does not flash the bar", () => {
    const { progress, states } = setup();
    progress.start();
    vi.advanceTimersByTime(120);
    progress.done();
    vi.advanceTimersByTime(5_000);
    expect(states).toEqual([]);
    expect(progress.state.phase).toBe("idle");
  });

  it("shows after the delay and trickles forward without reaching the end", () => {
    const { progress } = setup();
    progress.start();
    vi.advanceTimersByTime(150);
    expect(progress.state).toEqual({ phase: "active", value: 0.08 });
    vi.advanceTimersByTime(300);
    expect(progress.state.value).toBeCloseTo(0.18);
    vi.advanceTimersByTime(10_000);
    expect(progress.state.phase).toBe("active");
    expect(progress.state.value).toBeLessThan(1);
    let value = 0.08;
    for (let i = 0; i < 1_000; i++) value = trickle(value);
    expect(value).toBeLessThan(1);
  });

  it("fills, then fades back to idle when the route has rendered", () => {
    const { progress } = setup();
    progress.start();
    vi.advanceTimersByTime(800);
    progress.done();
    expect(progress.state).toEqual({ phase: "finishing", value: 1 });
    vi.advanceTimersByTime(449);
    expect(progress.state.phase).toBe("finishing");
    vi.advanceTimersByTime(1);
    expect(progress.state).toEqual({ phase: "idle", value: 0 });
  });

  it("keeps its place when a second navigation starts before the first finishes", () => {
    const { progress } = setup();
    progress.start();
    vi.advanceTimersByTime(1_000);
    const before = progress.state.value;
    progress.start();
    expect(progress.state).toEqual({ phase: "active", value: before });
  });

  it("restarts at once, without the delay, when a navigation starts during the fade", () => {
    const { progress } = setup();
    progress.start();
    vi.advanceTimersByTime(500);
    progress.done();
    progress.start();
    expect(progress.state).toEqual({ phase: "active", value: 0.08 });
    vi.advanceTimersByTime(450);
    expect(progress.state.phase).toBe("active");
  });

  it("gives up on a navigation that never reports back", () => {
    const { progress } = setup();
    progress.start();
    vi.advanceTimersByTime(15_000);
    expect(progress.state.phase).toBe("finishing");
    vi.advanceTimersByTime(450);
    expect(progress.state.phase).toBe("idle");
  });

  it("ignores done without a start", () => {
    const { progress, states } = setup();
    progress.done();
    expect(states).toEqual([]);
  });

  it("with reduced motion, shows a still bar and removes it at once", () => {
    const { progress, states } = setup(true);
    progress.start();
    vi.advanceTimersByTime(150);
    expect(progress.state).toEqual({ phase: "active", value: 1 });
    vi.advanceTimersByTime(3_000);
    expect(states).toHaveLength(1);
    progress.done();
    expect(progress.state).toEqual({ phase: "idle", value: 0 });
    expect(states).toHaveLength(2);
  });

  it("stops its timers when disposed", () => {
    const { progress, states } = setup();
    progress.start();
    progress.dispose();
    vi.advanceTimersByTime(60_000);
    expect(states).toEqual([]);
  });
});

describe("routeKey", () => {
  const base = "https://www.gdgocipb.com/dashboard/tugas#main";
  it("keeps the pathname and query and drops the hash", () => {
    expect(routeKey("/dashboard/anggota?page=2#top", base)).toBe("/dashboard/anggota?page=2");
    expect(routeKey("#main", base)).toBe("/dashboard/tugas");
    expect(routeKey("https://www.gdgocipb.com/dashboard", base)).toBe("/dashboard");
  });
  it("spells the query the way useSearchParams does", () => {
    expect(routeKey("/dashboard/anggota?q=a%20b", base)).toBe(`/dashboard/anggota?${new URLSearchParams({ q: "a b" })}`);
  });
});
