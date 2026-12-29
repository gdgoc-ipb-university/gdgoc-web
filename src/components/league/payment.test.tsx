import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import jsQR from "jsqr";
import { getFunctionName, type FunctionReference } from "convex/server";
import { claimTimeoutMs, qrisLifetimeMs } from "@/lib/league-payment";
import { qrMatrix } from "@/lib/qr";
import { techLeagueFees } from "@/lib/tech-league";
import { LeagueTeamHome } from "./home";
import { narrow } from "./server-clock";

// The Pendaftaran step once payment opens (#461), against a fake backend on 10 December, 10.00 WIB.
const pay = vi.fn(async () => "p1");
/** How far the phone's clock runs ahead of the server's (#807); `leaguePayments.clock` answers the server's time. */
let ahead = 0;
const clock = vi.fn(async () => Date.now() - ahead);
const queries: Record<string, unknown> = {};
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : queries[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => ({ "leaguePayments:pay": pay, "leaguePayments:clock": clock })[getFunctionName(ref)] ?? vi.fn(async () => null),
}));

const now = Date.parse("2026-12-10T10:00:00+07:00");
const minute = 60000;
const profile = { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" } as const;
const member = (id: string, name: string, extra: object = {}) => ({ _id: id, name, captain: false, you: false, joinedAt: 1, profile: true, ...extra });
const lock = { wave: "early", price: 150000, payBy: Date.parse("2026-12-12T23:59:59.999+07:00"), lockedAt: Date.parse("2026-12-08T09:30:00+07:00") };
const team = {
  _id: "t1", name: "Tim Hujan", track: "software", trackName: "Software Development", captain: true, inviteCode: "ABCD2345", trackLocked: false, accepted: false, withdrawnAt: null, works: { submittedAt: null, changed: false }, documents: { needed: 6, accepted: 0, waiting: 6, again: 0, missing: 0, complete: false, submitted: true },
  standing: "complete", size: { min: 2, max: 4 }, lock, registration: null, paid: null,
  members: [member("m1", "Rania Putri", { captain: true, you: true }), member("m2", "Bima Sakti")],
};
const mine = (extra: object = {}, teamExtra: object = {}) => ({ eligible: true as const, openEarly: false, paymentConfigured: true, paymentTest: false, member: false, profile, team: { ...team, ...teamExtra }, ...extra });
const attempt = (extra: object = {}) => ({
  _id: "p1", status: "pending", method: "qris", bank: null, amount: 154959, price: 150000, fee: 4959, reference: "TL23456789ABCDEFGHJK", qrCode: "00020101021226670016COM.NOBUBANK.WWW01189360050300000898240214TL23456789ABCD0303UMI51440014ID.CO.QRIS.WWW0215ID20232921359410303UMI5204541153033605406150000.005802ID5912GDGOC IPB6005BOGOR6304A1B2",
  vaNumber: null, expiresAt: now + 45 * minute, createdAt: now - 15 * minute, paidAt: null, ...extra,
});
function show(data: ReturnType<typeof mine>, current: unknown = null) {
  queries["league:mine"] = data;
  queries["leaguePayments:current"] = current;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const steps = (section: "status" | "pendaftaran") => <div data-section={section}><LeagueTeamHome mine={data as any} forming="open" onInvite={() => {}} section={section} /></div>;
  return render(<>{steps("status")}{steps("pendaftaran")}</>);
}
/** Lets the first reading of the server's clock answer: until then a code being made or out shows "Memuat pembayaran…". */
const settle = () => act(async () => {});
const next = () => screen.getByRole("region", { name: screen.getByText("LANGKAH BERIKUTNYA").nextElementSibling!.textContent! });
const step = () => within(document.querySelector<HTMLElement>('[data-section="pendaftaran"]')!).getByRole("heading", { level: 2, name: "Pendaftaran" }).closest("li")!;
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(now); });
afterEach(() => { cleanup(); vi.useRealTimers(); pay.mockClear(); ahead = 0; delete queries["leaguePayments:banks"]; });

