import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import { leagueHref } from "./league";
import { dayLabel, wibLabel, windowLabels } from "./schedule";
import { teamRegistrationState, techLeague } from "./tech-league";

/**
 * What the league's main button needs to know about the visitor (`docs/TECH_LEAGUE_PRD.md` 8.1 and section 6, #460).
 * `visitorFromMine` fills it from `league.mine`; a field the server does not report yet stays false.
 */
export type LeagueVisitor = {
  signedIn: boolean;
  /** A complete participant profile this season (#458). */
  profile: boolean;
  /** In a team this season. */
  team: boolean;
  /** The captain pressed Daftar, locking the wave and its price (#459). A lock that lapsed unpaid is false again. */
  registered: boolean;
  /** The locked price is paid. */
  paid: boolean;
  /** Payment is open on this deployment (M1b, #461); until then a registered team waits on its team home. */
  paymentOpen: boolean;
  /** The deadline to pay the locked price, when the server gives one. */
  payBy?: number | null;
  /** Teams form outside the window: staging's development deployment only (`LEAGUE_TEAMS_OPEN`, #455). */
  openEarly?: boolean;
};

export const guestVisitor: LeagueVisitor = { signedIn: false, profile: false, team: false, registered: false, paid: false, paymentOpen: false };

export type LeagueActionState = "signIn" | "profile" | "teamsUpcoming" | "formTeam" | "register" | "pay" | "teamHome";

/** The main button: its label and where it goes, with a line about the team when the button alone does not say it. */
export type LeagueAction = { state: LeagueActionState; label: string; href: string; note?: string };

/**
 * The one next step for this visitor at `now`, or null when there is none: signed out or without a team once team
 * registration has closed. Every step opens Daftar, the team home, which carries the action itself. States of later
 * milestones (submitting, selection, the final, results) come with them; until then a paid team gets its team home.
 */
export function leagueAction(visitor: LeagueVisitor, now: number): LeagueAction | null {
  const window = teamRegistrationState(now, visitor.openEarly);
  const { opens, closes } = windowLabels(techLeague.registration);
  const action = (state: LeagueActionState, label: string, note?: string): LeagueAction => ({ state, label, href: leagueHref("/daftar"), ...(note ? { note } : {}) });
  if (!visitor.signedIn) return window === "closed" ? null : action("signIn", "Daftar");
  if (visitor.team) {
    const home = (note: string) => action("teamHome", "Buka halaman tim", note);
    if (visitor.paid) return home("Timmu sudah terdaftar dan lunas.");
    if (visitor.registered) {
      if (!visitor.paymentOpen) return home("Gelombang dan harga timmu sudah terkunci. Pembayaran dibuka di halaman tim.");
      return action("pay", "Bayar pendaftaran", visitor.payBy ? `Bayar sebelum ${wibLabel(visitor.payBy)}.` : undefined);
    }
    if (window === "closed") return home(`Pendaftaran tim sudah ditutup ${closes}.`);
    // A member already in a team still confirms their own profile before the captain can register (PRD 8.3).
    if (!visitor.profile) return action("profile", "Lengkapi profil");
    return window === "open" ? action("register", "Selesaikan pendaftaran") : home(`Pendaftaran tim dibuka ${opens}.`);
  }
  if (window === "closed") return null;
  if (!visitor.profile) return action("profile", "Lengkapi profil");
  // "Tim dibentuk mulai 7 Desember": the status above the button gives the year, the weekday and the hour.
  return window === "upcoming" ? action("teamsUpcoming", `Tim dibentuk mulai ${dayLabel(techLeague.registration.opensAt).replace(/ \d{4}$/, "")}`) : action("formTeam", "Bentuk tim");
}

/** A guest's button now, for the landing, which is revalidated hourly like its registration status. */
export function currentGuestAction() {
  return leagueAction(guestVisitor, Date.now());
}

type Mine = FunctionReturnType<typeof api.league.mine>;

/**
 * The one adapter from `league.mine` to the button. On `main` today, finished member onboarding stands in for the
 * participant profile, and `mine` says nothing of registration or payment, so those stay false; #458 and #459 change
 * what `mine` returns, and only this function follows. Null for an account the league refuses (deactivated by staff),
 * so the button keeps what the page rendered.
 */
export function visitorFromMine(mine: Mine): LeagueVisitor | null {
  if (!mine.eligible) {
    if (mine.reason === "signedOut") return guestVisitor;
    if (mine.reason === "onboarding") return { ...guestVisitor, signedIn: true };
    return null;
  }
  return { ...guestVisitor, signedIn: true, profile: true, team: mine.team !== null, openEarly: mine.openEarly };
}

/** Each of the guidebook, rubric and helpdesk links once Program & Development sets it, in that order (PRD 8.1). */
export type LeagueLinkUrls = { guidebookUrl: string | null; rubricUrl: string | null; helpdeskUrl: string | null };

export function leagueLinks(urls: LeagueLinkUrls) {
  const links = [
    { key: "guidebook", label: "Baca guidebook", href: urls.guidebookUrl },
    { key: "rubric", label: "Lihat rubrik penilaian", href: urls.rubricUrl },
    { key: "helpdesk", label: "Tanya helpdesk", href: urls.helpdeskUrl },
  ];
  return links.filter((link): link is { key: string; label: string; href: string } => Boolean(link.href));
}
