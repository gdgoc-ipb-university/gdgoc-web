"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";

/** How far the server's clock is ahead of this phone's, in milliseconds: somewhere from `low` to `high`. */
export type Skew = { low: number; high: number };

/**
 * One more reading of the server's clock (#807). The server read `server` after this phone sent the call at `sentAt`
 * and before the answer came at `answeredAt`, both on the phone's clock, so the server is between `server - answeredAt`
 * and `server - sentAt` ahead. Readings narrow the range; one outside it means the phone's clock was changed, and the
 * range starts over from it.
 */
export function narrow(skew: Skew | null, sentAt: number, server: number, answeredAt: number): Skew {
  const [low, high] = [server - answeredAt, server - sentAt];
  return skew && low <= skew.high && high >= skew.low ? { low: Math.max(low, skew.low), high: Math.min(high, skew.high) } : { low, high };
}

/** How long the payment step waits for its first reading before it goes by the phone's clock. */
export const firstReadingMs = 5_000;

/**
 * The server's clock against this phone's (#807), read from `leaguePayments.clock` on load, whenever the page is shown
 * again, and through `read` after each payment. `offset` is the range's low end, so the phone's clock plus `offset`
 * never runs ahead of the server's: a code the server still holds is never shown expired, and a code shows at most a
 * round trip past its end. Null until the first reading; 0, the phone's own clock, once a reading fails or the first
 * takes longer than `firstReadingMs`.
 */
export function useServerOffset() {
  const clock = useMutation(api.leaguePayments.clock);
  const call = useRef(clock);
  useEffect(() => { call.current = clock; });
  const [skew, setSkew] = useState<Skew | null>(null);
  const [fallback, setFallback] = useState(false);
  const read = useCallback(async () => {
    const sentAt = Date.now();
    let server: unknown = null;
    try { server = await call.current({}); } catch { /* the last reading, or the phone's clock, stays */ }
    const answeredAt = Date.now();
    if (typeof server === "number") setSkew((skew) => narrow(skew, sentAt, server, answeredAt));
    else setFallback(true);
  }, []);
  useEffect(() => {
    void read();
    const timer = window.setTimeout(() => setFallback(true), firstReadingMs);
    const shown = () => { if (document.visibilityState === "visible") void read(); };
    document.addEventListener("visibilitychange", shown);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", shown); };
  }, [read]);
  return { offset: skew ? skew.low : fallback ? 0 : null, read };
}
