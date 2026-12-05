import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import jsQR from "jsqr";
import { getFunctionName, type FunctionReference } from "convex/server";
import { qrMatrix } from "@/lib/qr";
import { techLeagueFees } from "@/lib/tech-league";
import { LeagueTeamHome } from "./home";

// The Pendaftaran step once payment opens (#461), against a fake Convex on 10 December, 10.00 WIB.
const pay = vi.fn(async () => "p1");
const queries: Record<string, unknown> = {};
vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : queries[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => getFunctionName(ref) === "leaguePayments:pay" ? pay : vi.fn(async () => null),
}));

const now = Date.parse("2026-12-10T10:00:00+07:00");
const minute = 60000;
const profile = { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" } as const;
const member = (id: string, name: string, extra: object = {}) => ({ _id: id, name, captain: false, you: false, joinedAt: 1, profile: true, ...extra });
const lock = { wave: "early", price: 150000, payBy: Date.parse("2026-12-12T23:59:59.999+07:00"), lockedAt: Date.parse("2026-12-08T09:30:00+07:00") };
const team = {
  _id: "t1", name: "Tim Hujan", track: "software", trackName: "Software Development", captain: true, inviteCode: "ABCD2345", trackLocked: false,
  standing: "complete", size: { min: 2, max: 4 }, lock, registration: null, paid: null,
  members: [member("m1", "Rania Putri", { captain: true, you: true }), member("m2", "Bima Sakti")],
};
const mine = (extra: object = {}, teamExtra: object = {}) => ({ eligible: true as const, openEarly: false, paymentConfigured: true, paymentTest: false, member: false, profile, team: { ...team, ...teamExtra }, ...extra });
const attempt = (extra: object = {}) => ({
  _id: "p1", status: "pending", method: "qris", bank: null, amount: 150000, reference: "TL23456789ABCDEFGHJK", qrCode: "00020101021226670016COM.NOBUBANK.WWW01189360050300000898240214TL23456789ABCD0303UMI51440014ID.CO.QRIS.WWW0215ID20232921359410303UMI5204541153033605406150000.005802ID5912GDGOC IPB6005BOGOR6304A1B2",
  vaNumber: null, expiresAt: now + 45 * minute, createdAt: now - 15 * minute, paidAt: null, ...extra,
});
function show(data: ReturnType<typeof mine>, current: unknown = null) {
  queries["league:mine"] = data;
  queries["leaguePayments:current"] = current;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const steps = (section: "status" | "pendaftaran") => <div data-section={section}><LeagueTeamHome mine={data as any} forming="open" onInvite={() => {}} section={section} /></div>;
  return render(<>{steps("status")}{steps("pendaftaran")}</>);
}
const next = () => screen.getByRole("region", { name: screen.getByText("LANGKAH BERIKUTNYA").nextElementSibling!.textContent! });
const step = () => within(document.querySelector<HTMLElement>('[data-section="pendaftaran"]')!).getByRole("heading", { level: 2, name: "Pendaftaran" }).closest("li")!;
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(now); });
afterEach(() => { cleanup(); vi.useRealTimers(); pay.mockClear(); });

