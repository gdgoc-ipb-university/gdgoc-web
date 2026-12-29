import { toCsv } from "gdgoc-api/packages/shared/src/lib/assignment-export";
import { bankLabel, methodLabels, statusLabels, viaLabels, type AttemptMethod, type PaymentStatus, type PaymentVia } from "gdgoc-api/packages/shared/src/lib/league-payment";
import { jakartaStamp } from "gdgoc-api/packages/shared/src/lib/league-team";
import { waveOf, type LeagueWave } from "gdgoc-api/packages/shared/src/lib/tech-league";

/** One payment attempt as staff see it (`leaguePayments.staffPayments`, and every one for the CSV from `leaguePayments.exportAttempts`). */
export type StaffPayment = {
  team: { name: string; code: string } | null; wave: LeagueWave; price: number; fee: number; amount: number; method: AttemptMethod; bank: string | null; status: PaymentStatus;
  reference: string; paymentTransactionId: string | null; createdAt: number; expiresAt: number | null; paidAt: number | null;
  confirmedVia: PaymentVia | null; confirmedBy: string | null; reason: string | null; error: string | null;
};

/** "QRIS", "Virtual account BCA" or "Transfer bank (manual)". */
export const paymentMethodText = (row: { method: AttemptMethod; bank: string | null }) => row.method === "va" && row.bank ? `${methodLabels.va} ${bankLabel(row.bank)}` : methodLabels[row.method];

/** Who confirmed a paid attempt: Ngonlenin's webhook, the minute check, or staff by name. */
export const confirmedText = (row: { confirmedVia: PaymentVia | null; confirmedBy: string | null }) =>
  row.confirmedVia === "staff" && row.confirmedBy ? `${viaLabels.staff} (${row.confirmedBy})` : row.confirmedVia ? viaLabels[row.confirmedVia] : "";

const stamp = (time: number | null) => time === null ? null : jakartaStamp(time);

/**
 * Every attempt for staff as a spreadsheet, newest first as listed: one row per attempt, failed and expired ones too.
 * `jumlah` is the total asked of the team, `biaya_pendaftaran` the registration fee in it and `biaya_layanan` the
 * payment service fee (#611).
 */
export function paymentsCsv(rows: StaffPayment[]) {
  return toCsv([
    ["referensi", "kode_tim", "nama_tim", "gelombang", "biaya_pendaftaran", "biaya_layanan", "jumlah", "cara_bayar", "status", "dibuat", "kedaluwarsa", "lunas", "id_ngonlenin", "dikonfirmasi", "alasan", "catatan"],
    ...rows.map((row) => [
      row.reference, row.team?.code ?? null, row.team?.name ?? null, waveOf(row.wave).label, row.price, row.fee, row.amount, paymentMethodText(row), statusLabels[row.status],
      stamp(row.createdAt), stamp(row.expiresAt), stamp(row.paidAt), row.paymentTransactionId, confirmedText(row) || null, row.reason, row.error,
    ]),
  ]);
}

export function paymentsFileName(now: number) {
  return `tech-league-pembayaran-${jakartaStamp(now).slice(0, 10)}.csv`;
}
