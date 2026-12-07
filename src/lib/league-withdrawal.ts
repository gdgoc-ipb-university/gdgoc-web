import { maxReasonLength } from "./league-document";
import type { FileField } from "./league-submission";
import { registrationState } from "./league-team";

// Withdrawing from Tech League once a team is registered (#589): a member leaves their team, or the captain withdraws
// the whole team, each with a signed statement the committee confirms. Before a team is registered, "Keluar dari tim"
// needs none of this. The requests, the upload and the staff decision are `convex/leagueWithdrawals.ts`.

export type WithdrawalKind = "member" | "team";
/** Where a request stands: its statement still uploading, waiting for the committee, decided, or taken back. */
export type WithdrawalState = "pending" | "rejected" | "waiting" | "confirmed" | "refused" | "cancelled";

/**
 * The two withdrawals: the button's words, and Program & Development's template for the statement with the title they
 * give it. The templates are Google Docs in P&D's berkas folder (ipb.link/berkas-tech-league, "Surat Pernyataan"),
 * reached through their short links, so P&D can replace a document without a change here (#656).
 */
export const leagueWithdrawals: Record<WithdrawalKind, { label: string; template: string; templateTitle: string; who: string }> = {
  member: { label: "Mengundurkan diri dari tim", template: "https://ipb.link/pengunduran-anggota-tech-league", templateTitle: "Template Surat Pernyataan Pengunduran Diri Anggota Tim", who: "anggota" },
  team: { label: "Tim mengundurkan diri", template: "https://ipb.link/pengunduran-tim-tech-league", templateTitle: "Template Surat Pernyataan Pengunduran Tim", who: "tim" },
};

/** The signed statement: one PDF, at most 2 MB, from the template. */
export const withdrawalStatement: FileField = {
  key: "pernyataan", kind: "file", label: "Surat pernyataan pengunduran diri", hint: "Isi template panitia, tanda tangani, lalu simpan sebagai PDF.", required: true, formats: ["pdf"], maxBytes: 2 * 1024 * 1024,
};

export const withdrawalLabels: Record<Exclude<WithdrawalState, "pending" | "rejected">, string> = {
  waiting: "Menunggu konfirmasi panitia", confirmed: "Dikonfirmasi", refused: "Ditolak", cancelled: "Dibatalkan",
};
/** What a withdrawn team is called, on Dashboard Peserta and for staff. */
export const withdrawnLabel = "Mengundurkan diri";
/** The fee rule the guidebooks state, said in both forms. */
export const noRefund = "Biaya pendaftaran dan biaya layanan pembayaran tidak dikembalikan.";
/** The longest reason staff write when refusing a request, as for a document asked again. */
export const maxRefusalLength = maxReasonLength;
/** How many statements one team may start uploading in an hour. */
export const withdrawalLimits = { uploadsPerHour: 10, windowMs: 3_600_000 } as const;

/**
 * Whether a team is locked: "Daftar" pressed and its deadline to pay not passed, or paid. A locked team's members leave
 * only through a withdrawal the committee confirms; before that, "Keluar dari tim" and the captain's "Keluarkan" work.
 */
export function teamLocked(team: Parameters<typeof registrationState>[0], now: number) {
  const state = registrationState(team, now);
  return state === "pending" || state === "paid";
}

/** The name staff download a statement under: the team's internal code, the kind and who asked. */
export const withdrawalFileName = (code: string, kind: WithdrawalKind, member: string) => `${code}_PENGUNDURAN-${kind === "team" ? "TIM" : "ANGGOTA"}_${member.trim().replace(/\s+/g, "-")}.pdf`;
