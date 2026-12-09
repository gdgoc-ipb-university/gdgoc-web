"use client";

import { useSyncExternalStore } from "react";

const subscribe = (tick: () => void) => {
  const timer = window.setInterval(tick, 1000);
  return () => window.clearInterval(timer);
};
const minuteNow = () => Math.floor(Date.now() / 60000) * 60000;

/**
 * This browser's clock to the minute, checked each second, so a window that opens on the minute (registration at
 * 14.00 WIB) opens on the page within a second, without a reload. Before hydration it is `server`: the time the page
 * was rendered, or null where the page does not say.
 */
export function useMinute<T extends number | null>(server: T): number | T {
  return useSyncExternalStore<number | T>(subscribe, minuteNow, () => server);
}
