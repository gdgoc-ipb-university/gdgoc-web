import { ROUTE_START_EVENT } from "@/lib/route-progress";

// Next calls this before every App Router navigation: <Link> clicks, router.push/replace, and back/forward.
// The route progress bar listens for the event where it is mounted (the dashboard and onboarding).
export function onRouterTransitionStart(url: string) {
  window.dispatchEvent(new CustomEvent(ROUTE_START_EVENT, { detail: { url } }));
}