describe("paying on the team home", () => {
  it("asks the captain to pay, by QRIS unless a bank is picked for a virtual account", async () => {
    const user = userEvent.setup();
    const { container } = show(mine());
    expect(next().textContent).toContain("Bayar biaya pendaftaran Rp150.000 dan biaya layanan pembayarannya dengan QRIS atau virtual account");
    expect(within(next()).getByRole("link", { name: /^Bayar pendaftaran/ }).getAttribute("href")).toBe("/league/peserta/pendaftaran");
    const registration = step();
    expect(registration.textContent).toContain("Biaya pendaftaranRp150.000belum termasuk biaya layanan pembayaran");
    expect((within(registration).getByRole("radio", { name: /^QRIS/ }) as HTMLInputElement).checked).toBe(true);
    // Each method shows its total and its service fee before the captain picks one (#611); QRIS's is the smaller.
    expect(within(registration).getByRole("radio", { name: /^QRIS/ }).closest("label")!.textContent).toBe("QRISPindai dengan aplikasi bank atau dompet digitalTotal Rp154.959Biaya layanan pembayaran Rp4.959");
    expect(within(registration).getByRole("radio", { name: /^Virtual account/ }).closest("label")!.textContent).toBe("Virtual accountTransfer dari aplikasi bank atau ATMTotal Rp157.436Biaya layanan pembayaran Rp7.436");
    expect(registration.textContent).toContain("Biaya layanan pembayaran adalah biaya penyedia pembayaran, bukan biaya panitia, dan tidak dikembalikan.");
    expect(registration.textContent).not.toContain("ditanggung panitia");
    await accessible(container);

    await user.click(within(registration).getByRole("button", { name: "Bayar pendaftaran" }));
    expect(pay).toHaveBeenLastCalledWith({ method: "qris" });
    await user.click(within(registration).getByRole("radio", { name: /^Virtual account/ }));
    await user.click(within(registration).getByRole("button", { name: "Bayar pendaftaran" }));
    expect(pay).toHaveBeenCalledTimes(1);
    expect(registration.textContent).toContain("Pilih bank untuk virtual account.");
    await user.click(within(registration).getByRole("button", { name: /Bank/ }));
    await user.click(screen.getByRole("option", { name: "BCA" }));
    await user.click(within(registration).getByRole("button", { name: "Bayar pendaftaran" }));
    expect(pay).toHaveBeenLastCalledWith({ method: "va", bank: "bca" });
  });

  it("shows a live QRIS code that scans to Ngonlenin's string, with its breakdown, a countdown to the second and our reference", async () => {
    const { container } = show(mine(), attempt());
    await settle();
    const registration = step();
    expect(within(registration).getByRole("heading", { level: 3 }).textContent).toBe("Menunggu pembayaran");
    // The code is for the total, and the step says what it is made of.
    expect(registration.querySelector(".league-pay-receipt")!.textContent).toBe("Biaya pendaftaranRp150.000Biaya layanan pembayaranRp4.959Total bayarRp154.959");
    expect(registration.textContent).toContain("Totalnya sudah tercantum di kode.");
    const qr = within(registration).getByRole("img", { name: "Kode QRIS untuk membayar Rp154.959" });
    expect(qr.getAttribute("viewBox")).toBe(`0 0 ${qrMatrix(attempt().qrCode).length} ${qrMatrix(attempt().qrCode).length}`);
    // The matrix drawn decodes back to the exact QRIS payload.
    const matrix = qrMatrix(attempt().qrCode), scale = 4, size = matrix.length * scale;
    const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) if (matrix[Math.floor(y / scale)][Math.floor(x / scale)]) pixels.fill(0, (y * size + x) * 4, (y * size + x) * 4 + 3);
    }
    expect(jsQR(pixels, size, size)?.data).toBe(attempt().qrCode);
    expect(within(registration).getByRole("timer", { name: "Sisa waktu" }).textContent).toBe("45:00");
    expect(registration.textContent).toContain("Berlaku sampai 10.45 WIB");
    expect(registration.textContent).toContain("Referensi TL23456789ABCDEFGHJK");
    // The team's deadline to pay stays in view, with the time left.
    expect(registration.textContent).toContain("Bayar sebelumSabtu, 12 Desember 2026, 23.59 WIB2 hari 13 jam lagi");
    expect(within(registration).queryByRole("button", { name: /Bayar pendaftaran|Buat pembayaran baru/ })).toBeNull();
    await accessible(container);
  });

  it("counts a QRIS code down each second, reds its last 30 seconds, and turns it expired at zero without a reload", async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"], now });
    show(mine(), attempt({ expiresAt: now + qrisLifetimeMs, createdAt: now }));
    await settle();
    const timer = () => within(step()).getByRole("timer");
    expect(timer().textContent).toBe("05:00");
    act(() => { vi.advanceTimersByTime(1000); });
    expect(timer().textContent).toBe("04:59");
    act(() => { vi.advanceTimersByTime(269_000); });
    expect(timer().textContent).toBe("00:30");
    expect(step().querySelector(".league-pay-timer")!.getAttribute("data-urgent")).toBe("true");
    expect(step().textContent).toContain("Sisa waktu kurang dari 30 detik.");
    act(() => { vi.advanceTimersByTime(30_000); });
    expect(within(step()).queryByRole("timer")).toBeNull();
    expect(within(step()).queryByRole("img")).toBeNull();
    expect(within(step()).getByRole("heading", { level: 3 }).textContent).toBe("Kode pembayaran kedaluwarsa");
    expect(within(step()).getByRole("button", { name: "Buat pembayaran baru" })).toBeTruthy();
  });

  it("shows a virtual account's bank, number and exact total, with a copy button", async () => {
    show(mine(), attempt({ method: "va", bank: "mandiri", qrCode: null, vaNumber: "8908123456789012", amount: 157436, fee: 7436 }));
    await settle();
    const registration = step();
    expect(registration.querySelector(".league-pay-receipt")!.textContent).toBe("Biaya pendaftaranRp150.000Biaya layanan pembayaranRp7.436Total bayarRp157.436");
    expect(registration.textContent).toContain("BankMandiri");
    expect(registration.textContent).toContain("Nomor virtual account8908123456789012");
    expect(registration.textContent).toContain("Transfer tepat Rp157.436 ke nomor ini dari aplikasi atau ATM Mandiri.");
    expect(within(registration).getByRole("timer").textContent).toBe("45:00");
    expect(within(registration).getByRole("button", { name: "Salin nomor" })).toBeTruthy();
    expect(within(registration).queryByRole("img")).toBeNull();
  });

  it("makes a new payment with the same method and bank in one tap once the code expired, or opens the choice", async () => {
    const user = userEvent.setup();
    const { container } = show(mine(), attempt({ expiresAt: now - minute }));
    await settle();
    let registration = step();
    expect(within(registration).getByRole("heading", { level: 3 }).textContent).toBe("Kode pembayaran kedaluwarsa");
    expect(registration.textContent).toContain("Kode QRIS untuk Rp154.959 berlaku sampai 09.59 WIB dan sudah tidak bisa dipakai.");
    expect(registration.textContent).toContain("Sudah membayar dengan kode tadi? Jangan bayar lagi.");
    // The expired code is gone, not shown as payable.
    expect(within(registration).queryByRole("img")).toBeNull();
    await accessible(container);
    await user.click(within(registration).getByRole("button", { name: "Buat pembayaran baru" }));
    expect(pay).toHaveBeenLastCalledWith({ method: "qris" });
    // "Ganti cara bayar" opens the form at the last method, with focus, and Batal goes back.
    await user.click(within(registration).getByRole("button", { name: "Ganti cara bayar" }));
    expect(document.activeElement).toBe(within(registration).getByRole("radio", { name: /^QRIS/ }));
    await user.click(within(registration).getByRole("radio", { name: /^Virtual account/ }));
    await user.click(within(registration).getByRole("button", { name: /Bank/ }));
    await user.click(screen.getByRole("option", { name: "BNI" }));
    await user.click(within(registration).getByRole("button", { name: "Buat pembayaran baru" }));
    expect(pay).toHaveBeenLastCalledWith({ method: "va", bank: "bni" });
    await user.click(within(registration).getByRole("button", { name: "Batal" }));
    expect(within(registration).getByRole("button", { name: "Ganti cara bayar" })).toBeTruthy();
    cleanup();
    // A virtual account comes back with its bank; one the configured API no longer takes opens the form (#755).
    show(mine(), attempt({ method: "va", bank: "mandiri", qrCode: null, vaNumber: "8908123456789012", amount: 157436, fee: 7436, status: "expired" }));
    registration = step();
    expect(registration.textContent).toContain("Nomor virtual account Mandiri untuk Rp157.436 berlaku sampai 10.45 WIB");
    await user.click(within(registration).getByRole("button", { name: "Buat pembayaran baru" }));
    expect(pay).toHaveBeenLastCalledWith({ method: "va", bank: "mandiri" });
    cleanup();
    queries["leaguePayments:banks"] = ["bni", "bri", "mandiri", "permata"];
    show(mine(), attempt({ method: "va", bank: "bca", qrCode: null, vaNumber: "8908123456789012", expiresAt: now - minute }));
    await settle();
    expect(within(step()).queryByRole("button", { name: "Ganti cara bayar" })).toBeNull();
    expect((within(step()).getByRole("radio", { name: /^Virtual account/ }) as HTMLInputElement).checked).toBe(true);
    expect(within(step()).getByRole("button", { name: "Buat pembayaran baru" })).toBeTruthy();
  });

  it("says when the team may try again once it made too many payments", async () => {
    const user = userEvent.setup();
    pay.mockRejectedValueOnce(Object.assign(new Error("RATE_LIMITED"), { data: { code: "RATE_LIMITED", message: "Timmu sudah membuat 8 pembayaran dalam satu jam terakhir. Buat lagi mulai Kamis, 10 Desember 2026, 10.42 WIB." } }));
    show(mine(), attempt({ status: "expired" }));
    await user.click(within(step()).getByRole("button", { name: "Buat pembayaran baru" }));
    expect(within(step()).getByRole("alert").textContent).toBe("Timmu sudah membuat 8 pembayaran dalam satu jam terakhir. Buat lagi mulai Kamis, 10 Desember 2026, 10.42 WIB.");
  });

  it("waits while Ngonlenin makes the code, and says what to do after a failure", async () => {
    const user = userEvent.setup();
    show(mine(), attempt({ status: "claimed", qrCode: null, expiresAt: null, createdAt: now - 5000 }));
    await settle();
    expect(within(step()).getByRole("heading", { level: 3 }).textContent).toBe("Menyiapkan kode pembayaran");
    expect(step().textContent).toContain("Ngonlenin sedang membuat kode QRIS untuk Rp154.959.");
    cleanup();
    // No code was made, or a claim Ngonlenin never answered: nothing to pay yet.
    for (const failed of [attempt({ status: "failed", qrCode: null, expiresAt: null }), attempt({ status: "claimed", qrCode: null, expiresAt: null, createdAt: now - 3 * minute })]) {
      const { container } = show(mine(), failed);
      await settle();
      const registration = step();
      expect(within(registration).getByRole("heading", { level: 3 }).textContent).toBe("Kode pembayaran belum berhasil dibuat");
      expect(registration.textContent).toContain("Ngonlenin belum bisa membuat kode QRIS untuk Rp154.959, jadi belum ada yang perlu dibayar.");
      const help = registration.querySelector(".league-pay-help")!;
      expect(help.textContent).toContain("sebutkan referensi TL23456789ABCDEFGHJK");
      expect(help.textContent).toContain("transfer bank sebagai cadangan");
      expect(help.textContent).toContain("Kalau timmu sudah membayar dengan kode sebelumnya, pembayaran itu tetap tercatat.");
      expect(within(help as HTMLElement).getByRole("link", { name: "Bantuan" }).getAttribute("href")).toBe("/league/peserta/bantuan");
      await accessible(container);
      await user.click(within(registration).getByRole("button", { name: "Buat pembayaran baru" }));
      expect(pay).toHaveBeenLastCalledWith({ method: "qris" });
      cleanup();
    }
    show(mine(), attempt({ status: "failed" }));
    expect(within(step()).getByRole("heading", { level: 3 }).textContent).toBe("Pembayaran gagal");
    expect(step().textContent).toContain("Kalau saldo atau rekeningmu sudah terpotong, simpan buktinya dan hubungi panitia.");
    expect(within(step()).queryByRole("img")).toBeNull();
  });

  it("tells a teammate that the captain pays, without the payment", () => {
    show(mine({}, { captain: false, inviteCode: null }), attempt());
    expect(next().textContent).toContain("Kapten timmu yang membayar pendaftaran");
    expect(next().textContent).toContain("Ingatkan kaptenmu membayar biaya pendaftaran Rp150.000 dan biaya layanan pembayarannya sebelum batasnya.");
    expect(step().textContent).toContain("Kapten timmu yang membayar pendaftaran.");
    expect(within(step()).queryByRole("img")).toBeNull();
    expect(within(step()).queryByRole("button")).toBeNull();
  });

  it("shows every member Terdaftar with the registration fee, the service fee, the total, the time paid and the reference", () => {
    const paid = { amount: 154959, price: 150000, fee: 4959, paidAt: Date.parse("2026-12-10T09:42:00+07:00"), reference: "TL23456789ABCDEFGHJK", method: "qris" };
    for (const captain of [true, false]) {
      show(mine({}, { captain, paid }));
      expect(next().textContent).toContain("Timmu terdaftar");
      const registration = step();
      expect(registration.textContent).toContain("Gelombang awal · Rp154.959 · lunas Kamis, 10 Desember 2026, 09.42 WIB");
      expect(registration.textContent).toContain("StatusTerdaftar");
      expect(registration.textContent).toContain("Total dibayarRp154.959Biaya pendaftaran Rp150.000 + biaya layanan pembayaran Rp4.959");
      expect(registration.textContent).toContain("Waktu bayarKamis, 10 Desember 2026, 09.42 WIB");
      expect(registration.textContent).toContain("ReferensiTL23456789ABCDEFGHJK");
      cleanup();
    }
    // Paid while documents are still missing, the next step is Dokumen, and Pendaftaran still shows the receipt.
    show(mine({}, { paid, documents: { ...team.documents, missing: 2, submitted: false } }));
    expect(next().textContent).toContain("Lengkapi dokumen timmu");
    expect(step().textContent).toContain("Total dibayarRp154.959Biaya pendaftaran Rp150.000 + biaya layanan pembayaran Rp4.959");
    cleanup();
    // A bank transfer staff marked paid has no service fee.
    show(mine({}, { paid: { ...paid, amount: 150000, fee: 0, method: "transfer" } }));
    expect(step().textContent).toContain("Total dibayarRp150.000Biaya pendaftaran Rp150.000 + biaya layanan pembayaran Rp0");
  });

  it("opens early only under staging's LEAGUE_PAYMENT_TEST, always at the marked test amount, whatever the price", () => {
    vi.setSystemTime(Date.parse("2026-12-06T10:00:00+07:00"));
    // A lock made while prices were null reads its wave's Rp69.000; one made since holds its own price.
    for (const priced of [{ lock: { ...lock, price: null } }, {}]) {
      show(mine({}, priced));
      expect(within(step()).queryByRole("button")).toBeNull();
      expect(step().textContent).not.toContain("harga uji");
      cleanup();
      show(mine({ paymentTest: true }, priced));
      expect(next().textContent).toContain("Bayar biaya pendaftaran Rp1.000 (harga uji) dan biaya layanan pembayarannya dengan QRIS atau virtual account");
      const registration = step();
      expect(registration.textContent).toContain("Biaya pendaftaranRp1.000 (harga uji)");
      // The service fee still comes on top of the test amount.
      expect(registration.textContent).toContain("Biaya layanan pembayaran tetap ditambahkan");
      expect(within(registration).getByRole("radio", { name: /^QRIS/ }).closest("label")!.textContent).toContain("Total Rp1.033Biaya layanan pembayaran Rp33");
      expect(within(registration).getByRole("radio", { name: /^Virtual account/ }).closest("label")!.textContent).toContain("Total Rp4.615Biaya layanan pembayaran Rp3.615");
      expect(registration.textContent).not.toMatch(/Rp69\.000|Rp150\.000/);
      expect(within(registration).getByRole("button", { name: "Bayar pendaftaran" })).toBeTruthy();
      cleanup();
    }
  });

  it("offers no button without Ngonlenin's key, or while the price is not set", () => {
    show(mine({ paymentConfigured: false }));
    expect(next().textContent).toContain("Tombol bayar muncul di menu Pendaftaran begitu pembayaran dibuka.");
    expect(within(step()).queryByRole("button")).toBeNull();
    cleanup();
    const wave = techLeagueFees.waves[0];
    const price = wave.price;
    wave.price = null;
    try {
      show(mine({}, { lock: { ...lock, price: null } }));
      expect(next().textContent).toContain("Menunggu harga pendaftaran");
      expect(step().textContent).toContain("Harga gelombang timmu belum ditetapkan panitia.");
      expect(within(step()).queryByRole("button")).toBeNull();
    } finally { wave.price = price; }
  });
});

