// Where a team stands with registration, apart from the rest of `league-team.ts` so the league landing's button (#460)
// reads it without the staff spreadsheet code. `league-team.ts` re-exports it.

export type RegistrationState = "none" | "pending" | "lapsed" | "paid";

/**
 * Where a team stands with registration (PRD 8.4): "Terdaftar" once paid; "Menunggu pembayaran" while the lock from
 * "Daftar" holds, or for an unpaid registration staff imported from Program & Development's form (#183); "Batas bayar
 * lewat" once the lock's deadline passed unpaid; else "Belum terdaftar". Read on the caller's clock, so a lapse shows
 * without a write. Paying arrives with #461.
 */
export function registrationState(team: { registration: { paid: boolean } | null; lock: { payBy: number } | null }, now: number): RegistrationState {
  if (team.registration?.paid) return "paid";
  if (team.lock) return now <= team.lock.payBy ? "pending" : "lapsed";
  return team.registration ? "pending" : "none";
}
