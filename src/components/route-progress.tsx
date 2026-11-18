"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { ROUTE_START_EVENT, createRouteProgress, routeKey, type ProgressState } from "@/lib/route-progress";
import "./route-progress.css";

/** A thin bar along the top of the window while a navigation is under way. Decorative: hidden from assistive tech. */
export function RouteProgress() {
  // useSearchParams opts its subtree out of static rendering, so it gets its own boundary; the bar has nothing to show on the server.
  return <Suspense fallback={null}><Bar /></Suspense>;
}

function Bar() {
  const [state, setState] = useState<ProgressState>({ phase: "idle", value: 0 });
  const query = useSearchParams().toString();
  const here = `${usePathname()}${query ? `?${query}` : ""}`;
  const rendered = useRef(here);
  const progress = useRef<ReturnType<typeof createRouteProgress>>(null);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const controller = createRouteProgress({ onChange: setState, reducedMotion: () => motion.matches });
    progress.current = controller;
    // A link to the page already shown, or a hash change, renders nothing new, so nothing would finish the bar.
    const start = (event: Event) => {
      const url = (event as CustomEvent<{ url: string }>).detail.url;
      if (routeKey(url, window.location.href) !== rendered.current) controller.start();
    };
    window.addEventListener(ROUTE_START_EVENT, start);
    return () => { window.removeEventListener(ROUTE_START_EVENT, start); controller.dispose(); progress.current = null; };
  }, []);

  // The new route has committed once its pathname or query reaches this effect.
  useEffect(() => { rendered.current = here; progress.current?.done(); }, [here]);

  return <div className="route-progress" data-phase={state.phase} aria-hidden="true"><div style={{ transform: `scaleX(${state.value})` }} /></div>;
}
