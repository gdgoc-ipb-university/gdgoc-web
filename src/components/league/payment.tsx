"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { Arrow } from "@/components/icons";
import { readableError } from "@/lib/draft-session";
import { amountDue, bankLabel, chargeFor, isLive, vaBanks, type PaymentMethod, type VaBank } from "@/lib/league-payment";
import { priceLabel } from "@/lib/league-team";
import { countdownLabel, deviceLabel, wibLabel } from "@/lib/league-time";
import type { LeagueWave } from "@/lib/tech-league";
import { QrCode } from "../qr-code";
import { Select } from "../select";
import { CopyButton } from "./team";

type Attempt = NonNullable<FunctionReturnType<typeof api.leaguePayments.current>>;
type Mine = Extract<FunctionReturnType<typeof api.league.mine>, { eligible: true }>;
type Paid = NonNullable<NonNullable<Mine["team"]>["paid"]>;
type Lock = { wave: LeagueWave; price: number | null };

/**
 * The registration fee as the team home shows it; staging's test amount (`LEAGUE_PAYMENT_TEST`) reads "Rp1.000 (harga
 * uji)". The payment service fee is on top, by the method the captain picks (#611).
 */
export const amountLabel = (lock: Lock, test: boolean) => `${priceLabel(amountDue(lock, test))}${test ? " (harga uji)" : ""}`;

/**
 * The captain's "Bayar pendaftaran" on the team home (#461, PRD 8.4): QRIS by default or a virtual account bank, each
 * with its total and its payment service fee (#611), then the QR or the VA number and the total with a countdown to its
 * expiry, and "Buat ulang" once it has expired. Everything comes from
 * the server: a payment still live is shown again on any device, and a paid one turns the step "Terdaftar" through
 * `league.mine`. Teammates never reach this; they see that the captain pays.
 */
export function LeaguePayment({ lock, now, test }: { lock: Lock; now: number; test: boolean }) {
  const current = useQuery(api.leaguePayments.current, {});
  const amount = amountDue(lock, test);
  if (amount === null) return <p className="field-hint">Harga gelombang timmu belum ditetapkan panitia. Tombol bayar muncul di sini begitu harganya diumumkan.</p>;
  if (current === undefined) return <p className="field-hint" role="status">Memuat pembayaran…</p>;
  if (current && isLive(current, now)) {
    return current.status === "claimed" ? <p className="league-pay-wait" role="status">Menyiapkan kode pembayaran dari Ngonlenin…</p> : <PaymentCode attempt={current} now={now} />;
  }
  return <PayForm price={amount} last={current} />;
}

/** Why the form shows again: the last code expired, or the last try did not go through. */
function lastNote(last: Attempt | null) {
  if (!last || last.status === "paid") return null;
  if ((last.status === "pending" || last.status === "expired") && last.expiresAt) {
    return `Kode pembayaran sebelumnya kedaluwarsa ${wibLabel(last.expiresAt)}. Kalau timmu sudah membayar dengan kode itu, tunggu beberapa menit: pembayarannya tetap tercatat di sini.`;
  }
  return "Kode pembayaran belum berhasil dibuat. Coba lagi; kalau gagal terus, hubungi panitia.";
}

/** A method's radio: what it is, then its total and its payment service fee, so the cheaper choice shows. */
function MethodOption({ method, label, hint, price, checked, onChange }: { method: PaymentMethod; label: string; hint: string; price: number; checked: boolean; onChange: () => void }) {
  const { fee, total } = chargeFor(price, method);
  return <label className="league-track"><input type="radio" name="league-pay-method" value={method} checked={checked} onChange={onChange} />
    <span>{label}<small>{hint}</small>
      <strong className="league-pay-total">Total {priceLabel(total)}</strong><small>Biaya layanan pembayaran {priceLabel(fee)}</small></span></label>;
}

