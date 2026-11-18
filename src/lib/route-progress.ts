// A thin top-of-page progress bar for client-side navigations, in the spirit of nprogress.
// `src/instrumentation-client.ts` announces each App Router navigation with ROUTE_START_EVENT;
// the bar (src/components/route-progress.tsx) runs this controller and finishes it once the
// new route has rendered. Kept free of React so the timing can be tested on its own.

export const ROUTE_START_EVENT = "gdgoc:route-start";

/** The part of a URL that picks the page: pathname and query, without the hash, with the query spelled as useSearchParams spells it. */
export function routeKey(href: string, base: string) {
  const url = new URL(href, base);
  const query = url.searchParams.toString();
  return query ? `${url.pathname}?${query}` : url.pathname;
}

export type ProgressPhase = "idle" | "active" | "finishing";
export type ProgressState = { phase: ProgressPhase; value: number };

export type ProgressOptions = {
  onChange: (state: ProgressState) => void;
  reducedMotion: () => boolean;
  /** A navigation that finishes before this shows nothing. */
  delay?: number;
  trickle?: number;
  /** How long the full bar stays before it resets, covering the fade in the CSS. */
  fade?: number;
  /** Gives up on a navigation that never reports back, so the bar cannot stay forever. */
  timeout?: number;
};

const START = 0.08;
const CEILING = 0.994;

/** nprogress's trickle: big steps early, smaller ones as the bar fills, never reaching the end. */
export function trickle(value: number) {
  const step = value < 0.2 ? 0.1 : value < 0.5 ? 0.04 : value < 0.8 ? 0.02 : value < CEILING ? 0.005 : 0;
  return Math.min(value + step, CEILING);
}

export function createRouteProgress({ onChange, reducedMotion, delay = 150, trickle: every = 300, fade = 450, timeout = 15_000 }: ProgressOptions) {
  let state: ProgressState = { phase: "idle", value: 0 };
  let running = false;
  let show: ReturnType<typeof setTimeout> | undefined;
  let tick: ReturnType<typeof setInterval> | undefined;
  let reset: ReturnType<typeof setTimeout> | undefined;
  let limit: ReturnType<typeof setTimeout> | undefined;

  const set = (next: ProgressState) => { state = next; onChange(state); };
  const clear = () => { clearTimeout(show); clearInterval(tick); clearTimeout(reset); clearTimeout(limit); };
  const reveal = () => {
    if (reducedMotion()) { set({ phase: "active", value: 1 }); return; }
    set({ phase: "active", value: state.phase === "active" ? state.value : START });
    tick = setInterval(() => set({ phase: "active", value: trickle(state.value) }), every);
  };

  const controller = {
    get state() { return state; },
    start() {
      clear();
      running = true;
      limit = setTimeout(() => controller.done(), timeout);
      // Already on screen (a second click, or a start during the fade): carry on without another delay.
      if (state.phase !== "idle") reveal();
      else show = setTimeout(reveal, delay);
    },
    done() {
      if (!running) return;
      running = false;
      clear();
      if (state.phase === "idle") return;
      if (reducedMotion()) { set({ phase: "idle", value: 0 }); return; }
      set({ phase: "finishing", value: 1 });
      reset = setTimeout(() => set({ phase: "idle", value: 0 }), fade);
    },
    dispose() { running = false; clear(); },
  };
  return controller;
}
