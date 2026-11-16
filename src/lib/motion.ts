/**
 * The site's motion state (#312, decision D4 of #310). `?motion=off` always gives the deterministic still mode the
 * `design/` scripts use; else the visitor's own choice, kept on the device; else the system's reduced-motion setting.
 */
export type MotionChoice = "on" | "off";

export const motionStorageKey = "gdgoc:motion";
export const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

export function resolveMotion({ search, stored, systemReduced }: { search: string; stored: string | null; systemReduced: boolean }) {
  if (new URLSearchParams(search).get("motion") === "off") return false;
  if (stored === "on" || stored === "off") return stored === "on";
  return !systemReduced;
}

/**
 * The same rule as an inline script, run before the first paint: it writes `data-motion` on `<html>`, which the CSS
 * follows, so nothing animates and then stops once the stored choice is read. The markup starts at "off".
 */
export const motionBootScript = `(function(){try{var s=null;try{s=localStorage.getItem(${JSON.stringify(motionStorageKey)})}catch(e){}var off=new URLSearchParams(location.search).get("motion")==="off"||s==="off"||(s!=="on"&&matchMedia(${JSON.stringify(reducedMotionQuery)}).matches);document.documentElement.dataset.motion=off?"off":"on"}catch(e){}})()`;