describe("paying on the team home", () => {
  it("asks the captain to pay, by QRIS unless a bank is picked for a virtual account", async () => {
    const user = userEvent.setup();
    const { container } = show(mine());
    expect(next().textContent).toContain("Bayar Rp150.000 dengan QRIS atau virtual account");
    expect(within(next()).getByRole("link", { name: /^Bayar pendaftaran/ }).getAttribute("href")).toBe("/league/peserta/pendaftaran");
    const registration = step();
    expect(registration.textContent).toContain("Biaya per timRp150.000");
    expect((within(registration).getByRole("radio", { name: /^QRIS/ }) as HTMLInputElement).checked).toBe(true);
    await accessible(container);

    await user.click(within(registration).getByRole("button", { name: "Bayar pendaftaran" }));
    expect(pay).toHaveBeenLastCalledWith({ method: "qris" });
    await user.click(within(registration).getByRole("radio", { name: /^Virtual account/ }));
    await user.click(within(registration).getByRole("button", { name: "Bayar pendaftaran" }));
    expect(pay).toHaveBeenCalledTimes(1);
    expect(registration.textContent).toContain("Pilih bank untuk virtual account.");
    await user.click(within(registration).getByRole("button", { name: /Bank/ }));
    // Only banks the gateway has a virtual account for.
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["BCA", "BNI", "BRI", "Mandiri", "Permata", "CIMB Niaga"]);
    await user.click(screen.getByRole("option", { name: "BCA" }));
    await user.click(within(registration).getByRole("button", { name: "Bayar pendaftaran" }));
    expect(pay).toHaveBeenLastCalledWith({ method: "va", bank: "bca" });
  });

  it("shows a live QRIS code that scans to Ngonlenin's string, with its expiry and our reference", async () => {
    const { container } = show(mine(), attempt());
    const registration = step();
    const qr = within(registration).getByRole("img", { name: "Kode QRIS untuk membayar Rp150.000" });
    expect(qr.getAttribute("viewBox")).toBe(`0 0 ${qrMatrix(attempt().qrCode).length} ${qrMatrix(attempt().qrCode).length}`);
    // The matrix drawn decodes back to the exact QRIS payload.
    const matrix = qrMatrix(attempt().qrCode), scale = 4, size = matrix.length * scale;
    const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) if (matrix[Math.floor(y / scale)][Math.floor(x / scale)]) pixels.fill(0, (y * size + x) * 4, (y * size + x) * 4 + 3);
    }
    expect(jsQR(pixels, size, size)?.data).toBe(attempt().qrCode);
    expect(registration.textContent).toContain("Berlaku sampai Kamis, 10 Desember 2026, 10.45 WIB");
    expect(registration.textContent).toContain("45 menit lagi");
    expect(registration.textContent).toContain("Referensi TL23456789ABCDEFGHJK");
    expect(within(registration).queryByRole("button", { name: /Bayar pendaftaran|Buat ulang/ })).toBeNull();
    await accessible(container);
  });

  it("shows a virtual account's bank, number and exact amount, with a copy button", () => {
    show(mine(), attempt({ method: "va", bank: "mandiri", qrCode: null, vaNumber: "8908123456789012" }));
    const registration = step();
    expect(registration.textContent).toContain("BankMandiri");
    expect(registration.textContent).toContain("Nomor virtual account8908123456789012");
    expect(registration.textContent).toContain("Transfer tepat Rp150.000 dari aplikasi atau ATM Mandiri.");
    expect(within(registration).getByRole("button", { name: "Salin nomor" })).toBeTruthy();
    expect(within(registration).queryByRole("img")).toBeNull();
  });

  it("offers Buat ulang once the code expired, and says an earlier payment still counts", async () => {
    const user = userEvent.setup();
    show(mine(), attempt({ expiresAt: now - minute }));
    const registration = step();
    expect(registration.textContent).toContain("Kode pembayaran sebelumnya kedaluwarsa Kamis, 10 Desember 2026, 09.59 WIB.");
    expect(registration.textContent).toContain("pembayarannya tetap tercatat");
    await user.click(within(registration).getByRole("button", { name: "Buat ulang" }));
    expect(pay).toHaveBeenCalledWith({ method: "qris" });
  });

  it("waits while Ngonlenin makes the code, and offers a retry after a failure", () => {
    show(mine(), attempt({ status: "claimed", qrCode: null, expiresAt: null, createdAt: now - 5000 }));
    expect(step().textContent).toContain("Menyiapkan kode pembayaran dari Ngonlenin");
    cleanup();
    show(mine(), attempt({ status: "failed", qrCode: null, expiresAt: null }));
    expect(step().textContent).toContain("Kode pembayaran belum berhasil dibuat. Coba lagi");
    expect(within(step()).getByRole("button", { name: "Bayar pendaftaran" })).toBeTruthy();
  });

  it("tells a teammate that the captain pays, without the payment", async () => {
    const { container } = show(mine({}, { captain: false, inviteCode: null }), attempt());
    expect(next().textContent).toContain("Kapten timmu yang membayar pendaftaran");
    expect(next().textContent).toContain("Ingatkan kaptenmu membayar Rp150.000 sebelum batasnya.");
    expect(step().textContent).toContain("Kapten timmu yang membayar pendaftaran.");
    expect(within(step()).queryByRole("img")).toBeNull();
    expect(within(step()).queryByRole("button")).toBeNull();
    await accessible(container);
  });

  it("shows every member Terdaftar with the amount, the time paid and the reference", async () => {
    const paid = { amount: 150000, paidAt: Date.parse("2026-12-10T09:42:00+07:00"), reference: "TL23456789ABCDEFGHJK", method: "qris" };
    for (const captain of [true, false]) {
      const { container } = show(mine({}, { captain, paid }));
      expect(next().textContent).toContain("Timmu terdaftar");
      const registration = step();
      expect(registration.textContent).toContain("Gelombang awal · Rp150.000 · lunas Kamis, 10 Desember 2026, 09.42 WIB");
      expect(registration.textContent).toContain("StatusTerdaftar");
      expect(registration.textContent).toContain("DibayarRp150.000");
      expect(registration.textContent).toContain("Waktu bayarKamis, 10 Desember 2026, 09.42 WIB");
      expect(registration.textContent).toContain("ReferensiTL23456789ABCDEFGHJK");
      await accessible(container);
      cleanup();
    }
  });

  it("opens early only under staging's LEAGUE_PAYMENT_TEST, always at the marked test amount, whatever the price", async () => {
    vi.setSystemTime(Date.parse("2026-12-08T10:00:00+07:00"));
    // A lock made while prices were null reads its wave's Rp69.000; one made since holds its own price.
    for (const priced of [{ lock: { ...lock, price: null } }, {}]) {
      show(mine({}, priced));
      expect(within(step()).queryByRole("button")).toBeNull();
      expect(step().textContent).not.toContain("harga uji");
      cleanup();
      const { container } = show(mine({ paymentTest: true }, priced));
      expect(next().textContent).toContain("Bayar Rp1.000 (harga uji) dengan QRIS atau virtual account");
      const registration = step();
      expect(registration.textContent).toContain("Mode uji pembayaran: situs uji ini selalu memakai Rp1.000 untuk mencoba pembayaran, bukan harga gelombang timmu.");
      expect(registration.textContent).toContain("Biaya per timRp1.000 (harga uji)");
      expect(registration.textContent).toContain("Biaya pendaftaran timmu Rp1.000 (harga uji), dibayar sekali oleh kapten.");
      expect(registration.textContent).not.toMatch(/Rp69\.000|Rp150\.000/);
      expect(within(registration).getByRole("button", { name: "Bayar pendaftaran" })).toBeTruthy();
      await accessible(container);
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
