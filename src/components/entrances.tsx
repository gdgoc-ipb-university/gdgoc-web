"use client";

import { useEffect, useRef } from "react";
import { armEntrances } from "@/lib/entrance";
import { useExperience } from "./experience-provider";

/**
 * Arms the entrances inside it (#317, `src/lib/entrance.ts`) when motion is on, for parts of a page that are not in
 * the landing's journey: anything below the fold with `data-enter` plays once when it scrolls into view.
 */
export function Entrances({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { animated } = useExperience();
  useEffect(() => {
    if (ref.current && animated) return armEntrances(ref.current);
  }, [animated]);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
