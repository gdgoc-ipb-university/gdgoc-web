import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { paymentsCsv } from "@/lib/league-payment-csv";
import { inPaymentFilter, paymentFilters, type PaymentFilter } from "@/lib/league-staff";
import { matchesSearch, pageOf } from "@/lib/list-params";
import type { PaymentStatus } from "@/lib/league-payment";
import { TechLeagueTeams } from "./tech-league";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { keysFor } from "./viewer.testing";

// Tech League payments for staff (#461), against a fake backend, on the staff page's Pembayaran tab and "Tandai lunas" on its Tim tab.
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/tech-league",
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));
const at = (iso: string) => Date.parse(iso);
const lock = { wave: "regular", price: 150000, lockedAt: at("2026-12-10T09:00:00+07:00"), payBy: at("2099-12-13T23:59:59.999+07:00") };
const team = (id: string, name: string, code: string, extra: object = {}) => ({
  _id: id, name, code, track: "software", trackName: "Software Development", standing: "complete", registration: "pending", accepted: false, documents: { needed: 6, accepted: 0 }, withdrawnAt: null, submittedAt: null, lock,
  captain: { name: "Rania Putri", email: `${id}@example.com` }, members: [{ ownerId: `${id}-c`, name: "Rania Putri", captain: true, member: false }], pendingRemovals: [], ...extra,
});
const rows = [team("t1", "Tim Hujan", "ABC234"), team("t2", "Tim Pelangi", "XYZ789", { registration: "paid" })];
const teams = { rows, counts: { none: 0, pending: 1, lapsed: 0, paid: 1 }, all: 2, total: 2, page: 1, pageSize: 25, pageCount: 1, season: { teams: 2, people: 2, tracks: [] } };
const summary = { teams: 2, payments: { attempts: 3, check: 2, log: 18 }, works: 0, withdrawals: { all: 0, waiting: 0, removals: 0 } };
const attempt = (extra: object) => ({
  _id: "p1", team: { _id: "t2", name: "Tim Pelangi", code: "XYZ789" }, wave: "regular", price: 150000, fee: 4959, amount: 154959, method: "qris", bank: null, status: "paid", reference: "TL23456789ABCDEFGHJK",
  paymentTransactionId: "0193a1b2-0000-7000-8000-000000000001", createdAt: at("2026-12-10T10:15:00+07:00"), expiresAt: at("2026-12-10T11:15:00+07:00"),
  paidAt: at("2026-12-10T10:20:00+07:00"), confirmedVia: "webhook", confirmedBy: null, reason: null, error: null, ...extra,
});
const payments = {
  attempts: [
    attempt({ _id: "p3", team: { _id: "t1", name: "Tim Hujan", code: "ABC234" }, fee: 7436, amount: 157436, method: "va", bank: "bca", status: "failed", paymentTransactionId: null, expiresAt: null, paidAt: null, confirmedVia: null, error: "API key tidak valid (HTTP 401)" }),
    attempt({ _id: "p2", fee: 0, amount: 150000, method: "transfer", paymentTransactionId: null, expiresAt: null, confirmedVia: "staff", confirmedBy: "Aldio Lisafron", reason: "Transfer BCA 10 Des" }),
    attempt({}),
  ],
  unmatched: [{ _id: "e1", paymentTransactionId: "tx-lost", receivedAt: at("2026-12-10T12:00:00+07:00"), outcome: "unmatched", amount: 150000, status: "paid", team: null, expected: null }],
};
type Attempt = ReturnType<typeof attempt>;
type Args = { search: string; status: PaymentFilter; page: number; pageSize: number };
let attempts: Attempt[] = payments.attempts;
// The server's page (#787) for the arguments, as `leaguePayments.staffPayments` cuts it from `attempts`, newest first as
// given. The same attempts and arguments give the same object, as the query cache does, so the kept result settles.
const asked: Args[] = [];
const served = new WeakMap<Attempt[], Map<string, unknown>>();
function staffPayments(args: Args) {
  asked.push(args);
  const pages = served.get(attempts) ?? new Map<string, unknown>();
  served.set(attempts, pages);
  const key = JSON.stringify(args);
  if (!pages.has(key)) {
    const status = (row: Attempt) => row.status as PaymentStatus;
    const paid = attempts.filter((row) => row.status === "paid");
    const times = (id?: string) => paid.filter((row) => row.team?._id === id).length;
    const found = attempts.filter((row) => matchesSearch(args.search, row.team?.name, row.team?.code, row.reference, row.paymentTransactionId));
    const shown = pageOf(found.filter((row) => inPaymentFilter(status(row), args.status)), args.page, args.pageSize);
    pages.set(key, {
      rows: shown.rows.map((row) => ({ ...row, paidTwice: row.status === "paid" && times(row.team?._id) > 1 })),
      counts: Object.fromEntries(paymentFilters.map((filter) => [filter, found.filter((row) => inPaymentFilter(status(row), filter)).length])),
      total: shown.total, page: shown.page, pageSize: shown.pageSize, pageCount: shown.pageCount,
      summary: { attempts: attempts.length, paid: paid.length, price: paid.reduce((sum, row) => sum + row.price, 0) },
      twice: [...new Map(paid.filter((row) => times(row.team?._id) > 1).map((row) => [row.team!._id, row.team!])).values()],
      unmatched: payments.unmatched,
    });
  }
  return pages.get(key);
}
const exportAttempts = vi.fn(async () => attempts);
const markPaid = vi.fn(async () => "p9");
const exportPayments = vi.fn(async () => 3);
// "Perpanjang batas bayar" (#835): 150 teams qualify, two of them lapsed; the server skips Tim 7, paid since.
const extendable = Array.from({ length: 150 }, (_, index) => ({ _id: `e${index}`, name: `Tim ${index}`, payBy: index < 2 ? at("2000-12-12T23:59:59.999+07:00") : at("2099-12-12T23:59:59.999+07:00") }));
const payByExtendable = vi.fn(async () => extendable);
const extendPayBy = vi.fn(async () => at("2099-12-16T23:59:59.999+07:00"));
const extendPayByAll = vi.fn(async ({ teamIds }: { teamIds: string[]; days: number; reason: string }) => ({ extended: teamIds.filter((id) => id !== "e7").length, skipped: teamIds.includes("e7") ? 1 : 0 }));
const client = { query: async (ref: FunctionReference<"query">) => getFunctionName(ref) === "leaguePayments:exportAttempts" ? exportAttempts()
  : getFunctionName(ref) === "leaguePayments:payByExtendable" ? payByExtendable() : [] };
