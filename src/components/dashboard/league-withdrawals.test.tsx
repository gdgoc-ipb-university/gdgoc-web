import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { withdrawalFilters } from "@/lib/league-staff";
import { matchesSearch, pageOf } from "@/lib/list-params";
import { LeagueWithdrawals } from "./league-withdrawals";

// The staff's withdrawal requests (#589) against a fake backend.
const row = (extra: object = {}) => ({
  _id: "w1", kind: "member", state: "waiting", reason: null, askedAt: Date.parse("2026-12-20T10:00:00+07:00"), name: "pernyataan.pdf", size: 204_800, member: "Bima Sakti",
  team: { name: "Tim Hujan", code: "K7M2Q9XA", trackName: "Software Development", paid: true, members: 3 }, decidedAt: null, decidedBy: null, ...extra,
});
type Row = ReturnType<typeof row> & { target?: string | null };
let rows: Row[] = [];
// The server's page (#787) for the arguments, as `leagueWithdrawals.staffList` cuts it from `rows`, in their order. The
// same rows and arguments give the same object, as the query cache does, so the kept result settles.
type Args = { search: string; state: (typeof withdrawalFilters)[number]; page: number; pageSize: number };
const asked: Args[] = [];
const served = new WeakMap<Row[], Map<string, unknown>>();
function staffList(args: Args) {
  asked.push(args);
  const pages = served.get(rows) ?? new Map<string, unknown>();
  served.set(rows, pages);
  const key = JSON.stringify(args);
  if (!pages.has(key)) {
    const found = rows.filter((item) => matchesSearch(args.search, item.team.name, item.team.code, item.member, item.target));
    const shown = pageOf(found.filter((item) => args.state === "all" || item.state === args.state), args.page, args.pageSize);
    pages.set(key, {
      rows: shown.rows, counts: Object.fromEntries(withdrawalFilters.map((key) => [key, found.filter((item) => key === "all" || item.state === key).length])),
      requests: rows.length, waiting: rows.filter((item) => item.state === "waiting").length, total: shown.total, page: shown.page, pageSize: shown.pageSize, pageCount: shown.pageCount,
    });
  }
  return pages.get(key);
}
const calls: [string, unknown][] = [];
const call = (ref: FunctionReference<"mutation" | "action">) => async (args: unknown) => { calls.push([getFunctionName(ref), args]); return getFunctionName(ref) === "leagueWithdrawals:download" ? "https://bucket.example/get" : null; };
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: Args) => getFunctionName(ref) === "leagueWithdrawals:staffList" ? staffList(args) : undefined,
  useMutation: (ref: FunctionReference<"mutation">) => call(ref),
  useAction: (ref: FunctionReference<"action">) => call(ref),
}));
// The page's lists load once (#471); here they read the same fake as `useQuery`, and `reloaded` records each reload.
const { reloaded } = vi.hoisted(() => ({ reloaded: vi.fn() }));
vi.mock("./loaded-query", async (importOriginal) => {
  const { useQuery } = await import("@/lib/backend/hooks");
  return { ...await importOriginal<typeof import("./loaded-query")>(), useLoadedQuery: useQuery, useReloadLoaded: () => reloaded };
});
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};
// Next updates `useSearchParams` after pushState and replaceState; the fake does the same with an event.
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));
beforeEach(() => {
  window.history.replaceState(null, "", "/dashboard/tech-league?tab=pengunduran");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); reloaded.mockClear(); calls.length = 0; asked.length = 0; vi.unstubAllGlobals(); });

