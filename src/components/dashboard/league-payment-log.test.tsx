import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { TechLeagueTeams } from "./tech-league";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { keysFor } from "./viewer.testing";

// The Tech League payment log for staff (#838), against a fake backend, on the staff page's Log pembayaran tab.
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/tech-league",
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));
const at = (iso: string) => Date.parse(`${iso}+07:00`);
const summary = { teams: 4, payments: { attempts: 5, check: 1, log: 57 }, works: 0, withdrawals: { all: 0, waiting: 0, removals: 0 } };
const team = (teamId: string, name: string, code: string, extra: object) => ({
  teamId, name, code, track: "Software Development", wave: "early", status: "paid", attempts: 1, events: 4, matches: null, lastAt: at("2026-12-09T10:00:00"), lastKind: "paid",
  amount: 71281, problems: [] as string[], withdrawn: false, imported: false, ...extra,
});
const teams = [
  team("t1", "Bitwise Bogor", "BTW7K2", { attempts: 2, events: 8, amount: 74373, lastAt: at("2026-12-09T15:11:00") }),
  team("t2", "Rimba Kode", "RMB2D6", { status: "failed", amount: 69000, problems: ["mismatch", "failed"], lastKind: "failed" }),
  team("t3", "Lentera UX", "LTR9C3", { status: "expired", amount: 69000, problems: ["expired"], lastKind: "expired" }),
  team("t4", "Arunika", "ARN5H1", { status: "none", attempts: 0, events: 2, amount: 69000, lastKind: "payByExtended" }),
];
const event = (id: string, extra: object) => ({
  _id: id, at: at("2026-12-07T15:02:00"), kind: "claimed", paymentId: "p2", team: { _id: "t1", name: "Bitwise Bogor", code: "BTW7K2" }, actor: "captain", actorName: "Rania Putri", source: "captain",
  statusBefore: null, statusAfter: "claimed", amount: 74373, price: 69000, fee: 5373, amountRead: null, readStatus: null, method: "va", bank: "bni", wave: "early",
  reference: "TL004K7Q2X9MRA4HCJW", transactionId: null, requestId: null, vaNumber: null, expiresAt: null, payBy: null, payByBefore: null, reason: null, webhookOutcome: null,
  problem: null, rebuilt: true, ...extra,
});
const tx = "0193b7bbc-4c2e-7a10-9d3f-000000066464";
// Bitwise Bogor's timeline, newest first: paid by VA after its QRIS expired.
const timeline = [
  event("e8", { kind: "paid", at: at("2026-12-07T15:11:00"), actor: "ngonlenin", actorName: null, source: "webhook", statusBefore: "pending", statusAfter: "paid", transactionId: tx }),
  event("e7", { kind: "webhook", at: at("2026-12-07T15:10:58"), actor: "ngonlenin", actorName: null, source: "webhook", statusAfter: null, transactionId: tx, webhookOutcome: "paid", amountRead: 74373, readStatus: "paid" }),
  event("e6", { kind: "created", actor: "ngonlenin", actorName: null, source: "api", statusBefore: "claimed", statusAfter: "pending", transactionId: tx, vaNumber: "8808••••••••0631", expiresAt: at("2026-12-07T16:02:00"), rebuilt: false }),
  event("e5", {}),
  event("e4", { kind: "expired", at: at("2026-12-07T14:31:00"), paymentId: "p1", method: "qris", bank: null, actor: "system", actorName: null, source: "poll", amount: 71281, reference: "TL002K7Q2X9MRA4HCJW", transactionId: "tx-qris" }),
  event("e3", { kind: "claimed", at: at("2026-12-07T14:25:00"), paymentId: "p1", method: "qris", bank: null, amount: 71281, reference: "TL002K7Q2X9MRA4HCJW" }),
  event("e1", { kind: "locked", at: at("2026-12-07T14:20:00"), paymentId: null, method: null, bank: null, amount: null, price: 69000, reference: null, payBy: at("2026-12-12T23:59:00") }),
];
const unmatched = event("e9", {
  kind: "webhook", at: at("2026-12-09T11:02:00"), paymentId: null, team: null, actor: "ngonlenin", actorName: null, source: "webhook", amount: null, price: null, fee: null, method: null, bank: null,
  wave: null, reference: null, transactionId: "tx-lost", webhookOutcome: "unmatched", amountRead: 69000, problem: "unmatched",
});
const statuses = ["all", "paid", "waiting", "expired", "failed", "none"];

