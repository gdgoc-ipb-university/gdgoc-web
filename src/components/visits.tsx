"use client";

import { useEffect } from "react";
import { beforeSend, hosts, paused } from "@/lib/visits";

export function Visits() {
  useEffect(() => {
    const www = process.env.NEXT_PUBLIC_ANALYTICS_WWW_ID;
    const league = process.env.NEXT_PUBLIC_ANALYTICS_LEAGUE_ID;
    if (!www || !league || !hosts[1] || !hosts.includes(location.hostname)) return;
    const script = document.createElement("script");
    script.src = "/api/g.js";
    script.referrerPolicy = "no-referrer";
    Object.assign(script.dataset, {
      websiteId: location.hostname === hosts[1] ? league : www, domains: hosts.join(","),
      hostUrl: location.origin, performance: "true", doNotTrack: "true", excludeHash: "true", beforeSend: "cleanVisit",
    });
    const controller = new AbortController();
    const { signal } = controller;
    function start() {
      if (signal.aborted || paused() || script.isConnected) return;
      window.cleanVisit = beforeSend;
      script.onload = () => window.dispatchEvent(new Event("visits-ready"));
      document.head.append(script);
    }
    // Keep public pages static. The server-only origin can change without a rebuild.
    void fetch(script.src, { method: "HEAD", cache: "no-store", signal }).then((res) => {
      if (!res.ok) return;
      window.addEventListener("visits-resume", start, { signal });
      start();
    }).catch(() => {});
    return () => { controller.abort(); script.remove(); };
  }, []);
  return null;
}
