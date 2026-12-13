"use client";

import { useBackend } from "@/lib/backend/hooks";
import { useLive } from "@/lib/backend/query";
import { getFunctionName, makeFunctionReference, type FunctionArgs, type FunctionReference, type FunctionReturnType } from "convex/server";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

/** How often a staff list that loads once loads again while its tab is in view, so new rows show within a minute. */
export const STAFF_RELOAD_MS = 60_000;

/** Returning to the tab within this long of the last load doesn't load again. */
const QUIET_MS = 5000;

type ScopeValue = {
  round: number;
  reload: () => void;
  /** A list in the scope whose last reload failed, with when it last loaded; `null` once it loads again or goes. */
  stale?: (id: string, since: number | null) => void;
};
const Scope = createContext<ScopeValue>({ round: 0, reload: () => {} });
const clock = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

/**
 * Wraps a page whose lists load once: `useReloadLoaded` anywhere below loads every one of them again, so a change made
 * from the page shows without a subscription. Outside a scope it does nothing. A list in the scope that loaded once
 * keeps what it shows when a reload fails, and the scope says so at the bottom of the screen with a way to try again.
 */
export function LoadedQueryScope({ children }: { children: ReactNode }) {
  const [round, setRound] = useState(0);
  const [lists, setLists] = useState<ReadonlyMap<string, number>>(() => new Map());
  const [retrying, setRetrying] = useState(false);
  const reload = useCallback(() => setRound((value) => value + 1), []);
  const stale = useCallback((id: string, since: number | null) => {
    setRetrying(false);
    setLists((map) => {
      if (since === null ? !map.has(id) : map.get(id) === since) return map;
      const next = new Map(map);
      if (since === null) next.delete(id); else next.set(id, since);
      return next;
    });
  }, []);
  const since = lists.size ? Math.min(...lists.values()) : null;
  return <Scope value={useMemo(() => ({ round, reload, stale }), [round, reload, stale])}>
    {children}
    {since !== null && <div className="app-notice dash-reload-failed" role="status">
      <p><strong>Belum bisa memuat data terbaru.</strong> Yang tampil dimuat pukul {clock.format(since)} WIB.</p>
      <button type="button" className="text-button" disabled={retrying} onClick={() => { setRetrying(true); reload(); }}>{retrying ? "Memuat ulang…" : "Coba lagi"}</button>
    </div>}
  </Scope>;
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
 * error boundary, except in a `LoadedQueryScope` when these arguments loaded before: then it keeps the last value and
 * the scope offers to try again, so a failed background reload doesn't take the page away.
 */
export function useLoadedQuery<Q extends FunctionReference<"query">>(query: Q, args: FunctionArgs<Q> | "skip", { everyMs }: { everyMs?: number } = {}) {
  const backend = useBackend();
  // `api.x.y` is a new object on every render, so the load keys on the function's name.
  const name = getFunctionName(query);
  const key = args === "skip" ? null : JSON.stringify(args);
  const { round: scope, stale } = useContext(Scope);
  const id = useId();
  const [loaded, setLoaded] = useState<{ key: string; value: FunctionReturnType<Q>; at: number } | null>(null);
  const [failed, setFailed] = useState<{ key: string; error: unknown } | null>(null);
  const [round, setRound] = useState(0);
  const lastLoad = useRef(0);
  useLive(name, args, loaded?.value, () => setRound((value) => value + 1), true);

  useEffect(() => {
    if (key === null) return;
    let current = true;
    lastLoad.current = Date.now();
    backend.query(makeFunctionReference<"query">(name), JSON.parse(key)).then(
      (value) => { if (current) { setLoaded({ key, value, at: Date.now() }); setFailed(null); } },
      (error: unknown) => { if (current) setFailed({ key, error }); },
    );
    return () => { current = false; };
  }, [backend, name, key, scope, round]);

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
  const error = failed?.key === key ? failed : null;
  // A failed reload in a scope keeps the value it had, from when it loaded.
  const since = mine && error && stale ? mine.at : null;
  // Tells the scope on every failed reload (each is a new `error`), so its "Coba lagi" settles even when it fails again.
  useEffect(() => {
    if (since === null || !stale) return;
    stale(id, since);
    return () => stale(id, null);
  }, [since, stale, id, error]);
  if (error && since === null) throw error.error;
  return mine?.value;
}