type Args = Record<string, string | number>;
const asked: { name: string; args: Args }[] = [];
let empty = false;
// The same arguments give the same object, as the query cache does, so the kept result settles.
const served = new Map<string, unknown>();
function answer(name: string, args: Args) {
  asked.push({ name, args });
  const key = `${name}:${JSON.stringify(args)}:${empty}`;
  if (!served.has(key)) served.set(key, build(name, args));
  return served.get(key);
}
function build(name: string, args: Args) {
  if (name === "leagueStaff:summary") return summary;
  const page = (rows: unknown[], total = rows.length) => ({ rows, total, page: 1, pageSize: args.pageSize, pageCount: 1 });
  const totals = empty ? { teams: 0, events: 0, unmatched: 0 } : { teams: 4, events: 57, unmatched: 1 };
  const counts = Object.fromEntries(statuses.map((status) => [status, status === "all" ? teams.length : teams.filter((row) => row.status === status).length]));
  const base = { counts, problems: 2, totals, capped: args.method === "transfer" };
  if (name === "leaguePaymentLog:timeline") return page(timeline);
  const search = String(args.search ?? "");
  if (name === "leaguePaymentLog:teams") {
    const rows = empty || search === "zzz" ? [] : teams.filter((row) => (args.status === "all" || row.status === args.status) && (args.problems === "all" || row.problems.length));
    return { ...base, ...page(rows) };
  }
  const rows = empty || search === "zzz" ? [] : search === "tx-lost" ? [unmatched] : [timeline[0], unmatched, timeline[2]];
  return { ...base, ...page(rows) };
}
vi.mock("@/lib/backend/hooks", () => ({
  useBackend: () => ({ query: async () => [] }),
  useQuery: (ref: FunctionReference<"query">, args: Args | "skip") => args === "skip" ? undefined : answer(getFunctionName(ref), args),
  useMutation: () => vi.fn(async () => null),
}));
vi.mock("./loaded-query", async (importOriginal) => {
  const { useQuery } = await import("@/lib/backend/hooks");
  return { ...await importOriginal<typeof import("./loaded-query")>(), useLoadedQuery: useQuery, useReloadLoaded: () => () => {} };
});

const viewer = { id: "me", name: "Saya", email: "me@example.com", role: "member", active: true, onboarded: true, permissions: keysFor("admin"), roles: ["Admin"], memberType: null, division: null, tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false } as unknown as DashboardViewer;
const show = (path = "/dashboard/tech-league?tab=log") => {
  window.history.replaceState(null, "", path);
  return render(<ViewerContext.Provider value={viewer}><TechLeagueTeams /></ViewerContext.Provider>);
};
const lastArgs = (name: string) => asked.filter((call) => call.name === name).at(-1)?.args;
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
};

beforeEach(() => {
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); asked.length = 0; served.clear(); empty = false; });

