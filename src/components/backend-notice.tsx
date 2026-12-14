"use client";

import { usePathname } from "next/navigation";
import { lazy, Suspense, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { elysia } from "@/lib/backend/config";
import { backendNotice, backendNoticeDue, backendNoticeQuiet } from "@/lib/backend-notice";

// The dialog, with react-aria, is downloaded only for a visitor who is going to see it.
const BackendNoticeDialog = lazy(() => import("./backend-notice-dialog").then(({ BackendNoticeDialog }) => ({ default: BackendNoticeDialog })));

function closedBefore() {
  try { return localStorage.getItem(backendNotice.seenKey) !== null; } catch { return false; }
}

function rememberClosed() {
  try { localStorage.setItem(backendNotice.seenKey, "1"); } catch { /* storage blocked: it shows again on the next page load */ }
}

/** A native modal `<dialog>` is open, such as the landing's loading screen or the league's pause notices. */
const nativeModalOpen = () => document.querySelector("dialog[open]") !== null;
const assumeOpen = () => true;

/**
 * Tells visitors once that the site moved to the Elysia backend (#878). Only an Elysia build renders it: on switch night
 * a Convex build of the same commit serves until the switch, and must say nothing. Mounted once in the root layout, so
 * it covers both hosts and every page; `challengeUrl` defaults to `backendNotice.challengeUrl`.
 */
export function BackendNotice({ challengeUrl = backendNotice.challengeUrl }: { challengeUrl?: string | null }) {
  return elysia ? <Popup challengeUrl={challengeUrl} /> : null;
}

/**
 * The member intake popup's pattern (#211): decided in the browser after hydration, from the clock and localStorage, so
 * the prerendered page never contains it. However it is closed, localStorage remembers it. It waits on pages where a
 * participant is mid-task (`backendNoticeQuiet`) and opens on the next other page, and waits while a native modal
 * dialog is open, which would otherwise sit above it and make it inert.
 */
function Popup({ challengeUrl }: { challengeUrl: string | null }) {
  const pathname = usePathname();
  const [due, setDue] = useState(false);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (backendNoticeDue(Date.now()) && !closedBefore()) setDue(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  // Watched only until the notice is closed.
  const watching = due && !closed;
  const subscribe = useCallback((notify: () => void) => {
    if (!watching) return () => {};
    const observer = new MutationObserver(notify);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
    return () => observer.disconnect();
  }, [watching]);
  const blocked = useSyncExternalStore(subscribe, nativeModalOpen, assumeOpen);

  if (!due) return null;
  return <Suspense fallback={null}>
    <BackendNoticeDialog
      isOpen={!closed && !blocked && !backendNoticeQuiet(pathname)}
      challengeUrl={challengeUrl}
      onClose={() => { rememberClosed(); setClosed(true); }}
    />
  </Suspense>;
}
