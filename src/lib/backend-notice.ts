import { pesertaSections } from "./league-peserta";

/**
 * The one-time notice that the site moved to the Elysia backend (#878, E20 #846). Only builds with
 * NEXT_PUBLIC_BACKEND=elysia show it; see components/backend-notice.tsx.
 */
export const backendNotice = {
  /** Set in this browser once the notice is closed. Versioned, so a later notice can show again with a new key. */
  seenKey: "gdgoc:notice:elysia-backend:v1",
  /** The last moment it shows: 31 January 2027, 23:59 WIB. */
  lastShownAt: Date.parse("2027-01-31T23:59:59.999+07:00"),
  /** P&D's Challenge about the move. `null` until it is posted; the link shows only once it is set. */
  challengeUrl: null as string | null,
};

/** Whether the notice is still worth showing at `now`, before the visitor's own dismissal is considered. */
export const backendNoticeDue = (now: number) => now <= backendNotice.lastShownAt;

/** Pages where a participant is mid-task: the payment step, and the Dokumen and Karya uploads in Dashboard Peserta. */
const quietPaths = pesertaSections.filter(({ key }) => key === "pendaftaran" || key === "dokumen" || key === "karya").map(({ path }) => path);

/**
 * Whether the notice waits on this page and opens on the next one instead. Dashboard Peserta's paths are the same on the
 * league host (`/peserta/…`) and under `/league` on the main host, where the league is previewed without its own host.
 */
export function backendNoticeQuiet(pathname: string | null) {
  const path = (pathname ?? "").replace(/^\/league(?=\/|$)/, "");
  return quietPaths.some((quiet) => path === quiet || path.startsWith(`${quiet}/`));
}