vi.mock("@/lib/backend/hooks", () => ({
  // One client for every render, as the provider gives.
  useBackend: () => client,
  useQuery: (ref: FunctionReference<"query">, args: Args) => getFunctionName(ref) === "leaguePayments:staffPayments" ? staffPayments(args)
    : ({ "leagueStaff:summary": summary, "leagueStaff:teams": teams } as Record<string, unknown>)[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => ({
    "leaguePayments:markPaid": markPaid, "leaguePayments:exportPayments": exportPayments, "leaguePayments:extendPayBy": extendPayBy, "leaguePayments:extendPayByAll": extendPayByAll,
  } as Record<string, unknown>)[getFunctionName(ref)] ?? vi.fn(async () => null),
}));
// The page's lists load once (#471); here they read the same fake as `useQuery`, and `reloaded` records each reload.
const { reloaded } = vi.hoisted(() => ({ reloaded: vi.fn() }));
vi.mock("./loaded-query", async (importOriginal) => {
  const { useQuery } = await import("@/lib/backend/hooks");
  return { ...await importOriginal<typeof import("./loaded-query")>(), useLoadedQuery: useQuery, useReloadLoaded: () => reloaded };
});

const viewer = { id: "me", name: "Saya", email: "me@example.com", role: "member", active: true, onboarded: true, permissions: keysFor("admin"), roles: ["Admin"], memberType: null, division: null, tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false } as unknown as DashboardViewer;
const show = (path = "/dashboard/tech-league?tab=pembayaran", as = viewer) => {
  window.history.replaceState(null, "", path);
  return render(<ViewerContext.Provider value={as}><TechLeagueTeams /></ViewerContext.Provider>);
};

beforeEach(() => {
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); reloaded.mockClear(); markPaid.mockClear(); extendPayBy.mockClear(); extendPayByAll.mockClear(); payByExtendable.mockClear(); exportPayments.mockClear(); exportAttempts.mockClear(); attempts = payments.attempts; asked.length = 0; });

