"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { listParamKeys, listParamsString, readListParams, type ListParams, type ListSpec } from "gdgoc-api/packages/shared/src/lib/list-params";
import { PixelIcon } from "../pixel-icons";

// The pieces every staff list shares: its state in the URL, the search box, the state tabs with counts, and the empty
// state. The members list (`members.tsx`) came first; these follow it so every list behaves the same.

type Change<F extends Record<string, string>> = Partial<Omit<ListParams<F>, "filters">> & { filters?: Partial<F> };
const count = new Intl.NumberFormat("id-ID");

/**
 * A list's search, filters, page and page size, read from the URL and written back to it: a change of filter or page
 * adds a history entry, so back and forward move between them, and typing replaces one 300 ms after the last key.
 * `input` is the search box's text, which runs ahead of `state.search` while the viewer types. A list inside a page's
 * tab names that tab's key in `keep`, so its reset leaves the tab open. Two lists on one page (#787) each set `shared`,
 * which keeps the other's params as they are, and the second puts a `prefix` before its keys.
 */
export function useListParams<F extends Record<string, string>>(spec: ListSpec<F>, { keep = [], prefix = "", shared = false }: { keep?: readonly (keyof F & string)[]; prefix?: string; shared?: boolean } = {}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const state = readListParams(params, spec, prefix);
  const own = listParamKeys(spec, prefix);
  const others = shared ? [...params.entries()].filter(([key]) => !own.includes(key)) : [];
  const href = (change: Change<F>) => `${pathname}${listParamsString({ ...state, ...change, filters: { ...state.filters, ...change.filters } as F }, spec, prefix, others)}`;
  function go(change: Change<F>, how: "push" | "replace" = "push") {
    if (how === "push") window.history.pushState(null, "", href(change)); else window.history.replaceState(null, "", href(change));
  }

  const [input, setInput] = useState(state.search);
  const [urlSearch, setUrlSearch] = useState(state.search);
  if (urlSearch !== state.search) { setUrlSearch(state.search); if (input.trim() !== state.search) setInput(state.search); }
  const searchUrl = input.trim() !== state.search ? href({ search: input.trim(), page: 1 }) : null;
  useEffect(() => {
    if (!searchUrl) return;
    const timer = setTimeout(() => window.history.replaceState(null, "", searchUrl), 300);
    return () => clearTimeout(timer);
  }, [searchUrl]);

  return {
    state, input, setInput, go, href,
    /** Picks one filter's value and goes back to the first page. */
    filter: <K extends keyof F>(key: K, value: F[K]) => go({ filters: { [key]: value } as unknown as Partial<F>, page: 1 }),
    /** Turns the page, and brings the list's top into view if it scrolled away. */
    turnPage(page: number, top?: RefObject<HTMLElement | null>) {
      go({ page });
      const above = top?.current?.getBoundingClientRect().top ?? 0;
      if (above < 0) top?.current?.scrollIntoView({ block: "start", behavior: document.documentElement.dataset.motion === "on" ? "smooth" : "auto" });
    },
    /** Empties the search and puts every filter but those in `keep` back to its default. */
    reset() {
      setInput("");
      go({ search: "", filters: Object.fromEntries(Object.entries(spec).filter(([key]) => !keep.includes(key)).map(([key, values]) => [key, (values as readonly string[])[0]])) as Partial<F>, page: 1 });
    },
  };
}

/** The server pulls a page past the end back to the last one (e.g. after a change emptied it); the URL follows. */
export function useServerPage(list: { state: { page: number }; href: (change: { page: number }) => string }, page: number | undefined) {
  const url = page !== undefined && page !== list.state.page ? list.href({ page }) : null;
  useEffect(() => { if (url) window.history.replaceState(null, "", url); }, [url]);
}

/** The list's search box, labelled by what it searches. */
export function ListSearch({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  return <div className="dash-search-control"><PixelIcon name="search" size={18} />
    <input id={id} type="search" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} placeholder={label} autoComplete="off" enterKeyHint="search" />
  </div>;
}

export type StateTab<K extends string> = { value: K; label: string; count?: number };

/** One row of toggle buttons for a list's main filter, each with how many rows it holds. Scrolls sideways on a phone. */
export function StateTabs<K extends string>({ label, tabs, value, onChange }: { label: string; tabs: readonly StateTab<K>[]; value: K; onChange: (value: K) => void }) {
  const row = useRef<HTMLDivElement>(null);
  // On a phone the chosen tab may sit past the edge, e.g. when the list opens on it from a link: bring it into view,
  // again once the counts arrive and widen the tabs.
  const counts = tabs.map((tab) => tab.count ?? "").join();
  useEffect(() => {
    const bar = row.current, tab = bar?.querySelector<HTMLElement>("[aria-pressed='true']");
    if (!bar || !tab) return;
    const [outer, inner] = [bar.getBoundingClientRect(), tab.getBoundingClientRect()];
    if (inner.right > outer.right) bar.scrollLeft += inner.right - outer.right + 16;
    else if (inner.left < outer.left) bar.scrollLeft -= outer.left - inner.left + 16;
  }, [value, counts]);
  // The edge that hides tabs fades (`data-more-start`, `data-more-end`), so a phone shows there are more.
  useEffect(() => {
    const bar = row.current;
    if (!bar) return;
    const mark = () => {
      bar.toggleAttribute("data-more-start", bar.scrollLeft > 1);
      bar.toggleAttribute("data-more-end", bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 1);
    };
    mark();
    bar.addEventListener("scroll", mark, { passive: true });
    const resized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(mark);
    resized?.observe(bar);
    return () => { bar.removeEventListener("scroll", mark); resized?.disconnect(); };
  }, [counts]);
  return <div ref={row} className="dash-state-tabs" role="group" aria-label={label}>
    {tabs.map((tab) => <button key={tab.value} type="button" aria-pressed={tab.value === value} onClick={() => onChange(tab.value)}>
      {tab.label}{tab.count !== undefined && <> <span className="dash-state-count">{count.format(tab.count)}</span></>}
    </button>)}
  </div>;
}

export type ListChip = { key: string; label: string; onClear: () => void };

/**
 * The filters in use, one removable chip each, as the members list shows them, and "Hapus semua" once there are two.
 * Nothing while no filter is in use.
 */
export function ListChips({ chips, onClearAll }: { chips: readonly ListChip[]; onClearAll: () => void }) {
  if (!chips.length) return null;
  return <ul className="dash-chips" aria-label="Filter aktif">
    {chips.map((chip) => <li key={chip.key} className="dash-chip"><span>{chip.label}</span>
      <button type="button" aria-label={`Hapus filter ${chip.label}`} onClick={chip.onClear}><PixelIcon name="close" size={18} /></button>
    </li>)}
    {chips.length > 1 && <li><button type="button" className="text-button dash-chips-clear" onClick={onClearAll}>Hapus semua</button></li>}
  </ul>;
}

/**
 * What a list shows when it has no rows: why, and a way back to every row when a search or filter hid them. A list with
 * only a search names just that in `resetLabel`.
 */
export function ListEmpty({ title, children, onReset, resetLabel = "Hapus pencarian dan filter" }: { title: string; children?: ReactNode; onReset?: () => void; resetLabel?: string }) {
  return <div className="app-empty"><h2>{title}</h2>{children && <p>{children}</p>}
    {onReset && <button type="button" className="button button-quiet" onClick={onReset}>{resetLabel}</button>}
  </div>;
}
