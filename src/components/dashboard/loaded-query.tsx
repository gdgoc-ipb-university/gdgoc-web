"use client";

import { useConvex } from "convex/react";
import { getFunctionName, makeFunctionReference, type FunctionArgs, type FunctionReference, type FunctionReturnType } from "convex/server";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

/** How often a staff list that loads once loads again while its tab is in view, so new rows show within a minute. */
export const STAFF_RELOAD_MS = 60_000;

/** Returning to the tab within this long of the last load doesn't load again. */
const QUIET_MS = 5000;

const Scope = createContext<{ round: number; reload: () => void }>({ round: 0, reload: () => {} });

/**
 * Wraps a page whose lists load once: `useReloadLoaded` anywhere below loads every one of them again, so a change made
 * from the page shows without a subscription. Outside a scope it does nothing.
 */
export function LoadedQueryScope({ children }: { children: ReactNode }) {
  const [round, setRound] = useState(0);
  const reload = useCallback(() => setRound((value) => value + 1), []);
  return <Scope value={useMemo(() => ({ round, reload }), [round, reload])}>{children}</Scope>;
}

/** Loads the scope's lists again; call it after a change made from the page. */
export function useReloadLoaded() {
  return useContext(Scope).reload;
}

/**
 * A query read once instead of subscribed (#471), for a view whose function reads a whole table: as a subscription it
 * would re-run on every write to that table, for every open page. It loads when the arguments change, when the tab
 * comes back into view, when the scope reloads (after the page's own changes), and every `everyMs` while the tab is in
 * view if given. Like `useQuery`, it gives undefined while new arguments load and throws a failed load to the nearest
 * error boundary.
 */
export function useLoadedQuery<Q extends FunctionReference<"query">>(query: Q, args: FunctionArgs<Q> | "skip", { everyMs }: { everyMs?: number } = {}) {
  const convex = useConvex();
  // `api.x.y` is a new object on every render, so the load keys on the function's name.
  const name = getFunctionName(query);
  const key = args === "skip" ? null : JSON.stringify(args);
  const scope = useContext(Scope).round;
  const [loaded, setLoaded] = useState<{ key: string; value?: FunctionReturnType<Q>; error?: unknown } | null>(null);
  const [round, setRound] = useState(0);
  const lastLoad = useRef(0);

  useEffect(() => {
    if (key === null) return;
    let current = true;
    lastLoad.current = Date.now();
    convex.query(makeFunctionReference<"query">(name), JSON.parse(key)).then(
      (value) => { if (current) setLoaded({ key, value }); },
      (error: unknown) => { if (current) setLoaded({ key, error }); },
    );
    return () => { current = false; };
  }, [convex, name, key, scope, round]);

  useEffect(() => {
    if (key === null) return;
    const due = (ms: number) => document.visibilityState === "visible" && Date.now() - lastLoad.current > ms;
    const back = () => { if (due(QUIET_MS)) setRound((value) => value + 1); };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    const timer = everyMs ? setInterval(() => { if (due(everyMs - 1000)) setRound((value) => value + 1); }, everyMs) : undefined;
    return () => { window.removeEventListener("focus", back); document.removeEventListener("visibilitychange", back); clearInterval(timer); };
  }, [key, everyMs]);

  const mine = loaded?.key === key ? loaded : null;
  if (mine?.error !== undefined) throw mine.error;
  return mine?.value;
}