describe("on a phone whose clock is minutes off (#807)", () => {
  const heading = () => within(step()).getByRole("heading", { level: 3 }).textContent;
  const timer = () => within(step()).getByRole("timer").textContent;
  /** The phone's clock `off` ahead of the server's, which reads `now`; a second ticks on both. */
  const phone = (off: number) => { vi.useRealTimers(); vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"], now: now + off }); ahead = off; };
  const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  const clocks = [["5 minutes fast", 5 * minute], ["5 minutes slow", -5 * minute]] as const;

  it.each(clocks)("takes a QRIS code from claimed to pending to expired on the server's clock, with the phone %s", async (_, off) => {
    phone(off);
    show(mine(), attempt({ status: "claimed", qrCode: null, expiresAt: null, createdAt: now }));
    // No state shows on the phone's clock before the first reading.
    expect(step().textContent).toContain("Memuat pembayaran…");
    await settle();
    expect(heading()).toBe("Menyiapkan kode pembayaran");
    // Ngonlenin answers five seconds later, and the code lives 5 minutes from then on the server's clock.
    queries["leaguePayments:current"] = attempt({ createdAt: now, expiresAt: now + 5000 + qrisLifetimeMs });
    tick(5000);
    expect(heading()).toBe("Menunggu pembayaran");
    expect(timer()).toBe("05:00");
    expect(step().textContent).toContain("Berlaku sampai 10.05 WIB");
    tick(qrisLifetimeMs - 1000);
    expect(timer()).toBe("00:01");
    tick(1000);
    expect(heading()).toBe("Kode pembayaran kedaluwarsa");
    expect(within(step()).queryByRole("img")).toBeNull();
  });

  it.each(clocks)("fails a claim Ngonlenin never answered two minutes after it was made on the server's clock, with the phone %s", async (_, off) => {
    phone(off);
    show(mine(), attempt({ status: "claimed", qrCode: null, expiresAt: null, createdAt: now - claimTimeoutMs + 1000 }));
    await settle();
    expect(heading()).toBe("Menyiapkan kode pembayaran");
    tick(1000);
    expect(heading()).toBe("Kode pembayaran belum berhasil dibuat");
  });

  it.each(clocks)("shows a virtual account's time left and expiry on the server's clock, and an expired one expired, with the phone %s", async (_, off) => {
    phone(off);
    const va = { method: "va", bank: "mandiri", qrCode: null, vaNumber: "8908123456789012", amount: 157436, fee: 7436 };
    show(mine(), attempt(va));
    await settle();
    expect(timer()).toBe("45:00");
    expect(step().textContent).toContain("Berlaku sampai 10.45 WIB");
    cleanup();
    show(mine(), attempt({ ...va, expiresAt: now - 1000 }));
    await settle();
    expect(heading()).toBe("Kode pembayaran kedaluwarsa");
    expect(step().textContent).toContain("Nomor virtual account Mandiri untuk Rp157.436 berlaku sampai 09.59 WIB");
    expect(within(step()).queryByRole("button", { name: "Salin nomor" })).toBeNull();
  });

  it("shows the code pay hands back when the page took it for expired, so the button always does something", async () => {
    const user = userEvent.setup();
    const live = attempt({ createdAt: now - 90_000, expiresAt: now + minute });
    // The first reading fails, so the page goes by the phone's clock, 5 minutes fast, and a code with a minute left looks expired.
    phone(5 * minute);
    clock.mockRejectedValueOnce(new Error("offline"));
    show(mine(), live);
    await settle();
    expect(heading()).toBe("Kode pembayaran kedaluwarsa");
    // pay hands back the code the server still holds, and the reading after it shows that code with its time left.
    await user.click(within(step()).getByRole("button", { name: "Buat pembayaran baru" }));
    await settle();
    expect(pay).toHaveBeenCalledTimes(1);
    expect(heading()).toBe("Menunggu pembayaran");
    expect(timer()).toBe("01:00");
    cleanup();
    // The same when the phone's clock is set 5 minutes ahead after the page read the server's.
    phone(0);
    show(mine(), live);
    await settle();
    expect(timer()).toBe("01:00");
    ahead = 5 * minute;
    vi.setSystemTime(Date.now() + ahead);
    tick(1000);
    expect(heading()).toBe("Kode pembayaran kedaluwarsa");
    await user.click(within(step()).getByRole("button", { name: "Buat pembayaran baru" }));
    await settle();
    expect(heading()).toBe("Menunggu pembayaran");
    expect(timer()).toBe("00:59");
  });

  it("narrows the server's clock with each reading, and starts over when the phone's clock was changed", () => {
    // Sent at 1.000 and answered at 1.400 on the phone, the server read 301.200: it is 299.800 to 300.200 ahead.
    let skew = narrow(null, 1000, 301_200, 1400);
    expect(skew).toEqual({ low: 299_800, high: 300_200 });
    skew = narrow(skew, 5000, 305_100, 5200);
    expect(skew).toEqual({ low: 299_900, high: 300_100 });
    // A slow answer inside the range changes nothing.
    expect(narrow(skew, 9000, 310_000, 13_000)).toEqual(skew);
    // The phone's clock set 5 minutes slower: the next reading falls outside the range, which starts over.
    expect(narrow(skew, 10_000, 610_000, 10_200)).toEqual({ low: 599_800, high: 600_000 });
  });
});
