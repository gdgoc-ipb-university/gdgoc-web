"use client";

import { useExperience } from "./experience-provider";

/**
 * The visitor's motion switch (#312): turns the site's motion off or on and remembers it on this device. The icon and
 * the state word are drawn by CSS from `data-motion` on `<html>`, which is set before the first paint, so the control
 * never shows the wrong state while the page hydrates.
 */
export function MotionSwitch({ className = "" }: { className?: string }) {
  const { animated, forced, setChoice } = useExperience();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={animated}
      className={`motion-switch ${className}`.trim()}
      disabled={forced}
      title={forced ? "Animasi dimatikan lewat alamat halaman ini" : animated ? "Matikan animasi situs" : "Nyalakan animasi situs"}
      onClick={() => setChoice(animated ? "off" : "on")}
    >
      <span className="motion-switch-icon" aria-hidden="true" />
      <span className="motion-switch-label">Animasi</span>
      <span className="motion-switch-state" aria-hidden="true" />
    </button>
  );
}
