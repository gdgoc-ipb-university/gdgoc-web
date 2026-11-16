"use client";

import Lenis from "lenis";
import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { motionStorageKey, reducedMotionQuery, resolveMotion, type MotionChoice } from "@/lib/motion";

type ExperienceState = {
  /** Whether the site moves: reveals, the journey, smooth scrolling, the 3D scenes, the loading screen. */
  animated: boolean;
  /** `?motion=off` is in the address, so the choice below cannot turn motion on. */
  forced: boolean;
  /** Stores the visitor's choice on this device and applies it. */
  setChoice: (choice: MotionChoice) => void;
};
const Experience = createContext<ExperienceState>({ animated: false, forced: false, setChoice: () => {} });
export const useExperience = () => useContext(Experience);

/** The choice when storage is unavailable (private mode), so the switch still works for the visit. */
let unsaved: MotionChoice | null = null;
const listeners = new Set<() => void>();

function storedChoice() {
  try {
    return window.localStorage.getItem(motionStorageKey) ?? unsaved;
  } catch {
    return unsaved;
  }
}
function subscribe(notify: () => void) {
  const query = window.matchMedia(reducedMotionQuery);
  listeners.add(notify);
  query.addEventListener("change", notify);
  // Another tab changed the choice.
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    query.removeEventListener("change", notify);
    window.removeEventListener("storage", notify);
  };
}
const readAnimated = () =>
  resolveMotion({ search: window.location.search, stored: storedChoice(), systemReduced: window.matchMedia(reducedMotionQuery).matches });
const readForced = () => new URLSearchParams(window.location.search).get("motion") === "off";
const still = () => false;

/**
 * The site's motion state (#312). The server renders the still page; `motionBootScript` sets `data-motion` on `<html>`
 * before the first paint, and this provider reads the same rule once it hydrates and keeps the attribute in step.
 */
export function ExperienceProvider({ children }: { children: React.ReactNode }) {
  const animated = useSyncExternalStore(subscribe, readAnimated, still);
  const forced = useSyncExternalStore(subscribe, readForced, still);
  const setChoice = useCallback((choice: MotionChoice) => {
    unsaved = choice;
    try {
      window.localStorage.setItem(motionStorageKey, choice);
    } catch {
      // Storage is blocked: the choice lasts for this visit.
    }
    listeners.forEach((notify) => notify());
  }, []);

  useEffect(() => {
    document.documentElement.dataset.motion = animated ? "on" : "off";
  }, [animated]);

  useEffect(() => {
    if (!animated) return;
    const pointer = window.matchMedia("(pointer: fine)");
    let scroll: Lenis | undefined;
    const sync = () => {
      scroll?.destroy();
      scroll = pointer.matches
        ? new Lenis({ autoRaf: true, anchors: true, duration: 0.9 })
        : undefined;
    };
    const visibility = () => (document.hidden ? scroll?.stop() : scroll?.start());
    sync();
    pointer.addEventListener("change", sync);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      scroll?.destroy();
      pointer.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [animated]);

  const value = useMemo(() => ({ animated, forced, setChoice }), [animated, forced, setChoice]);
  return <Experience.Provider value={value}>{children}</Experience.Provider>;
}
