import { vaBanks } from "./league-payment";
import { leagueTracks } from "./league-team";
import { startOfDay } from "./schedule";
import { techLeagueFees } from "./tech-league";

// The Tech League payment log for staff (#838): its two views and the filters both share, as the URL and
// `convex/leaguePaymentLog.ts` read them.

export const logKinds = ["locked", "claimed", "created", "failed", "timedOut", "webhook", "paid", "expired", "markedPaid", "payByExtended", "withdrawn"] as const;
export type LogKind = (typeof logKinds)[number];
export const logKindLabels: Record<LogKind, string> = {
  locked: "Daftar", claimed: "Mulai bayar", created: "Kode dibuat", failed: "Gagal", timedOut: "Tanpa jawaban", webhook: "Webhook",
  paid: "Lunas", expired: "Kedaluwarsa", markedPaid: "Tandai lunas", payByExtended: "Batas bayar diperpanjang", withdrawn: "Tim mundur",
};

/** Grouped by team, the default, or every event in time order. */
export const logViews = ["tim", "semua"] as const;
export type LogView = (typeof logViews)[number];
export const logViewLabels: Record<LogView, string> = { tim: "Per tim", semua: "Semua kejadian" };

/** A team's payment now: paid (an attempt or the import), waiting, its latest attempt expired or failed, or none yet. */
export const logStatuses = ["all", "paid", "waiting", "expired", "failed", "none"] as const;
export type LogStatus = (typeof logStatuses)[number];
export const logStatusLabels: Record<LogStatus, string> = { all: "Semua", paid: "Lunas", waiting: "Menunggu", expired: "Kedaluwarsa", failed: "Gagal", none: "Belum bayar" };

/** How an event's attempt is paid: QRIS, a virtual account at any or one bank, or staff's transfer. */
export const logMethods = ["all", "qris", "va", ...vaBanks.map((bank) => `va:${bank.code}`), "transfer"] as readonly string[];
export const logMethodLabel = (method: string) =>
  method === "all" ? "Semua cara" : method === "qris" ? "QRIS" : method === "va" ? "Virtual account" : method === "transfer" ? "Transfer manual"
    : `VA ${vaBanks.find((bank) => `va:${bank.code}` === method)?.label ?? method.slice(3).toUpperCase()}`;

export const logWaves = ["all", ...techLeagueFees.waves.map((wave) => wave.key)] as readonly string[];
export const logTracks = ["all", ...leagueTracks.map((track) => track.key)] as readonly string[];
/** "Hanya masalah": failures, mismatches, webhooks no attempt knows, second payments, and expiries no payment followed. */
export const logProblemFilters = ["all", "only"] as const;

export const logProblems = ["failed", "mismatch", "unmatched", "twice", "expired"] as const;
export type LogProblem = (typeof logProblems)[number];
export const logProblemLabels: Record<LogProblem, string> = {
  failed: "Gagal", mismatch: "Jumlah berbeda", unmatched: "Tanpa percobaan", twice: "Dibayar dua kali", expired: "Kedaluwarsa, belum bayar",
};

/** Every WIB day the date filter takes, "" for none, from payment opening to well past the last deadline. */
export const logDays: readonly string[] = ["", ...Array.from({ length: 84 }, (_, index) => new Date(Date.UTC(2026, 11, 7 + index)).toISOString().slice(0, 10))];

export type LogFilters = {
  search: string; kind: "all" | LogKind; status: LogStatus; method: string; wave: string; track: string; from: string; to: string; problems: (typeof logProblemFilters)[number];
};
export const noLogFilters: LogFilters = { search: "", kind: "all", status: "all", method: "all", wave: "all", track: "all", from: "", to: "", problems: "all" };

const oneOf = <T extends string>(values: readonly T[], value: string): T => (values.includes(value as T) ? value : values[0]) as T;

/** Filters as the server takes them: anything it doesn't know reads as no filter. */
export function logFiltersFrom(raw: Record<keyof LogFilters, string>): LogFilters {
  return {
    search: raw.search.trim().slice(0, 80), kind: oneOf(["all", ...logKinds], raw.kind), status: oneOf(logStatuses, raw.status), method: oneOf(logMethods, raw.method),
    wave: oneOf(logWaves, raw.wave), track: oneOf(logTracks, raw.track), from: oneOf(logDays, raw.from), to: oneOf(logDays, raw.to), problems: oneOf(logProblemFilters, raw.problems),
  };
}

/** The filters that pick events rather than teams: what happened, how it was paid, and when. */
export const filtersEvents = (filters: LogFilters) => filters.kind !== "all" || filters.method !== "all" || Boolean(filters.from || filters.to);

/** The WIB days `from` and `to` as a time range, end exclusive; either may be open. Swapped when given backwards. */
export function dayRange(from: string, to: string) {
  const [first, last] = from && to && from > to ? [to, from] : [from, to];
  return { start: first ? startOfDay(first) : 0, end: last ? startOfDay(last) + 86_400_000 : 8.64e15 };
}

/** Whether an event's attempt was paid by `method`, as the filter writes it. */
export function paidBy(event: { method?: string; bank?: string }, method: string) {
  if (method === "all") return true;
  if (method.startsWith("va:")) return event.method === "va" && event.bank === method.slice(3);
  return event.method === method;
}
