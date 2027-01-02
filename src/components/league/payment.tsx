"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@/lib/backend/hooks";
import { record } from "@/lib/visits";
import { api, type Answer } from "@/lib/backend/api";
import { Arrow } from "@/components/icons";
import { PixelIcon, type PixelIconName } from "@/components/pixel-icons";
import { readableError } from "@/lib/draft-session";
import { amountDue, bankLabel, chargeFor, isLive, isVaBank, vaBanks, type PaymentMethod, type VaBank } from "gdgoc-api/packages/shared/src/lib/league-payment";
import { pesertaHref } from "@/lib/league-peserta";
import { priceLabel } from "gdgoc-api/packages/shared/src/lib/league-team";
import { deviceLabel, wibLabel, wibTimeLabel } from "gdgoc-api/packages/shared/src/lib/league-time";
import type { LeagueWave } from "gdgoc-api/packages/shared/src/lib/tech-league";
import { QrCode } from "../qr-code";
import { Select } from "../select";
import { useServerOffset } from "./server-clock";
import { CopyButton } from "./team";

type Attempt = NonNullable<Answer<typeof api.leaguePayments.current>>;
type Mine = Extract<Answer<typeof api.league.mine>, { eligible: true }>;
type Paid = NonNullable<NonNullable<Mine["team"]>["paid"]>;
type Lock = { wave: LeagueWave; price: number | null };
type Choice = { method: "qris" } | { method: "va"; bank: VaBank };

/**
 * The registration fee as the team home shows it; staging's test amount (`LEAGUE_PAYMENT_TEST`) reads "Rp1.000 (harga
 * uji)". The payment service fee is on top, by the method the captain picks (#611).
 */
export const amountLabel = (lock: Lock, test: boolean) => `${priceLabel(amountDue(lock, test))}${test ? " (harga uji)" : ""}`;

/**
 * Where the captain's payment stands (#756): nothing yet ("belum bayar"), a code being made, a code to pay ("menunggu"),
 * one past its expiry ("kedaluwarsa"), one that failed ("gagal"), or paid while `league.mine` catches up ("lunas"). A
 * claim Ngonlenin never answered counts as failed.
 */
export type PaymentState = "unpaid" | "preparing" | "waiting" | "expired" | "failed" | "received";
export function paymentState(current: Attempt | null, now: number): PaymentState {
  if (!current) return "unpaid";
  if (current.status === "paid") return "received";
  if (isLive(current, now)) return current.status === "claimed" ? "preparing" : "waiting";
  return current.status === "failed" || current.status === "claimed" ? "failed" : "expired";
}

/** A code's time left as a clock: "02:30", or "1:00:00" from an hour. */
export function timerLabel(left: number) {
  const seconds = Math.max(0, Math.floor(left / 1000));
  const two = (value: number) => String(value).padStart(2, "0");
  const [hours, minutes] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60];
  return `${hours ? `${hours}:` : ""}${two(minutes)}:${two(seconds % 60)}`;
}

/** The last 30 seconds of a code show in red, and are said once to a screen reader. */
const urgentMs = 30_000;

const everySecond = (tick: () => void) => {
  const timer = window.setInterval(tick, 1000);
  return () => window.clearInterval(timer);
};
const still = () => () => {};

/**
 * The server's clock as this browser reads it (`offset`, #807): to the second while a code is being made or is out, so
 * its countdown runs and the expired or failed state replaces it at zero, without a reload; otherwise the team home's
 * minute clock, `minute`.
 */
function useClock(minute: number, ticking: boolean, offset: number) {
  const second = () => Math.floor((Date.now() + offset) / 1000) * 1000;
  return useSyncExternalStore(ticking ? everySecond : still, () => ticking ? second() : minute + offset, () => minute + offset);
}

