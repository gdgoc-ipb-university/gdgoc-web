import * as React from "react";
import type { ComponentType, ReactNode } from "react";

type Classes = string | Record<string, string>;
type ViewTransitionProps = { children: ReactNode; enter?: Classes; exit?: Classes; default?: Classes };

/**
 * React's `<ViewTransition>`, which the App Router's own React provides with no configuration (Next's "Designing view
 * transitions" guide). The React that the tests run on does not export it yet, and there the frames below are plain
 * wrappers. A browser without view transitions navigates without the animation.
 */
const ViewTransition = (React as unknown as { ViewTransition?: ComponentType<ViewTransitionProps> }).ViewTransition;

/**
 * A league page's content (#512). On a navigation that carries the "portal" type, which only the portal footer sends,
 * the new page arrives with the `portal-in` animation in `globals.css`; any other navigation is not animated.
 */
export function LeaguePageFrame({ children }: { children: ReactNode }) {
  return ViewTransition ? <ViewTransition enter={{ portal: "portal-in", default: "none" }} default="none">{children}</ViewTransition> : children;
}

/**
 * The portal footer, which leaves with `portal-out` on that same navigation: the view flies into the doorway. React
 * runs an exit only for the outermost element a navigation removes, so this wraps the footer itself.
 */
export function PortalExit({ children }: { children: ReactNode }) {
  return ViewTransition ? <ViewTransition exit={{ portal: "portal-out", default: "none" }} default="none">{children}</ViewTransition> : children;
}
