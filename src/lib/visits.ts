import { leagueUrl } from "gdgoc-api/packages/shared/src/lib/league";
import { siteUrl } from "gdgoc-api/packages/shared/src/lib/site";

export const hosts = [new URL(siteUrl).hostname, leagueUrl && new URL(leagueUrl).hostname];

function clean(raw: string) {
  if (!raw) return "";
  try {
    const url = new URL(raw, location.origin);
    if (!/^https?:$/.test(url.protocol)) return "";
    if (!hosts.includes(url.hostname)) return url.origin;
    const parts = url.pathname.split("/").map(decodeURIComponent);
    const path = parts.map((part, i) => {
      if (!part) return "";
      if (parts[i - 1] === "k") return ":token";
      if (parts[i - 1] === "dokumen" || part.length >= 16 || /^\d{4,}$|[@/?#%]/.test(part)) return ":id";
      return encodeURIComponent(part);
    }).join("/");
    const query = new URLSearchParams();
    for (const [key, value] of url.searchParams) if (/^utm_\w+$/i.test(key)) query.append(key, value);
    return (raw.startsWith("/") && !raw.startsWith("//") ? "" : url.origin) + path + (query.size ? `?${query}` : "");
  } catch { return ""; }
}

// Multiple view layers can coexist. Block even the initial pageview until each knows its session.
let pauses = 0;
export function pauseVisits() {
  pauses++;
  return () => { if (!--pauses) queueMicrotask(() => window.dispatchEvent(new Event("visits-resume"))); };
}
export const paused = () => pauses > 0;

export function beforeSend(type: string, payload: Record<string, unknown>) {
  if (paused() || (type !== "event" && type !== "performance")) return null;
  const url = clean(String(payload.url ?? ""));
  if (!url) return null;
  // Allow measurements, not document titles, identity or arbitrary event properties.
  const event: Record<string, unknown> = { url, referrer: clean(String(payload.referrer ?? "")) };
  for (const key of ["website", "hostname", "language", "screen", "name", "lcp", "inp", "cls", "fcp", "ttfb", "duration"]) {
    if (key in payload) event[key] = payload[key];
  }
  if ((payload.name === "upload_started" || payload.name === "upload_finished") && payload.data && typeof payload.data === "object" && "kind" in payload.data) {
    event.data = { kind: payload.data.kind };
  }
  return event;
}

type Action = "register_cta" | "google_sign_in_start" | "participant_profile_saved" | "team_created" | "team_joined"
  | "qris_shown" | "payment_paid_seen" | "kumpulkan_submitted" | "discord_connect_start" | "twibbon_download";

declare global {
  interface Window {
    umami?: { track(name: string, data?: { kind: string }): void };
    cleanVisit?: typeof beforeSend;
  }
}

export function record(...[name, kind]: [Action] | ["upload_started" | "upload_finished", string]) {
  if (typeof window !== "undefined" && !paused()) window.umami?.track(name, kind ? { kind } : undefined);
}