/** "kode QRIS" or "nomor virtual account BNI", for the sentences about an attempt. */
const codeName = (attempt: Attempt) => attempt.method === "va" ? `nomor virtual account ${bankLabel(attempt.bank)}` : "kode QRIS";
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The captain's "Bayar pendaftaran" on the team home (#461, PRD 8.4), one state at a time (#756): the method, QRIS by
 * default or a virtual account bank, each with its total and its payment service fee (#611); then the QR or the VA
 * number, the total's breakdown and a countdown to the second; at zero the expired state, without a reload, with "Buat
 * pembayaran baru" for the same method and price in one tap; and a failed payment with what to do next. Everything
 * comes from the server: a payment still live is shown again on any device, and a paid one turns the step "Terdaftar"
 * through `league.mine`. The time is the server's too (#807), so a phone set minutes fast or slow never shows a live
 * code expired or an expired one live; a code being made or out waits for the first reading. Teammates never reach
 * this; they see that the captain pays.
 */
export function LeaguePayment({ lock, now: minute, test }: { lock: Lock; now: number; test: boolean }) {
  const current = useQuery(api.leaguePayments.current, {});
  const { offset, read } = useServerOffset();
  const ticking = current?.status === "pending" || current?.status === "claimed";
  const now = useClock(minute, ticking, offset ?? 0);
  const amount = amountDue(lock, test);
  if (amount === null) return <p className="field-hint">Harga gelombang timmu belum ditetapkan panitia. Tombol bayar muncul di sini begitu harganya diumumkan.</p>;
  if (current === undefined || (ticking && offset === null)) return <p className="field-hint" role="status">Memuat pembayaran…</p>;
  const state = paymentState(current, now);
  const head = heads(state, current, amount, now);
  return <div className="league-register league-pay" data-state={state}>
    {/* The head changes with the state, so a screen reader hears "kedaluwarsa" when the code runs out. */}
    <div className="league-pay-head" aria-live="polite">
      <span className="league-pay-mark" aria-hidden="true"><PixelIcon name={head.icon} size={18} /></span>
      <h3>{head.title}</h3>
      <p>{head.text}</p>
    </div>
    {state === "unpaid" ? <PayForm price={amount} afterPay={read} />
      : state === "waiting" && current ? <PaymentCode attempt={current} now={now} />
        : (state === "expired" || state === "failed") && current ? <Again last={current} price={amount} failed={state === "failed"} afterPay={read} /> : null}
  </div>;
}

function heads(state: PaymentState, current: Attempt | null, price: number, now: number): { icon: PixelIconName; title: string; text: string } {
  const code = current ? codeName(current) : "";
  const total = priceLabel(current?.amount ?? price);
  switch (state) {
    case "unpaid": return { icon: "id-card", title: "Bayar pendaftaran", text: "Kapten membayar sekali, untuk seluruh tim: biaya pendaftaran ditambah biaya layanan pembayaran, yang besarnya tergantung cara bayar. Kode QRIS berlaku 5 menit, nomor virtual account 60 menit." };
    case "preparing": return { icon: "clock", title: "Menyiapkan kode pembayaran", text: `Ngonlenin sedang membuat ${code} untuk ${total}. Biasanya hanya beberapa detik.` };
    case "waiting": return { icon: "clock", title: "Menunggu pembayaran", text: current?.method === "va"
      ? `Transfer tepat ${total} ke nomor ini dari aplikasi atau ATM ${bankLabel(current.bank)}.`
      : "Pindai kode ini dengan aplikasi bank atau dompet digital yang mendukung QRIS. Totalnya sudah tercantum di kode." };
    case "expired": return { icon: "clock", title: "Kode pembayaran kedaluwarsa", text: `${capital(code)} untuk ${total} berlaku sampai ${current?.expiresAt ? wibTimeLabel(current.expiresAt, now) : "batasnya"} dan sudah tidak bisa dipakai. Buat pembayaran baru; totalnya sama.` };
    case "failed": return current?.qrCode || current?.vaNumber
      ? { icon: "close", title: "Pembayaran gagal", text: `Ngonlenin menandai pembayaran ${total} ini gagal. Kalau saldo atau rekeningmu sudah terpotong, simpan buktinya dan hubungi panitia.` }
      : { icon: "close", title: "Kode pembayaran belum berhasil dibuat", text: `Ngonlenin belum bisa membuat ${code} untuk ${total}, jadi belum ada yang perlu dibayar. Biasanya ini hanya sebentar: buat lagi dengan total yang sama.` };
    case "received": return { icon: "check", title: "Pembayaran diterima", text: "Terima kasih. Halaman ini sebentar lagi menampilkan bukti pendaftaran timmu." };
  }
}

/** A method's radio: what it is, then its total and its payment service fee, so the cheaper choice shows. */
function MethodOption({ method, label, hint, price, checked, onChange }: { method: PaymentMethod; label: string; hint: string; price: number; checked: boolean; onChange: () => void }) {
  const { fee, total } = chargeFor(price, method);
  return <label className="league-track"><input type="radio" name="league-pay-method" value={method} checked={checked} onChange={onChange} />
    <span>{label}<small>{hint}</small>
      <strong className="league-pay-total">Total {priceLabel(total)}</strong><small>Biaya layanan pembayaran {priceLabel(fee)}</small></span></label>;
}

/**
 * The method and bank. After an expired or failed try it starts from that try's method and bank and makes "Buat
 * pembayaran baru"; opened with "Ganti cara bayar", it takes focus and has "Batal" back to the one-tap button. Once
 * `pay` answers, the button stays busy until `afterPay` has read the server's clock again (#807).
 */
function PayForm({ price, from, onCancel, afterPay }: { price: number; from?: { method: PaymentMethod; bank?: VaBank }; onCancel?: () => void; afterPay: () => Promise<void> }) {
  const pay = useMutation(api.leaguePayments.pay);
  // The merchant API takes fewer banks than the old one (#755); until the list loads, every bank shows.
  const offered = useQuery(api.leaguePayments.banks, {});
  const [method, setMethod] = useState<PaymentMethod>(from?.method ?? "qris");
  const [bank, setBank] = useState<VaBank | "">(from?.bank ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [bankError, setBankError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const again = Boolean(from);
  const focus = Boolean(onCancel);
  useEffect(() => { if (focus) form.current?.querySelector<HTMLInputElement>("input:checked")?.focus(); }, [focus]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (method === "va" && !bank) { setBankError("Pilih bank untuk virtual account."); return; }
    setBusy(true); setError("");
    try { await pay(method === "va" ? { method, bank: bank as VaBank } : { method }); await afterPay(); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  return <form className="league-pay-form" ref={form} onSubmit={(event) => void submit(event)} noValidate>
    <fieldset className="league-track-field" disabled={busy}><legend>Cara bayar</legend>
      <div className="league-tracks league-pay-methods">
        <MethodOption method="qris" label="QRIS" hint="Pindai dengan aplikasi bank atau dompet digital" price={price} checked={method === "qris"} onChange={() => setMethod("qris")} />
        <MethodOption method="va" label="Virtual account" hint="Transfer dari aplikasi bank atau ATM" price={price} checked={method === "va"} onChange={() => setMethod("va")} />
      </div>
    </fieldset>
    {method === "va" && <Select id="league-pay-bank" label="Bank" value={bank} placeholder="Pilih bank" required disabled={busy} error={bankError}
      onChange={(code) => { setBank(code); setBankError(""); }} options={vaBanks.filter((item) => !offered || offered.includes(item.code)).map((item) => ({ value: item.code, label: item.label }))} />}
    <div className="league-pay-actions">
      <button type="submit" className="button button-blue" disabled={busy}>{busy ? "Membuat kode…" : again ? "Buat pembayaran baru" : "Bayar pendaftaran"} <Arrow /></button>
      {onCancel && <button type="button" className="text-button" disabled={busy} onClick={onCancel}>Batal</button>}
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
    <p className="field-hint">Pembayaran diproses Ngonlenin (ngonlenin.id). Biaya layanan pembayaran adalah biaya penyedia pembayaran, bukan biaya panitia, dan tidak dikembalikan.</p>
  </form>;
}

// A live payment can already be visible when the deferred script arrives.
function useSeen(event: "qris_shown" | "payment_paid_seen" | null) {
  useEffect(() => {
    if (!event) return;
    const seen = () => record(event);
    if (window.umami) seen();
    else window.addEventListener("visits-ready", seen, { once: true });
    return () => window.removeEventListener("visits-ready", seen);
  }, [event]);
}

/** The code to pay: its countdown and expiry, the QR or the VA number, the total's breakdown and our reference. */
function PaymentCode({ attempt, now }: { attempt: Attempt; now: number }) {
  useSeen(attempt.method === "qris" && attempt.qrCode ? "qris_shown" : null);
  const expiresAt = attempt.expiresAt!;
  const left = expiresAt - now;
  const device = deviceLabel(expiresAt);
  const amount = priceLabel(attempt.amount);
  const timer = useId();
  return <div className="league-pay-code">
    <div className="league-pay-timer" data-urgent={left <= urgentMs}>
      <p className="league-pay-clock"><small id={timer}>Sisa waktu</small><b role="timer" aria-labelledby={timer}>{timerLabel(left)}</b></p>
      <p className="league-pay-until">Berlaku sampai <strong>{wibTimeLabel(expiresAt, now)}</strong>{device && <> ({device})</>}</p>
      <span className="sr-only" aria-live="polite">{left <= urgentMs ? "Sisa waktu kurang dari 30 detik." : ""}</span>
    </div>
    {attempt.method === "qris" && attempt.qrCode ? <figure className="league-qris">
      <QrCode value={attempt.qrCode} label={`Kode QRIS untuk membayar ${amount}`} />
    </figure> : <div className="league-va">
      <dl className="league-team-facts">
        <div><dt>Bank</dt><dd>{bankLabel(attempt.bank)}</dd></div>
        <div><dt>Nomor virtual account</dt><dd className="league-va-number"><span className="league-code">{attempt.vaNumber}</span><CopyButton text={attempt.vaNumber ?? ""} label="Salin nomor" /></dd></div>
      </dl>
    </div>}
    <dl className="league-pay-receipt">
      <div><dt>Biaya pendaftaran</dt><dd>{priceLabel(attempt.price)}</dd></div>
      <div><dt>Biaya layanan pembayaran</dt><dd>{priceLabel(attempt.fee)}</dd></div>
      <div className="league-pay-receipt-total"><dt>Total bayar</dt><dd>{amount}</dd></div>
    </dl>
    <p className="field-hint league-pay-note">
      {attempt.method === "qris" && "Membayar dari HP ini? Simpan tangkapan layar kode, lalu pilih gambarnya dari galeri di aplikasi pembayaranmu. "}
      Halaman ini berubah menjadi Terdaftar begitu pembayaran diterima, biasanya dalam satu menit. Referensi <span className="league-code">{attempt.reference}</span>.
    </p>
  </div>;
}

/**
 * After a code expired or failed: "Buat pembayaran baru" makes one with the same method, bank and price in one tap
 * (#675), and "Ganti cara bayar" opens the form. A bank the configured API no longer takes (#755) goes straight to the
 * form. A failed one says what to do if it keeps failing (#756). `pay` hands back a code the server still holds, and
 * reading its clock again (`afterPay`) then shows that code here, so the button is never one that does nothing (#807).
 */
function Again({ last, price, failed, afterPay }: { last: Attempt; price: number; failed: boolean; afterPay: () => Promise<void> }) {
  const pay = useMutation(api.leaguePayments.pay);
  const offered = useQuery(api.leaguePayments.banks, {});
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const same: Choice | null = last.method === "qris" ? { method: "qris" }
    : last.bank && isVaBank(last.bank) && (!offered || offered.includes(last.bank)) ? { method: "va", bank: last.bank } : null;
  async function again(choice: Choice) {
    setBusy(true); setError("");
    try { await pay(choice); await afterPay(); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  return <>
    {choosing || !same ? <PayForm price={price} from={same ?? { method: last.method === "va" ? "va" : "qris" }} onCancel={same ? () => setChoosing(false) : undefined} afterPay={afterPay} /> : <>
      <div className="league-pay-actions">
        <button type="button" className="button button-blue" disabled={busy} onClick={() => void again(same)}>{busy ? "Membuat kode…" : "Buat pembayaran baru"} <Arrow /></button>
        <button type="button" className="text-button" disabled={busy} onClick={() => setChoosing(true)}>Ganti cara bayar</button>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
    </>}
    {failed ? <div className="league-pay-help">
      <h4>Kalau gagal lagi</h4>
      <ul>
        <li>Coba cara bayar lain dengan tombol Ganti cara bayar: virtual account kalau tadi QRIS, atau sebaliknya.</li>
        <li>Hubungi panitia lewat <Link href={pesertaHref("bantuan")}>Bantuan</Link> dan sebutkan referensi <span className="league-code">{last.reference}</span>. Panitia bisa menerima pembayaran lewat transfer bank sebagai cadangan.</li>
        <li>Kalau timmu sudah membayar dengan kode sebelumnya, pembayaran itu tetap tercatat. Jangan bayar dua kali.</li>
      </ul>
    </div> : <p className="field-hint league-pay-note"><strong>Sudah membayar dengan kode tadi?</strong> Jangan bayar lagi. Pembayaranmu tetap tercatat, dan halaman ini berubah menjadi Terdaftar dalam beberapa menit.</p>}
  </>;
}

/**
 * "Terdaftar", for every member once the team has paid: the registration fee, the payment service fee and the total
 * paid (#611), when, and our reference (PRD 8.4). A transfer staff marked paid has no service fee.
 */
export function LeaguePaid({ paid }: { paid: Paid }) {
  useSeen("payment_paid_seen");
  return <dl className="league-team-facts">
    <div><dt>Status</dt><dd>Terdaftar</dd></div>
    <div><dt>Total dibayar</dt><dd>{priceLabel(paid.amount)}<small>Biaya pendaftaran {priceLabel(paid.price)} + biaya layanan pembayaran {priceLabel(paid.fee)}</small></dd></div>
    <div><dt>Waktu bayar</dt><dd>{wibLabel(paid.paidAt)}</dd></div>
    <div className="league-fact-wide"><dt>Referensi</dt><dd className="league-code">{paid.reference}</dd></div>
  </dl>;
}
