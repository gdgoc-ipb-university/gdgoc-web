"use client";

import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { pauseVisits } from "@/lib/visits";
import { createPortal } from "react-dom";
import type { FunctionReturnType } from "convex/server";
import { useBackendAuth, useMutation, useQuery } from "@/lib/backend/hooks";
import { api } from "@/lib/backend/api";
import { readableError } from "@/lib/draft-session";
import { leagueHref, leagueUrl, mainHref } from "@/lib/league";
import { PixelIcon } from "./pixel-icons";

// "Lihat sebagai" in the browser (#804, ADR 0024). While the session views the site as someone, a bar sits on top of
// every page that reads the account, on both hosts, and the page stays the member's but cannot write: the client
// refuses every write before sending it (the server refuses anyway), and write controls are dimmed with a tooltip.

export type ViewAs = NonNullable<FunctionReturnType<typeof api.viewAs.current>>;

const ViewAsContext = createContext<ViewAs | null>(null);

/** The session's running view, or null: for pages that leave out what can't work during one. */
export function useViewAs() { return useContext(ViewAsContext); }

/** Whom a view shows, as the page names it. */
export function viewedLabel(view: Pick<ViewAs, "mode" | "name">) {
  return view.mode === "role" && view.name !== "Member tanpa peran" ? `peran “${view.name}”` : view.name;
}

export const kindLabels: Record<ViewAs["kind"], string> = { member: "Anggota", participant: "Peserta Tech League", account: "Belum punya profil", role: "Peran" };

/** The refusal a write gets during a view, before it reaches the server. */
export const readOnlyTip = (view: Pick<ViewAs, "mode" | "name">) => `Hanya baca: kamu sedang melihat sebagai ${viewedLabel(view)}.`;

// Once per page, even where a page mounts two providers (the league landing's islands): the first one mounted does it.
const holders: symbol[] = [];
const holderListeners = new Set<() => void>();
const subscribeHolders = (listener: () => void) => { holderListeners.add(listener); return () => { holderListeners.delete(listener); }; };
function hold(me: symbol) {
  holders.push(me);
  holderListeners.forEach((listener) => listener());
  return () => { holders.splice(holders.indexOf(me), 1); holderListeners.forEach((listener) => listener()); };
}
function useFirstHolder() {
  const [me] = useState(() => Symbol("view-as"));
  useEffect(() => hold(me), [me]);
  return useSyncExternalStore(subscribeHolders, () => holders[0] === me, () => false);
}

/** The time, a second at a time while `ticking`; read afresh on each render otherwise. */
const everySecond = (tick: () => void) => { const timer = setInterval(tick, 1000); return () => clearInterval(timer); };
const never = () => () => {};
const useNow = (ticking: boolean) => useSyncExternalStore(ticking ? everySecond : never, () => Math.floor(Date.now() / 1000) * 1000, () => 0);

/** Whether this page is on the league's host (or under /league where the league has none). */
const onLeagueHost = () => (leagueUrl ? window.location.origin === leagueUrl : window.location.pathname.startsWith("/league"));

/** The container the bar is drawn into: the first thing in the body, so it is also the first thing read. */
function chromeRoot() {
  let root = document.querySelector<HTMLElement>("[data-view-as-root]");
  if (!root) { root = document.createElement("div"); root.dataset.viewAsRoot = ""; document.body.prepend(root); }
  return root;
}

/**
 * Mounted by `MemberProvider` inside its Convex provider: reads the view, locks the page's write controls, shows the
 * bar, and hands `onReadOnly` the refusal its client gives every write while the view runs (null when none runs).
 */
export function ViewAsLayer({ children, onReadOnly }: { children: ReactNode; onReadOnly?: (tip: string | null) => void }) {
  const { isAuthenticated, isLoading } = useBackendAuth();
  const current = useQuery(api.viewAs.current, isAuthenticated ? {} : "skip");
  const blocked = isLoading || (isAuthenticated && current !== null);
  useLayoutEffect(() => blocked ? pauseVisits() : undefined, [blocked]);
  const view = current ?? null;
  const first = useFirstHolder();
  const tip = view ? readOnlyTip(view) : null;
  useEffect(() => {
    onReadOnly?.(tip);
    return () => onReadOnly?.(null);
  }, [onReadOnly, tip]);
  return <ViewAsContext.Provider value={view}>{children}{first && <ViewAsChrome view={view} />}</ViewAsContext.Provider>;
}

