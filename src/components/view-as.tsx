"use client";

import { createContext, useContext, useEffect, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import type { FunctionReturnType } from "convex/server";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

// "Lihat sebagai" in the browser (#804, ADR 0024). While the session views the site as someone, every page that reads
// the account stays the member's but cannot write: the client refuses every write before sending it (the server
// refuses anyway), and write controls are dimmed with a tooltip.

export type ViewAs = NonNullable<FunctionReturnType<typeof api.viewAs.current>>;

const ViewAsContext = createContext<ViewAs | null>(null);

/** The session's running view, or null: for pages that leave out what can't work during one. */
export function useViewAs() { return useContext(ViewAsContext); }

/** Whom a view shows, as the page names it. */
export function viewedLabel(view: Pick<ViewAs, "mode" | "name">) {
  return view.mode === "role" && view.name !== "Member tanpa peran" ? `peran “${view.name}”` : view.name;
}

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

/**
 * Mounted by `MemberProvider` inside its Convex provider: reads the view, locks the page's write controls, and hands
 * `onReadOnly` the refusal its client gives every write while the view runs (null when none runs).
 */
export function ViewAsLayer({ children, onReadOnly }: { children: ReactNode; onReadOnly?: (tip: string | null) => void }) {
  const { isAuthenticated } = useConvexAuth();
  const view = useQuery(api.viewAs.current, isAuthenticated ? {} : "skip") ?? null;
  const first = useFirstHolder();
  const tip = view ? readOnlyTip(view) : null;
  useEffect(() => {
    onReadOnly?.(tip);
    return () => onReadOnly?.(null);
  }, [onReadOnly, tip]);
  return <ViewAsContext.Provider value={view}>{children}{first && <ReadOnlyControls tip={tip} />}</ViewAsContext.Provider>;
}

function ReadOnlyControls({ tip }: { tip: string | null }) {
  useReadOnlyControls(tip);
  return null;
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