describe("Tech League payments for staff", () => {
  it("lists every attempt with its team, method, status and how it was confirmed, and the payments to check", async () => {
    const { container } = show();
    const [, failed, transfer, qris] = within(screen.getByRole("table", { name: "Pembayaran Tech League, terbaru dulu" })).getAllByRole("row");
    expect(failed.textContent).toContain("Virtual account BCA");
    expect(failed.textContent).toContain("GagalAPI key tidak valid (HTTP 401)");
    expect(transfer.textContent).toContain("Transfer bank (manual)");
    expect(transfer.textContent).toContain("Dikonfirmasi: Panitia (Aldio Lisafron). Transfer BCA 10 Des");
    // The registration fee, with the service fee the team paid on top; the summary adds up registration fees.
    expect(qris.textContent).toContain("Tim PelangiXYZ789Rp150.000+ biaya layanan Rp4.959 · Gelombang reguler");
    expect(transfer.textContent).toContain("Rp150.000Gelombang reguler");
    expect(qris.textContent).toContain("LunasDikonfirmasi: Webhook");
    expect(qris.textContent).toContain("lunas 10 Des 2026, 10.20 WIB");
    // On a phone each attempt is a card, its cells named (#686).
    expect([...qris.querySelectorAll("td")].map((cell) => cell.getAttribute("data-label"))).toEqual(["Jumlah", "Cara bayar", "Status", "Waktu", "ID Ngonlenin"]);
    const check = screen.getByText(/^Perlu dicek/).parentElement!;
    expect(check.textContent).toContain("Perlu dicek (2)");
    expect(check.textContent).toContain("tx-lost · Rp150.000 · diterima 10 Des 2026, 12.00 WIB · tanpa percobaan");
    // Tim Pelangi paid by QRIS and was also marked paid by transfer: both rows and the list flag it for a refund.
    expect(check.textContent).toContain("Tim Pelangi XYZ789 · dibayar dua kali, perlu refund manual");
    for (const row of [transfer, qris]) expect(row.textContent).toContain("Dibayar dua kali, perlu refund manual");
    expect(failed.textContent).not.toContain("Dibayar dua kali");
    expect(screen.getByText(/3 percobaan/).textContent).toBe("2 lunas · Rp300.000 · 3 percobaan");
    // The payments have their own tab (#684): no teams table here.
    expect(screen.queryByRole("table", { name: /^Tim Tech League/ })).toBeNull();
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });

  it("marks a team paid from the Tim tab with the amount due and a required reason", async () => {
    const user = userEvent.setup();
    show("/dashboard/tech-league");
    await user.click(screen.getByRole("button", { name: "Tandai Tim Hujan lunas" }));
    const dialog = screen.getByRole("dialog", { name: "Tandai Tim Hujan lunas" });
    expect((within(dialog).getByRole("textbox", { name: "Jumlah diterima (Rp)" }) as HTMLInputElement).value).toBe("150000");
    await user.click(within(dialog).getByRole("button", { name: "Tandai lunas" }));
    expect(within(dialog).getByRole("alert")).toBeTruthy();
    expect(markPaid).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole("textbox", { name: "Alasan" }), "Transfer BCA 10 Des");
    await user.click(within(dialog).getByRole("button", { name: "Tandai lunas" }));
    expect(markPaid).toHaveBeenCalledWith({ teamId: "t1", amount: 150000, reason: "Transfer BCA 10 Des" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(reloaded).toHaveBeenCalledTimes(1);
  });

  it("extends one team's deadline from the Tim tab by whole days with a required reason, showing the new deadline (#835)", async () => {
    const user = userEvent.setup();
    const { container } = show("/dashboard/tech-league");
    // Only an unpaid team with a lock offers it.
    expect(screen.queryByRole("button", { name: "Perpanjang batas bayar Tim Pelangi" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Perpanjang batas bayar Tim Hujan" }));
    const dialog = screen.getByRole("dialog", { name: "Perpanjang batas bayar Tim Hujan" });
    const days = within(dialog).getByRole("spinbutton", { name: "Tambah berapa hari" }) as HTMLInputElement;
    expect(days.value).toBe("1");
    const dates = dialog.querySelector(".dash-payby-dates")!;
    expect(dates.textContent).toMatch(/^Batas sekarang.*13 Desember 2099, 23\.59 WIBBatas baru.*14 Desember 2099, 23\.59 WIB$/);
    await user.clear(days);
    await user.type(days, "15");
    expect(dates.textContent).toContain("Isi 1 sampai 14 hari.");
    await user.clear(days);
    await user.type(days, "3");
    expect(dates.textContent).toContain("16 Desember 2099, 23.59 WIB");
    await user.click(within(dialog).getByRole("button", { name: "Perpanjang" }));
    expect(within(dialog).getByRole("alert").textContent).toBe("Tulis alasannya, misalnya permintaan tim atau kendala pembayaran.");
    expect(extendPayBy).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole("textbox", { name: "Alasan" }), "Bank kapten gangguan");
    const result = await axe.run(container.ownerDocument.body, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((violation) => violation.id)).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Perpanjang" }));
    expect(extendPayBy).toHaveBeenCalledWith({ teamId: "t1", days: 3, reason: "Bank kapten gangguan" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(reloaded).toHaveBeenCalledTimes(1);
  });

  it("extends every team that qualifies at once, naming the count, 100 teams a call (#835)", async () => {
    const user = userEvent.setup();
    show("/dashboard/tech-league");
    await user.click(screen.getByRole("button", { name: "Perpanjang semua batas bayar" }));
    const dialog = screen.getByRole("dialog", { name: "Perpanjang semua batas bayar" });
    const confirm = await within(dialog).findByRole("button", { name: "Perpanjang 150 tim" });
    expect(payByExtendable).toHaveBeenCalledTimes(1);
    expect(dialog.textContent).toContain("150 tim sudah menekan Daftar, belum lunas, dan belum mengundurkan diri; 2 di antaranya sudah lewat batas.");
    expect(within(dialog).getByRole("list", { name: "150 tim yang diperpanjang" }).children).toHaveLength(150);
    await user.type(within(dialog).getByRole("textbox", { name: "Alasan" }), "Ngonlenin gangguan 10 Des");
    await user.click(confirm);
    expect(extendPayByAll.mock.calls.map(([args]) => [args.teamIds.length, args.days, args.reason])).toEqual([[100, 1, "Ngonlenin gangguan 10 Des"], [50, 1, "Ngonlenin gangguan 10 Des"]]);
    expect(within(dialog).getByRole("status").textContent).toBe("Batas bayar 149 tim diperpanjang 1 hari. 1 tim dilewati karena sudah lunas atau mengundurkan diri sejak daftarnya dibaca.");
    await user.click(within(dialog).getByRole("button", { name: "Selesai" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(reloaded).toHaveBeenCalledTimes(1);
  });

  it("offers no deadline extension to staff who only view the league (#835)", async () => {
    show("/dashboard/tech-league", { ...viewer, permissions: ["league.view"] } as DashboardViewer);
    expect(screen.getByRole("button", { name: "Tandai Tim Hujan lunas" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Perpanjang/ })).toBeNull();
  });

  it("logs the CSV download, then reads and saves every attempt, not just the page", async () => {
    const create = vi.fn((blob: Blob) => { void blob; return "blob:payments"; });
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
    show("/dashboard/tech-league?tab=pembayaran&status=failed");
    await userEvent.click(screen.getByRole("button", { name: "Unduh CSV pembayaran" }));
    expect(exportPayments).toHaveBeenCalledTimes(1);
    expect(exportAttempts).toHaveBeenCalledTimes(1);
    expect(exportPayments.mock.invocationCallOrder[0]).toBeLessThan(exportAttempts.mock.invocationCallOrder[0]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(await create.mock.calls[0][0].text()).toBe(paymentsCsv(payments.attempts as Parameters<typeof paymentsCsv>[0]).replace("﻿", ""));
  });
});

describe("the Pembayaran tab's pages (#787)", () => {
  it("shows the attempts by status with counts after the search, all in the URL, and finds a reference or Ngonlenin ID", async () => {
    const { container } = show();
    const tab = (name: RegExp) => within(screen.getByRole("group", { name: "Status pembayaran" })).getByRole("button", { name });
    const teamsShown = () => within(screen.getByRole("table")).getAllByRole("rowheader").map((cell) => cell.textContent);
    expect([...screen.getByRole("group", { name: "Status pembayaran" }).querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Semua 3", "Lunas 2", "Menunggu 0", "Kedaluwarsa 0", "Gagal 1"]);
    await userEvent.click(tab(/^Gagal/));
    expect(window.location.search).toBe("?tab=pembayaran&status=failed");
    expect(asked.at(-1)).toEqual({ search: "", status: "failed", page: 1, pageSize: 25 });
    expect(teamsShown()).toEqual(["Tim HujanABC234"]);
    await userEvent.click(tab(/^Menunggu/));
    expect(screen.getByRole("heading", { name: "Tidak ada pembayaran yang menunggu." })).toBeTruthy();
    // The summary and the payments to check stay for the whole season.
    expect(screen.getByText(/3 percobaan/).textContent).toBe("2 lunas · Rp300.000 · 3 percobaan");
    expect(screen.getByText(/^Perlu dicek/).textContent).toBe("Perlu dicek (2)");
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((violation) => violation.id)).toEqual([]);

    await userEvent.click(tab(/^Semua/));
    fireEvent.change(screen.getByRole("searchbox", { name: "Cari tim, kode, referensi, atau ID Ngonlenin" }), { target: { value: "0193a1b2" } });
    await waitFor(() => expect(window.location.search).toBe("?q=0193a1b2&tab=pembayaran"));
    expect(teamsShown()).toEqual(["Tim PelangiXYZ789"]);
    expect(tab(/^Semua/).textContent).toBe("Semua 1");
    fireEvent.change(screen.getByRole("searchbox", { name: "Cari tim, kode, referensi, atau ID Ngonlenin" }), { target: { value: "tidak ada" } });
    await userEvent.click(await screen.findByRole("button", { name: "Hapus pencarian dan filter" }));
    expect(window.location.search).toBe("?tab=pembayaran");
    expect(teamsShown()).toHaveLength(3);
  });

  it("asks the server for one page at a time, and follows it back from a page past the end", () => {
    attempts = Array.from({ length: 27 }, (_, index) => attempt({ _id: `p${index}`, team: { _id: `t${index}`, name: `Tim ${index + 1}`, code: `KODE${index}` } }));
    show("/dashboard/tech-league?tab=pembayaran&page=4");
    expect(asked[0]).toEqual({ search: "", status: "all", page: 4, pageSize: 25 });
    expect(window.location.search).toBe("?tab=pembayaran&page=2");
    expect(within(screen.getByRole("table")).getAllByRole("rowheader").map((cell) => cell.textContent)).toEqual(["Tim 26KODE25", "Tim 27KODE26"]);
    expect(screen.getByText(/^Menampilkan/).textContent).toBe("Menampilkan 26–27 dari 27 percobaan");
    fireEvent.click(screen.getByRole("button", { name: "Halaman 1" }));
    expect(window.location.search).toBe("?tab=pembayaran");
    expect(within(screen.getByRole("table")).getAllByRole("rowheader")).toHaveLength(25);
  });

  it("says so while no team has tried to pay", () => {
    attempts = [];
    show();
    expect(screen.getByRole("heading", { name: "Belum ada pembayaran." })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Status pembayaran" })).toBeNull();
    expect((screen.getByRole("button", { name: "Unduh CSV pembayaran" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("the payments CSV", () => {
  it("has one row per attempt with the registration fee, service fee and total, the method, status, times, Ngonlenin's id and who confirmed it", () => {
    const lines = paymentsCsv(payments.attempts as Parameters<typeof paymentsCsv>[0]).replace("﻿", "").trim().split("\r\n");
    expect(lines).toEqual([
      "referensi,kode_tim,nama_tim,gelombang,biaya_pendaftaran,biaya_layanan,jumlah,cara_bayar,status,dibuat,kedaluwarsa,lunas,id_ngonlenin,dikonfirmasi,alasan,catatan",
      "TL23456789ABCDEFGHJK,ABC234,Tim Hujan,Gelombang reguler,150000,7436,157436,Virtual account BCA,Gagal,2026-12-10 10:15 WIB,,,,,,API key tidak valid (HTTP 401)",
      "TL23456789ABCDEFGHJK,XYZ789,Tim Pelangi,Gelombang reguler,150000,0,150000,Transfer bank (manual),Lunas,2026-12-10 10:15 WIB,,2026-12-10 10:20 WIB,,Panitia (Aldio Lisafron),Transfer BCA 10 Des,",
      "TL23456789ABCDEFGHJK,XYZ789,Tim Pelangi,Gelombang reguler,150000,4959,154959,QRIS,Lunas,2026-12-10 10:15 WIB,2026-12-10 11:15 WIB,2026-12-10 10:20 WIB,0193a1b2-0000-7000-8000-000000000001,Webhook,,",
    ]);
  });
});