function PayForm({ price, last }: { price: number; last: Attempt | null }) {
  const pay = useMutation(api.leaguePayments.pay);
  // The merchant API takes fewer banks than the old one (#755); until the list loads, every bank shows.
  const offered = useQuery(api.leaguePayments.banks, {});
  const [method, setMethod] = useState<PaymentMethod>("qris");
  const [bank, setBank] = useState<VaBank | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [bankError, setBankError] = useState("");
  const note = lastNote(last);
  const again = Boolean(last && last.status !== "paid" && last.expiresAt);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (method === "va" && !bank) { setBankError("Pilih bank untuk virtual account."); return; }
    setBusy(true); setError("");
    try { await pay(method === "va" ? { method, bank: bank as VaBank } : { method }); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  return <form className="league-register league-pay" onSubmit={(event) => void submit(event)} noValidate>
    {note && <p className="app-notice" role="status">{note}</p>}
    <p>Kapten membayar sekali, untuk seluruh tim: biaya pendaftaran ditambah biaya layanan pembayaran, yang besarnya tergantung cara bayar. Kode QRIS berlaku 2,5 menit, nomor virtual account 60 menit.</p>
    <fieldset className="league-track-field" disabled={busy}><legend>Cara bayar</legend>
      <div className="league-tracks league-pay-methods">
        <MethodOption method="qris" label="QRIS" hint="Pindai dengan aplikasi bank atau dompet digital" price={price} checked={method === "qris"} onChange={() => setMethod("qris")} />
        <MethodOption method="va" label="Virtual account" hint="Transfer dari aplikasi bank atau ATM" price={price} checked={method === "va"} onChange={() => setMethod("va")} />
      </div>
    </fieldset>
    {method === "va" && <Select id="league-pay-bank" label="Bank" value={bank} placeholder="Pilih bank" required disabled={busy} error={bankError}
      onChange={(code) => { setBank(code); setBankError(""); }} options={vaBanks.filter((item) => !offered || offered.includes(item.code)).map((item) => ({ value: item.code, label: item.label }))} />}
    <button type="submit" className="button button-blue" disabled={busy}>{busy ? "Membuat kode…" : again ? "Buat ulang" : "Bayar pendaftaran"} <Arrow /></button>
    {error && <p className="field-error" role="alert">{error}</p>}
    <p className="field-hint">Pembayaran diproses Ngonlenin (ngonlenin.id). Biaya layanan pembayaran adalah biaya penyedia pembayaran, bukan biaya panitia, dan tidak dikembalikan.</p>
  </form>;
}

function PaymentCode({ attempt, now }: { attempt: Attempt; now: number }) {
  const expiresAt = attempt.expiresAt!;
  const countdown = countdownLabel(expiresAt, now);
  const device = deviceLabel(expiresAt);
  const amount = priceLabel(attempt.amount);
  return <div className="league-register league-pay">
    <p className="league-pay-breakdown">Biaya pendaftaran {priceLabel(attempt.price)} + biaya layanan pembayaran {priceLabel(attempt.fee)} = <strong>{amount}</strong></p>
    {attempt.method === "qris" && attempt.qrCode ? <figure className="league-qris">
      <QrCode value={attempt.qrCode} label={`Kode QRIS untuk membayar ${amount}`} />
      <figcaption>Pindai dengan aplikasi bank atau dompet digital yang mendukung QRIS. Total {amount} sudah tercantum di kode.</figcaption>
    </figure> : <>
      <dl className="league-team-facts league-va">
        <div><dt>Bank</dt><dd>{bankLabel(attempt.bank)}</dd></div>
        <div><dt>Nomor virtual account</dt><dd className="league-code">{attempt.vaNumber}</dd></div>
        <div><dt>Total bayar</dt><dd>{amount}</dd></div>
      </dl>
      <p className="league-va-copy"><CopyButton text={attempt.vaNumber ?? ""} label="Salin nomor" /> <span className="field-hint">Transfer tepat {amount} dari aplikasi atau ATM {bankLabel(attempt.bank)}.</span></p>
    </>}
    <p className="league-deadline">
      <span>Berlaku sampai <strong>{wibLabel(expiresAt)}</strong>{device && <> ({device})</>}</span>
      {countdown && <span className="league-countdown">{countdown}</span>}
    </p>
    <p className="field-hint">Referensi <span className="league-code">{attempt.reference}</span>. Halaman ini berubah menjadi Terdaftar begitu pembayaran diterima, biasanya dalam satu menit. Ingin cara bayar lain? Buat ulang setelah kode ini kedaluwarsa.</p>
  </div>;
}

/**
 * "Terdaftar", for every member once the team has paid: the registration fee, the payment service fee and the total
 * paid (#611), when, and our reference (PRD 8.4). A transfer staff marked paid has no service fee.
 */
export function LeaguePaid({ paid }: { paid: Paid }) {
  return <dl className="league-team-facts">
    <div><dt>Status</dt><dd>Terdaftar</dd></div>
    <div><dt>Total dibayar</dt><dd>{priceLabel(paid.amount)}<small>Biaya pendaftaran {priceLabel(paid.price)} + biaya layanan pembayaran {priceLabel(paid.fee)}</small></dd></div>
    <div><dt>Waktu bayar</dt><dd>{wibLabel(paid.paidAt)}</dd></div>
    <div className="league-fact-wide"><dt>Referensi</dt><dd className="league-code">{paid.reference}</dd></div>
  </dl>;
}