describe("the payment log for staff", () => {
  it("groups the log by team, each with its status and problems once, and opens a team's timeline", async () => {
    const user = userEvent.setup();
    const { container } = show();
    const tab = within(screen.getByRole("navigation", { name: "Bagian Tech League" })).getByRole("link", { name: /^Log pembayaran/ });
    expect([tab.textContent, tab.getAttribute("href"), tab.getAttribute("aria-current")]).toEqual(["Log pembayaran 57", "/dashboard/tech-league?tab=log", "page"]);
    expect(screen.getByText("57 kejadian · 4 tim · 1 webhook tanpa percobaan")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Per tim" }).getAttribute("aria-pressed")).toBe("true");
    expect(lastArgs("leaguePaymentLog:teams")).toEqual({ search: "", status: "all", kind: "all", method: "all", wave: "all", track: "all", from: "", to: "", problems: "all", page: 1, pageSize: 25 });
    expect(asked.some((call) => call.name === "leaguePaymentLog:events")).toBe(false);

    const table = screen.getByRole("table", { name: "Log pembayaran per tim, aktivitas terakhir dulu" });
    const [, bitwise, rimba, lentera, arunika] = within(table).getAllByRole("row");
    expect(bitwise.textContent).toContain("Bitwise BogorBTW7K2Software Development");
    expect(bitwise.textContent).toContain("Rp74.373dibayar · Gelombang awal");
    expect(bitwise.textContent).toContain("2 percobaan8 kejadian");
    // A failed or expired latest attempt is the problem itself: its status turns red, and only other problems add a badge.
    const badges = (row: HTMLElement) => [...row.querySelectorAll(".app-status")].map((badge) => [badge.textContent, badge.getAttribute("data-status")]);
    expect(badges(rimba)).toEqual([["Gagal", "late"], ["Jumlah berbeda", "late"]]);
    expect(badges(lentera)).toEqual([["Kedaluwarsa", "late"]]);
    expect(badges(bitwise)).toEqual([["Lunas", "done"]]);
    expect(arunika.textContent).toContain("Belum ada percobaan");
    expect(arunika.textContent).toContain("Rp69.000tagihan · Gelombang awal");
    expect([...bitwise.querySelectorAll("td[data-label]")].map((cell) => cell.getAttribute("data-label"))).toEqual(["Status", "Jumlah", "Percobaan", "Terakhir"]);

    const open = screen.getByRole("button", { name: "Riwayat Bitwise Bogor" });
    await user.click(open);
    expect(open.getAttribute("aria-expanded")).toBe("true");
    expect(lastArgs("leaguePaymentLog:timeline")).toEqual({ teamId: "t1", page: 1, pageSize: 10 });
    const items = within(screen.getByRole("list", { name: "Riwayat pembayaran Bitwise Bogor, terbaru dulu" })).getAllByRole("listitem");
    expect(items.map((item) => item.querySelector(".dash-log-text")?.textContent)).toEqual([
      "Lunas · Rp74.373 · VA BNI · dikonfirmasi webhook",
      "Webhook Ngonlenin: lunas · terbaca Rp74.373",
      "Ngonlenin membuat VA BNI 8808••••••••0631 · Rp74.373 · kedaluwarsa 16.02 WIB",
      "Kapten mulai membayar lewat VA BNI · Rp74.373",
      "Kode kedaluwarsa tanpa dibayar · QRIS",
      "Kapten mulai membayar lewat QRIS · Rp71.281",
      "Kapten menekan Daftar · Gelombang awal · Rp69.000 · bayar paling lambat 12 Des 2026 23.59 WIB",
    ]);
    expect(items[0].textContent).toMatch(/^7 Des 2026 15\.11 WIB.*Ngonlenin · Webhookdibangun ulang$/);
    expect(items[3].textContent).toContain("Kapten · Rania Putri · Dashboard Pesertadibangun ulang");
    expect(items[2].textContent).not.toContain("dibangun ulang");
    // Each attempt's ids show where they first appear: its reference at the claim, Ngonlenin's id at its answer.
    expect(items.map((item) => [...item.querySelectorAll(".dash-log-ids dt")].map((term) => term.textContent).join())).toEqual(["", "", "ID Ngonlenin", "Referensi", "ID Ngonlenin", "Referensi", ""]);
    await user.click(within(items[2]).getByRole("button", { name: "Salin id ngonlenin" }));
    expect(await navigator.clipboard.readText()).toBe(tx);
    await accessible(container);

    await user.click(open);
    expect(open.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("list", { name: /^Riwayat pembayaran/ })).toBeNull();
  });

  it("lists every event in Semua kejadian, the webhook no attempt knows with no team", async () => {
    const user = userEvent.setup();
    const { container } = show();
    await user.click(screen.getByRole("button", { name: "Semua kejadian" }));
    expect(window.location.search).toBe("?tab=log&view=semua");
    expect(screen.getByRole("button", { name: "Semua kejadian" }).getAttribute("aria-pressed")).toBe("true");
    expect(lastArgs("leaguePaymentLog:events")).toMatchObject({ status: "all", problems: "all", page: 1 });
    const [, paid, lost, created] = within(screen.getByRole("table", { name: "Semua kejadian pembayaran, terbaru dulu" })).getAllByRole("row");
    expect(paid.textContent).toMatch(/^7 Des 2026 15\.11 WIBBitwise BogorBTW7K2Lunas · Rp74\.373 · VA BNI · dikonfirmasi webhook/);
    expect(paid.textContent).toContain("NgonleninWebhookdibangun ulang");
    expect(lost.textContent).toContain("Tanpa tim");
    expect(lost.textContent).toContain("Webhook Ngonlenin: tidak cocok dengan percobaan mana pun · terbaca Rp69.000");
    expect(lost.querySelector(".app-status")?.textContent).toBe("Tanpa percobaan");
    // Out of the timeline every event carries its own ids.
    expect([...created.querySelectorAll(".dash-log-ids dt")].map((term) => term.textContent)).toEqual(["Referensi", "ID Ngonlenin"]);
    expect([...created.querySelectorAll("td[data-label]")].map((cell) => cell.getAttribute("data-label"))).toEqual(["Tim", "Kejadian", "Oleh"]);
    expect(screen.getByText(/^Menampilkan/).textContent).toBe("Menampilkan 1–3 dari 3 kejadian");
    await accessible(container);
  });

  it("keeps the search, status, Hanya masalah and the dialog's filters in the URL, shared by both views", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Hanya masalah, 2 tim" }));
    expect(window.location.search).toBe("?tab=log&problems=only");
    expect(screen.getByRole("button", { name: "Hanya masalah, 2 tim" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(screen.getByRole("table")).getAllByRole("row").slice(1).map((row) => row.querySelector("th")?.textContent)).toEqual(["Rimba KodeRMB2D6Software Development", "Lentera UXLTR9C3Software Development"]);
    await user.click(within(screen.getByRole("group", { name: "Status pembayaran tim" })).getByRole("button", { name: /^Gagal/ }));
    expect(window.location.search).toBe("?tab=log&status=failed&problems=only");

    await user.click(screen.getByRole("button", { name: "Filter" }));
    const dialog = screen.getByRole("dialog", { name: "Filter log pembayaran" });
    await user.click(within(within(dialog).getByRole("radiogroup", { name: "Kejadian" })).getByRole("radio", { name: "Webhook" }));
    await user.click(within(within(dialog).getByRole("radiogroup", { name: /^Cara bayar/ })).getByRole("radio", { name: "VA BNI" }));
    fireEvent.change(within(dialog).getByLabelText("Dari"), { target: { value: "2026-12-08" } });
    await user.click(within(dialog).getByRole("button", { name: "Terapkan" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(new URLSearchParams(window.location.search).toString()).toBe("tab=log&status=failed&kind=webhook&method=va%3Abni&from=2026-12-08&problems=only");
    expect(lastArgs("leaguePaymentLog:teams")).toMatchObject({ status: "failed", kind: "webhook", method: "va:bni", from: "2026-12-08", to: "", problems: "only" });
    const chips = screen.getByRole("list", { name: "Filter aktif" });
    expect(within(chips).getAllByRole("listitem").map((chip) => chip.textContent)).toEqual(["Kejadian: Webhook", "Cara bayar: VA BNI", "Tanggal: sejak 8 Des", "Hapus semua"]);
    expect(screen.getByRole("button", { name: "Filter, 3 aktif" })).toBeTruthy();
    await user.click(within(chips).getByRole("button", { name: "Hapus filter Cara bayar: VA BNI" }));
    expect(window.location.search).toBe("?tab=log&status=failed&kind=webhook&from=2026-12-08&problems=only");

    // The other view reads the same filters.
    await user.click(screen.getByRole("button", { name: "Semua kejadian" }));
    expect(lastArgs("leaguePaymentLog:events")).toMatchObject({ status: "failed", kind: "webhook", from: "2026-12-08", problems: "only" });
    // "Hapus semua" clears the dialog's filters; the status tab and Hanya masalah stay.
    await user.click(screen.getByRole("button", { name: "Hapus semua" }));
    expect(window.location.search).toBe("?tab=log&view=semua&status=failed&problems=only");
  });

  it("finds Ngonlenin's id with no team, and offers a way back when nothing matches", async () => {
    const user = userEvent.setup();
    show("/dashboard/tech-league?tab=log&view=semua&q=tx-lost");
    expect(lastArgs("leaguePaymentLog:events")).toMatchObject({ search: "tx-lost" });
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(2);
    cleanup();
    show("/dashboard/tech-league?tab=log&q=zzz&status=paid");
    expect(screen.getByText("Tidak ada tim yang cocok.")).toBeTruthy();
    expect(screen.getByText(/“zzz”/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Hapus pencarian dan filter" }));
    expect(window.location.search).toBe("?tab=log");
  });

  it("says when a filter met more events than one load reads, and what an empty log holds", () => {
    show("/dashboard/tech-league?tab=log&method=transfer");
    expect(screen.getByText(/lebih dari 2\.000 kejadian/).textContent).toBe("Filter ini cocok dengan lebih dari 2.000 kejadian, jadi yang terbaca hanya 2.000 terbaru. Persempit tanggalnya atau cari tim tertentu untuk melihat sisanya.");
    cleanup();
    empty = true;
    show();
    expect(screen.getByText("Belum ada kejadian pembayaran.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