describe("Tech League withdrawals for staff", () => {
  it("says when nothing waits, and that no fee is returned", () => {
    rows = [];
    render(<LeagueWithdrawals />);
    const section = screen.getByRole("region", { name: "Pengunduran diri" });
    expect(section.textContent).toContain("Tidak ada pengajuan yang menunggu.");
    expect(section.textContent).toContain("Biaya pendaftaran tidak dikembalikan.");
    expect(within(section).queryByRole("listitem")).toBeNull();
  });

  it("shows a captain's request to remove a member with the member, the captain's reason, and what confirming does (#672)", async () => {
    rows = [row({ kind: "removal", member: "Rania Putri", target: "Bima Sakti", captainReason: "Tidak pernah ikut mengerjakan karya." })];
    const { container } = render(<LeagueWithdrawals />);
    const item = screen.getByRole("listitem");
    expect(within(item).getByRole("heading").textContent).toBe("Kapten mengeluarkan anggota · Bima Sakti");
    expect(item.textContent).toContain("diajukan Rania Putri (kapten)");
    expect(item.textContent).toContain("Alasan kapten: Tidak pernah ikut mengerjakan karya.");
    fireEvent.click(within(item).getByRole("button", { name: "Konfirmasi Kapten mengeluarkan anggota · Bima Sakti" }));
    expect(within(item).getByRole("group").textContent).toContain("Bima Sakti dikeluarkan dari Tim Hujan, dan dokumen pendaftarannya dihapus. Kode undangan tim diganti.");
    await accessible(container);
    fireEvent.click(within(item).getByRole("button", { name: "Ya, konfirmasi" }));
    await waitFor(() => expect(calls).toEqual([["leagueWithdrawals:decide", { withdrawalId: "w1", decision: "confirmed" }]]));
  });

  it("confirms a member's request only after a second click that says what happens", async () => {
    rows = [row()];
    const { container } = render(<LeagueWithdrawals />);
    const item = screen.getByRole("listitem");
    expect(item.textContent).toContain("Anggota mengundurkan diri · Bima Sakti");
    expect(item.textContent).toContain("Tim Hujan K7M2Q9XA · Software Development · 3 anggota · lunas · diajukan Bima Sakti, 20 Des 2026, 10.00 WIB");
    await accessible(container);
    fireEvent.click(within(item).getByRole("button", { name: "Konfirmasi Anggota mengundurkan diri · Bima Sakti" }));
    expect(calls).toEqual([]);
    expect(within(item).getByRole("group", { name: "Konfirmasi Anggota mengundurkan diri · Bima Sakti" }).textContent).toContain("Bima Sakti dikeluarkan dari Tim Hujan, dan dokumen pendaftarannya dihapus.");
    fireEvent.click(within(item).getByRole("button", { name: "Ya, konfirmasi" }));
    await waitFor(() => expect(calls).toEqual([["leagueWithdrawals:decide", { withdrawalId: "w1", decision: "confirmed" }]]));
    await waitFor(() => expect(reloaded).toHaveBeenCalledTimes(1));
  });

  it("refuses only with a reason, and opens the statement through the signed link", async () => {
    rows = [row({ kind: "team", member: "Rania Putri" })];
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    const { container } = render(<LeagueWithdrawals />);
    const item = screen.getByRole("listitem");
    expect(item.textContent).toContain("Tim mengundurkan diri · Tim Hujan");
    fireEvent.click(within(item).getByRole("button", { name: /^Unduh/ }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://bucket.example/get"));
    calls.length = 0;
    fireEvent.click(within(item).getByRole("button", { name: /^Tolak/ }));
    await accessible(container);
    fireEvent.click(within(item).getByRole("button", { name: "Kirim penolakan" }));
    expect(within(item).getByRole("alert").textContent).toBe("Tulis alasan supaya pengaju tahu kenapa ditolak.");
    expect(calls).toEqual([]);
    fireEvent.change(within(item).getByLabelText("Alasan menolak"), { target: { value: "Surat belum ditandatangani." } });
    fireEvent.click(within(item).getByRole("button", { name: "Kirim penolakan" }));
    await waitFor(() => expect(calls).toEqual([["leagueWithdrawals:decide", { withdrawalId: "w1", decision: "refused", reason: "Surat belum ditandatangani." }]]));
  });

  it("shows a decided request with who decided and why, and no buttons to decide again", () => {
    rows = [row({ state: "refused", reason: "Surat belum ditandatangani.", decidedAt: Date.parse("2026-12-21T09:00:00+07:00"), decidedBy: "Panitia Uji" })];
    render(<LeagueWithdrawals />);
    const item = screen.getByRole("listitem");
    expect(item.textContent).toContain("Ditolak oleh Panitia Uji, 21 Des 2026, 09.00 WIB. Alasan: Surat belum ditandatangani.");
    expect(within(item).queryByRole("button", { name: /Konfirmasi|Tolak/ })).toBeNull();
  });

  it("shows the requests by state with counts after the search, all in the URL (#685)", async () => {
    rows = [row(), row({ _id: "w2", member: "Rania Putri", team: { ...row().team, name: "Tim Pelangi", code: "PLG12345" } }), row({ _id: "w3", state: "confirmed", decidedAt: 1, decidedBy: "Panitia Uji" })];
    const { container } = render(<LeagueWithdrawals />);
    const tab = (name: RegExp) => screen.getByRole("button", { name });
    const headings = () => screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);
    expect([...screen.getByRole("group", { name: "Keadaan pengajuan" }).querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Semua 3", "Menunggu 2", "Dikonfirmasi 1", "Ditolak 0"]);
    await userEvent.click(tab(/^Dikonfirmasi/));
    expect(window.location.search).toBe("?tab=pengunduran&state=confirmed");
    expect(headings()).toEqual(["Anggota mengundurkan diri · Bima Sakti"]);
    await userEvent.click(tab(/^Ditolak/));
    expect(screen.getByRole("heading", { name: "Belum ada pengajuan yang ditolak." })).toBeTruthy();
    await accessible(container);

    await userEvent.click(tab(/^Menunggu/));
    fireEvent.change(screen.getByRole("searchbox", { name: "Cari tim, kode, atau nama anggota" }), { target: { value: "plg1" } });
    await waitFor(() => expect(window.location.search).toBe("?q=plg1&tab=pengunduran&state=waiting"));
    expect(headings()).toEqual(["Anggota mengundurkan diri · Rania Putri"]);
    expect(asked.at(-1)).toEqual({ search: "plg1", state: "waiting", page: 1, pageSize: 25 });
    expect(tab(/^Semua/).textContent).toBe("Semua 1");
    fireEvent.change(screen.getByRole("searchbox", { name: "Cari tim, kode, atau nama anggota" }), { target: { value: "tidak ada" } });
    await userEvent.click(await screen.findByRole("button", { name: "Hapus pencarian dan filter" }));
    expect(window.location.search).toBe("?tab=pengunduran");
    expect(headings()).toHaveLength(3);
  });

  it("says where a decided request went once it leaves the open tab, and puts focus on the heading (#685)", async () => {
    window.history.replaceState(null, "", "/dashboard/tech-league?tab=pengunduran&state=waiting");
    rows = [row()];
    const { container, rerender } = render(<LeagueWithdrawals />);
    const notice = () => container.querySelector(".dash-list-moved")!;
    fireEvent.click(screen.getByRole("button", { name: "Konfirmasi Anggota mengundurkan diri · Bima Sakti" }));
    fireEvent.click(screen.getByRole("button", { name: "Ya, konfirmasi" }));
    await waitFor(() => expect(reloaded).toHaveBeenCalledTimes(1));
    expect(notice().textContent).toBe("");
    rows = [row({ state: "confirmed", decidedAt: 2, decidedBy: "Saya" })];
    rerender(<LeagueWithdrawals />);
    expect(notice().getAttribute("role")).toBe("status");
    expect(notice().textContent).toBe("“Anggota mengundurkan diri · Bima Sakti” dikonfirmasi dan pindah ke tab “Dikonfirmasi”.");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Pengunduran diri" }));
    expect(screen.getByRole("heading", { name: "Tidak ada pengajuan yang menunggu." })).toBeTruthy();
  });

  it("asks the server for one page at a time, and follows it back from a page past the end (#787)", () => {
    rows = Array.from({ length: 12 }, (_, index) => row({ _id: `w${index}`, member: `Anggota ${index + 1}` }));
    window.history.replaceState(null, "", "/dashboard/tech-league?tab=pengunduran&size=10&page=5");
    render(<LeagueWithdrawals />);
    expect(asked[0]).toEqual({ search: "", state: "all", page: 5, pageSize: 10 });
    expect(window.location.search).toBe("?tab=pengunduran&page=2&size=10");
    expect(screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual(["Anggota mengundurkan diri · Anggota 11", "Anggota mengundurkan diri · Anggota 12"]);
    expect(screen.getByText(/^Menampilkan/).textContent).toBe("Menampilkan 11–12 dari 12 pengajuan");
    fireEvent.click(screen.getByRole("button", { name: "Halaman 1" }));
    expect(window.location.search).toBe("?tab=pengunduran&size=10");
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(10);
  });
});
