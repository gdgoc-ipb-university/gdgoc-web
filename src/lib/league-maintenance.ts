import { closeOverride, wibLabel } from "./league-time";

// Tech League maintenance: a switch on the Convex deployment that pauses team registration, payment, or both, for a
// while, without a release. `convex/league.ts` reads it and refuses the paused mutations; the league pages show it in
// a popup (`components/league/maintenance.tsx`).

export const maintenanceParts = ["registration", "payment"] as const;
export type MaintenancePart = (typeof maintenanceParts)[number];

/** What is paused, and until when (null: until the switch is turned off). */
export type LeagueMaintenance = { parts: MaintenancePart[]; until: number | null };

/**
 * Reads the switch from the deployment's variables:
 * - `LEAGUE_MAINTENANCE`: the paused parts, comma-separated: `registration`, `payment`, or `all` for both. Unset or
 *   empty means nothing is paused; unknown words are ignored.
 * - `LEAGUE_MAINTENANCE_UNTIL`: when the pause ends by itself, an ISO date-time with its offset
 *   ("2026-12-08T03:00:00+07:00"). Unset or not a date-time: until `LEAGUE_MAINTENANCE` is removed.
 * Null when nothing is paused.
 */
export function maintenanceFrom(env: { LEAGUE_MAINTENANCE?: string; LEAGUE_MAINTENANCE_UNTIL?: string }): LeagueMaintenance | null {
  const words = (env.LEAGUE_MAINTENANCE ?? "").split(",").map((word) => word.trim().toLowerCase()).filter(Boolean);
  const parts = words.includes("all") ? [...maintenanceParts] : maintenanceParts.filter((part) => words.includes(part));
  return parts.length ? { parts, until: closeOverride(env.LEAGUE_MAINTENANCE_UNTIL) } : null;
}

/** The parts paused at `now`: none once `until` has passed. */
export function pausedAt(maintenance: LeagueMaintenance | null, now: number): MaintenancePart[] {
  if (!maintenance || (maintenance.until !== null && now >= maintenance.until)) return [];
  return maintenance.parts;
}

const partLabel: Record<MaintenancePart, string> = { registration: "pendaftaran tim", payment: "pembayaran" };

/** "pendaftaran tim dan pembayaran" */
export function pausedLabel(parts: MaintenancePart[]) {
  return parts.map((part) => partLabel[part]).join(" dan ");
}

/** What a refused mutation says: what is paused and when it comes back. */
export function maintenanceMessage(parts: MaintenancePart[], until: number | null) {
  const what = pausedLabel(parts);
  const label = what.charAt(0).toUpperCase() + what.slice(1);
  return until !== null
    ? `${label} Tech League sedang dalam pemeliharaan sampai ${wibLabel(until)}. Coba lagi setelah itu.`
    : `${label} Tech League sedang dalam pemeliharaan. Coba lagi nanti.`;
}
