import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import { paymentReady, registrationState } from "./league-registration";
import { guestVisitor, type LeagueVisitor } from "./league-status";

// Apart from league-status.ts because it is typed by Convex's generated api: league-status.ts is shared with the
// gdgoc-api backend, which has neither (ADR 0025).

type Mine = FunctionReturnType<typeof api.league.mine>;

/**
 * The one adapter from `league.mine` to the button, read at `now` on the browser's clock like Dashboard Peserta: the
 * participant profile (#458), the team, and where it stands with registration (`registrationState`, from Daftar's lock
 * and staff's import, #459, and its paid payment, #461). Payment counts as open only once the deployment has Ngonlenin's
 * key (`paymentReady`), so the button never says "Bayar pendaftaran" before paying works. Without a profile, `mine` gives
 * only the name of a team the account is already in. Null for an account the league refuses (deactivated by staff), so
 * the button keeps what the page rendered.
 */
export function visitorFromMine(mine: Mine, now: number): LeagueVisitor | null {
  if (!mine.eligible) {
    if (mine.reason === "signedOut") return { ...guestVisitor, openEarly: mine.openEarly };
    if (mine.reason === "profile") return { ...guestVisitor, signedIn: true, team: mine.teamName !== null, openEarly: mine.openEarly };
    return null;
  }
  const { team } = mine;
  const registration = team ? registrationState(team, now) : "none";
  const paid = registration === "paid";
  return {
    signedIn: true, profile: true, team: team !== null, registered: paid || registration === "pending", paid,
    paymentOpen: paymentReady(mine.paymentConfigured, now, mine.paymentTest), payBy: team?.lock?.payBy ?? null, openEarly: mine.openEarly,
  };
}