/** The bar, the read-only controls, and a notice for a few seconds once a view ends. */
function ViewAsChrome({ view }: { view: ViewAs | null }) {
  const now = useNow(Boolean(view));
  const [last, setLast] = useState(view);
  const [ended, setEnded] = useState<string | null>(null);
  if (view !== last) {
    setLast(view);
    setEnded(!view && last ? `Selesai melihat sebagai ${viewedLabel(last)}${last.expiresAt <= now + 1000 ? " karena waktunya habis" : ""}. Ini akunmu lagi.` : null);
  }
  useEffect(() => {
    if (!ended) return;
    const timer = setTimeout(() => setEnded(null), 6000);
    return () => clearTimeout(timer);
  }, [ended]);
  useReadOnlyControls(view ? readOnlyTip(view) : null);
  if (!view && !ended) return null;
  return createPortal(view ? <ViewAsBar view={view} /> : <p className="view-as-ended" role="status">{ended}</p>, chromeRoot());
}

const clock = (ms: number) => { const seconds = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`; };

export function ViewAsBar({ view }: { view: ViewAs }) {
  const stop = useMutation(api.viewAs.stop);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const onLeague = useSyncExternalStore(never, onLeagueHost, () => false);
  const bar = useRef<HTMLElement>(null);
  const left = view.expiresAt - useNow(true);
  const minutes = Math.ceil(left / 60000);
  // Sticky headers and sidebars on both hosts sit below the bar: they add its height to their `top`.
  useEffect(() => {
    const element = bar.current, html = document.documentElement;
    if (!element) return;
    html.dataset.viewAs = "";
    const measure = () => html.style.setProperty("--view-as-h", `${element.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => { observer.disconnect(); delete html.dataset.viewAs; html.style.removeProperty("--view-as-h"); };
  }, []);
  async function end() {
    setBusy(true); setError("");
    try { await stop({}); } catch (cause) { setError(readableError(cause)); setBusy(false); }
  }
  const other = onLeague ? { href: mainHref("/dashboard"), label: "Dashboard member" } : { href: leagueHref("/peserta"), label: "Dashboard Peserta" };
  const who = viewedLabel(view);
  return <section ref={bar} className="view-as-bar" data-view-as-bar="" data-allowed={view.allowed} aria-label="Mode lihat sebagai">
    <div className="view-as-who">
      <span className="view-as-icon" aria-hidden="true"><PixelIcon name="eye" size={18} /></span>
      <p>{view.allowed ? "Melihat sebagai" : "Berhenti melihat sebagai"} <strong>{who}</strong>
        {view.mode === "user" && <span className="view-as-kind"> · {kindLabels[view.kind]}</span>}</p>
    </div>
    <div className="view-as-facts">
      <span className="view-as-chip">{view.allowed ? "Hanya baca" : "Akses berubah"}</span>
      {view.allowed
        ? <span className="view-as-time"><span className="visually-hidden">Sisa waktu </span><span aria-hidden="true">{clock(left)}</span><span className="visually-hidden">{minutes} menit</span></span>
        : <span className="view-as-note">Halaman ini menampilkan akunmu sendiri. Tekan Selesai.</span>}
      {view.allowed && <span className="view-as-reason" title={view.reason}><span className="visually-hidden">Alasan: </span>{view.reason}</span>}
      {view.allowed && <a className="view-as-link" href={other.href}>{other.label}<PixelIcon name="arrow-right" size={14} /></a>}
    </div>
    <button type="button" className="view-as-end" onClick={() => void end()} disabled={busy}>{busy ? "Menyelesaikan…" : "Selesai"}</button>
    {error && <p className="view-as-error" role="alert">{error}</p>}
    {/* Said out loud at five minutes and at one minute left; the ticking clock itself stays quiet. */}
    <p className="visually-hidden" role="status">{minutes === 5 || minutes === 1 ? `Tinggal ${minutes} menit melihat sebagai ${who}.` : ""}</p>
  </section>;
}

/** Controls that write: submit buttons outside forms that only read, file pickers, and anything marked `data-write`. */
const WRITE = 'button[type="submit"], form button:not([type]), input[type="submit"], input[type="file"], [data-write]';
const READ = "[data-view-as-bar], form[data-read], [data-read]";

/**
 * While `tip` is set, every write control on the page is dimmed (`aria-disabled`), described by the tip, and pressing,
 * submitting or dropping onto it does nothing but show the tip. Controls added later are marked as they appear, and
 * every mark is removed when the view ends.
 */
function useReadOnlyControls(tip: string | null) {
  const describedBy = useId();
  useEffect(() => {
    if (!tip) return;
    const marked = new Map<Element, string | null>();
    const note = document.createElement("span");
    note.id = describedBy; note.className = "visually-hidden"; note.textContent = tip;
    document.body.append(note);
    const tooltip = document.createElement("span");
    tooltip.className = "view-as-tip"; tooltip.setAttribute("role", "tooltip"); tooltip.textContent = tip; tooltip.hidden = true;
    document.body.append(tooltip);
    const lock = (element: Element) => {
      if (marked.has(element) || element.closest(READ)) return;
      marked.set(element, element.getAttribute("aria-disabled"));
      element.setAttribute("aria-disabled", "true");
      element.setAttribute("data-view-as-locked", "");
      element.setAttribute("aria-describedby", [element.getAttribute("aria-describedby"), describedBy].filter(Boolean).join(" "));
      // A file picker is often hidden behind its label, which is what the member sees and presses.
      if (element instanceof HTMLInputElement && element.type === "file") for (const label of element.labels ?? []) lockLabel(label);
    };
    const labels = new Set<Element>();
    const lockLabel = (label: Element) => { if (!labels.has(label)) { labels.add(label); label.setAttribute("data-view-as-locked", ""); } };
    const scan = () => document.querySelectorAll(WRITE).forEach(lock);
    scan();
    const observer = new MutationObserver(scan);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["type", "data-write"] });

    let hide: ReturnType<typeof setTimeout> | undefined;
    const show = (element: Element, linger = false) => {
      // A hidden file picker opened by a button of its own: point at that button instead.
      let box = element.getBoundingClientRect();
      if (!box.width && !box.height && document.activeElement) box = document.activeElement.getBoundingClientRect();
      tooltip.hidden = false;
      tooltip.style.left = `${Math.min(Math.max(8, box.left), window.innerWidth - tooltip.offsetWidth - 8)}px`;
      tooltip.style.top = `${box.top > tooltip.offsetHeight + 12 ? box.top - tooltip.offsetHeight - 6 : box.bottom + 6}px`;
      clearTimeout(hide);
      if (linger) hide = setTimeout(() => { tooltip.hidden = true; }, 2500);
    };
    const locked = (event: Event) => (event.target instanceof Element ? event.target.closest("[data-view-as-locked]") : null);
    const refuse = (event: Event) => {
      const element = locked(event);
      if (!element) return;
      event.preventDefault(); event.stopImmediatePropagation();
      show(element, true);
    };
    const refuseSubmit = (event: Event) => {
      const form = event.target instanceof Element ? event.target : null;
      if (!form || form.closest(READ)) return;
      event.preventDefault(); event.stopImmediatePropagation();
      const button = (event as SubmitEvent).submitter ?? form.querySelector("[data-view-as-locked]");
      if (button) show(button, true);
    };
    const enter = (event: Event) => { const element = locked(event); if (element) show(element); };
    const leave = (event: Event) => { if (locked(event)) tooltip.hidden = true; };
    const listeners: [string, EventListener][] = [["click", refuse], ["drop", refuse], ["submit", refuseSubmit], ["pointerover", enter], ["focusin", enter], ["pointerout", leave], ["focusout", leave]];
    for (const [type, listener] of listeners) document.addEventListener(type, listener, true);
    return () => {
      observer.disconnect();
      clearTimeout(hide);
      for (const [type, listener] of listeners) document.removeEventListener(type, listener, true);
      for (const [element, before] of marked) {
        if (before === null) element.removeAttribute("aria-disabled"); else element.setAttribute("aria-disabled", before);
        element.removeAttribute("data-view-as-locked");
        const rest = (element.getAttribute("aria-describedby") ?? "").split(" ").filter((id) => id && id !== describedBy).join(" ");
        if (rest) element.setAttribute("aria-describedby", rest); else element.removeAttribute("aria-describedby");
      }
      for (const label of labels) label.removeAttribute("data-view-as-locked");
      note.remove(); tooltip.remove();
    };
  }, [tip, describedBy]);
}
