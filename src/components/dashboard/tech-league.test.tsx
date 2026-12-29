import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { TechLeagueTeams } from "./tech-league";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { keysFor } from "./viewer.testing";

// The staff page of Tech League in tabs (#684), against a fake backend and a URL kept in the test's window.
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/tech-league",
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));

const team = (id: string, name: string, code: string, trackName: string, captain: { name: string; email: string } | null, extra: object = {}) => ({
  _id: id, name, code, track: "software", trackName, standing: "complete", registration: "none", accepted: false, documents: { needed: 6, accepted: 0 }, withdrawnAt: null, submittedAt: null, lock: null, captain,
  members: captain ? [{ ownerId: `${id}-c`, name: captain.name, captain: true, member: true }, { ownerId: `${id}-m`, name: "Bima Sakti", captain: false, member: false }] : [], pendingRemovals: [], ...extra,
});
const removal = { withdrawalId: "w1", ownerId: "t5-m", member: "Bima Sakti", captain: "Laras Permata", reason: "Tidak pernah hadir.", askedAt: Date.parse("2026-12-09T08:00:00+07:00"), file: { name: "keluar.pdf", size: 2048 } };
const rows = [
  team("t5", "Tim Fajar", "FJR234", "UI/UX Design", { name: "Laras Permata", email: "laras@example.com" }, { pendingRemovals: [removal] }),
  team("t3", "Tim Kabut", "KMN456", "Business Plan", null, { standing: "flagged", registration: "pending" }),
  team("t1", "Tim Hujan", "ABC234", "Software Development", { name: "Rania Putri", email: "rania@example.com" }),
  team("t4", "Tim Senja", "PQR567", "Software Development", { name: "Dewi Lestari", email: "dewi@example.com" },
    { registration: "pending", lock: { wave: "early", price: null, lockedAt: Date.parse("2026-12-07T09:30:00+07:00"), payBy: Date.parse("2099-12-12T23:59:59.999+07:00"), guidebookAccepted: false } }),
  team("t2", "Tim Pelangi", "XYZ789", "UI/UX Design", { name: "Sari Dewi", email: "sari@example.com" }, { registration: "paid", accepted: true, documents: { needed: 6, accepted: 6 } }),
];
const season = { teams: 360, people: 1080, tracks: [{ track: "software", name: "Software Development", teams: 120, paid: 96, forming: 2 }, { track: "uiux", name: "UI/UX Design", teams: 120, paid: 96, forming: 0 }, { track: "business", name: "Business Plan", teams: 120, paid: 0, forming: 1 }] };
const page = (shown: object[], extra: object = {}) => ({ rows: shown, counts: { none: 72, pending: 96, lapsed: 0, paid: 192 }, all: 360, total: 360, page: 1, pageSize: 25, pageCount: 15, season, ...extra });
const summary = { teams: 360, payments: { attempts: 192, check: 1, log: 640 }, works: 12, withdrawals: { all: 5, waiting: 2, removals: 1 } };
// What the CSV and the import read: every team with its captain's email.
const everyTeam = [
  { code: "ABC234", name: "Tim Hujan", trackName: "Software Development", standing: "complete", createdAt: 1, registration: null, lock: null, paid: null, captain: { name: "Rania Putri", email: "rania@example.com" }, members: [{ name: "Rania Putri", captain: true }], documents: { needed: 3, accepted: 0 }, accepted: false, withdrawnAt: null },
  { code: "XYZ789", name: "Tim Pelangi", trackName: "UI/UX Design", standing: "complete", createdAt: 1, registration: { paid: true }, lock: null, paid: null, captain: { name: "Sari Dewi", email: "sari@example.com" }, members: [{ name: "Sari Dewi", captain: true }], documents: { needed: 3, accepted: 3 }, accepted: true, withdrawnAt: null },
];

type Args = Record<string, unknown>;
let answer: (name: string, args: Args) => unknown;
const asked: [string, Args][] = [];
// Like the real hook, the same arguments give back the same result object.
const answers = new Map<string, unknown>();
const { reloaded } = vi.hoisted(() => ({ reloaded: vi.fn() }));
vi.mock("./loaded-query", async (importOriginal) => ({
  ...await importOriginal<typeof import("./loaded-query")>(),
  useLoadedQuery: (ref: FunctionReference<"query">, args: Args | "skip") => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref);
    asked.push([name, args]);
    const key = `${name}:${JSON.stringify(args)}`;
    if (!answers.has(key)) answers.set(key, answer(name, args));
    return answers.get(key);
  },
  useReloadLoaded: () => reloaded,
}));
const importRegistrations = vi.fn(async (args: { rows: unknown[] }) => ({ registered: args.rows.length, updated: 0, unchanged: 0, unmatched: [] }));
const exportQuery = vi.fn(async () => everyTeam);
vi.mock("@/lib/backend/hooks", () => ({
  useBackend: () => ({ query: exportQuery }),
  useMutation: (ref: FunctionReference<"mutation">) => ({ "league:importRegistrations": importRegistrations } as Record<string, unknown>)[getFunctionName(ref)] ?? vi.fn(async () => null),
}));

const viewer: DashboardViewer = { id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: "member", active: true, onboarded: true, permissions: keysFor("admin"), roles: ["Admin"], memberType: null, division: null, tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false };
const show = (permissions = keysFor("admin")) => render(<ViewerContext.Provider value={{ ...viewer, permissions }}><TechLeagueTeams /></ViewerContext.Provider>);
const names = (name: string) => asked.filter(([asked]) => asked === name).map(([, args]) => args);

beforeEach(() => {
  answer = (name, args) => ({ "leagueStaff:summary": summary, "leagueStaff:teams": page(rows, { page: args.page }), "leagueStaff:exportTeams": everyTeam } as Record<string, unknown>)[name];
  window.history.replaceState(null, "", "/dashboard/tech-league");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); asked.length = 0; answers.clear(); reloaded.mockClear(); importRegistrations.mockClear(); exportQuery.mockClear(); });

describe("Tech League for staff", () => {
  it("opens on the teams, with a count on each tab and what needs a person above them", async () => {
    const { container } = show();
    const tabs = within(screen.getByRole("navigation", { name: "Bagian Tech League" })).getAllByRole("link");
    expect(tabs.map((tab) => [tab.textContent, tab.getAttribute("href"), tab.getAttribute("aria-current")])).toEqual([
      ["Tim 360", "/dashboard/tech-league", "page"], ["Pembayaran 192", "/dashboard/tech-league?tab=pembayaran", null],
      ["Log pembayaran 640", "/dashboard/tech-league?tab=log", null], ["Karya 12", "/dashboard/tech-league?tab=karya", null], ["Pengunduran diri 5", "/dashboard/tech-league?tab=pengunduran", null],
    ]);
    const needs = screen.getByText(/^Perlu ditangani/).closest("p")!;
    expect(needs.textContent).toBe("Perlu ditangani: 1 pembayaran perlu dicek · 2 pengunduran diri menunggu keputusan, termasuk 1 pengeluaran anggota.");
    expect(within(needs).getByRole("link", { name: "1 pembayaran perlu dicek" }).getAttribute("href")).toBe("/dashboard/tech-league?tab=pembayaran");
    expect(names("leagueStaff:teams")).toEqual([{ search: "", track: "all", standing: "all", registration: "all", page: 1, pageSize: 25 }]);
    expect(screen.getByText("360 tim, 1.080 peserta.")).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Pendaftaran tim" })).getAllByRole("button").map((tab) => tab.textContent))
      .toEqual(["Semua tim 360", "Menunggu pembayaran 96", "Batas bayar lewat 0", "Terdaftar 192", "Belum terdaftar 72"]);
    const audit = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(audit.violations.map(({ id }) => id)).toEqual([]);
  });

  it("lists a page of teams with the captain's email as the only contact, a waiting removal first", () => {
    show();
    const table = screen.getByRole("table");
    const [, fajar, kabut, hujan, senja, pelangi] = within(table).getAllByRole("row");
    // A captain's request to remove a member (#672) waits for staff, who decide on the Pengunduran diri tab.
    expect(fajar.textContent).toContain("Kapten minta mengeluarkan Bima Sakti, diajukan 9 Des 2026, 08.00 WIB.");
    expect(within(fajar).getByRole("link", { name: "Putuskan di Pengunduran diri" }).getAttribute("href")).toBe("/dashboard/tech-league?tab=pengunduran");
    expect(kabut.textContent).toContain("Tanpa kapten");
    expect(hujan.textContent).toContain("rania@example.com");
    expect(hujan.textContent).toContain("Belum terdaftar");
    // Registration documents (#520): how many are accepted, or "Diterima" once the team is paid and all are.
    expect(hujan.textContent).toContain("Dokumen 0/6");
    expect(pelangi.textContent).toContain("Diterima");
    expect(pelangi.textContent).toContain("Terdaftar");
    expect(table.textContent).not.toContain("bima");
    // "Daftar"'s lock (#459): wave, price, when (here before the guidebook was linked) and the deadline to pay.
    expect(senja.textContent).toContain("Menunggu pembayaran");
    expect(senja.textContent).toContain("Gelombang awal · Harga belum ditetapkan · didaftarkan 7 Des 2026, 09.30 WIB, sebelum guidebook terbit · bayar sebelum 12 Des 2099, 23.59 WIB");
    expect(within(senja).getByRole("button", { name: "Tandai Tim Senja lunas" })).toBeTruthy();
    expect(within(pelangi).queryByRole("button", { name: /^Tandai/ })).toBeNull();
    // Only members link to a member page (#458).
    expect(within(hujan).getByRole("link", { name: "Rania Putri" }).getAttribute("href")).toBe("/dashboard/anggota/t1-c");
    expect(within(hujan).queryByRole("link", { name: "Bima Sakti" })).toBeNull();
  });

  it("keeps the registration tab, filters and page in the URL, and asks the server for them", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Menunggu pembayaran 96" }));
    expect(window.location.search).toBe("?registration=pending");
    expect(names("leagueStaff:teams").at(-1)).toMatchObject({ registration: "pending", page: 1 });
    await user.click(screen.getByRole("button", { name: "Halaman 2" }));
    expect(window.location.search).toBe("?registration=pending&page=2");
    expect(names("leagueStaff:teams").at(-1)).toMatchObject({ registration: "pending", page: 2 });
  });

  it("says when a search finds no team, and clears it", async () => {
    window.history.replaceState(null, "", "/dashboard/tech-league?q=zzz&track=uiux");
    answer = (name, args) => name === "leagueStaff:teams" ? (args.search ? page([], { total: 0, all: 0 }) : page(rows)) : summary;
    const user = userEvent.setup();
    show();
    expect(names("leagueStaff:teams").at(-1)).toMatchObject({ search: "zzz", track: "uiux" });
    expect(screen.getByRole("heading", { name: "Tidak ada tim yang cocok." })).toBeTruthy();
    expect(screen.getByText(/Tidak ada tim, kode, anggota, atau email kapten yang cocok dengan “zzz” \(UI\/UX Design\) di tab “Semua tim”\./)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Hapus pencarian dan filter" }));
    expect(window.location.search).toBe("");
    expect(screen.getAllByRole("row")).toHaveLength(6);
  });

  it("opens a tab from its link without loading the teams", () => {
    window.history.replaceState(null, "", "/dashboard/tech-league?tab=karya");
    const works = { rows: [], all: 0, total: 0, page: 1, pageSize: 25, pageCount: 1 };
    answer = (name) => name === "leagueSubmissions:staffSubmissions" ? works : summary;
    show();
    expect(within(screen.getByRole("navigation", { name: "Bagian Tech League" })).getByRole("link", { name: "Karya 12" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("heading", { name: "Karya" })).toBeTruthy();
    expect(names("leagueStaff:teams")).toEqual([]);
  });

  it("leaves withdrawals to those who decide them, and the page to holders of league.view", () => {
    window.history.replaceState(null, "", "/dashboard/tech-league?tab=pengunduran");
    answer = (name) => name === "leagueStaff:summary" ? { ...summary, withdrawals: null } : page([rows[0]]);
    show(["league.view"]);
    expect(within(screen.getByRole("navigation", { name: "Bagian Tech League" })).getAllByRole("link").map((tab) => tab.textContent)).toEqual(["Tim 360", "Pembayaran 192", "Log pembayaran 640", "Karya 12"]);
    expect(screen.getByRole("heading", { name: "Belum ada akses ke halaman ini." })).toBeTruthy();
    expect(screen.getByText(/^Perlu ditangani/).closest("p")!.textContent).toBe("Perlu ditangani: 1 pembayaran perlu dicek.");
    cleanup();
    window.history.replaceState(null, "", "/dashboard/tech-league");
    show(["league.view"]);
    expect(screen.getByRole("row", { name: /Tim Fajar/ }).textContent).toContain("Menunggu keputusan panitia.");
    cleanup();
    asked.length = 0;
    show([]);
    expect(screen.getByRole("heading", { name: "Belum ada akses ke halaman ini." })).toBeTruthy();
    expect(asked).toEqual([]);
  });

  it("downloads every team as CSV, read from the server when pressed", async () => {
    const create = vi.fn((blob: Blob) => { void blob; return "blob:teams"; });
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
    show();
    expect(names("leagueStaff:exportTeams")).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Unduh CSV" }));
    expect(exportQuery).toHaveBeenCalledTimes(1);
    const lines = (await create.mock.calls[0][0].text()).trim().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain("ABC234,Tim Hujan,Software Development,Anggota cukup,Belum terdaftar");
    expect(lines[1]).toContain("rania@example.com");
  });

  it("previews an import before saving, lists unmatched rows, and sends only the changes", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Impor pendaftaran" }));
    expect(names("leagueStaff:exportTeams")).toEqual([{}]);
    await userEvent.click(screen.getByRole("textbox", { name: "Atau tempel sel dari Google Sheets" }));
    await userEvent.paste("Timestamp\tEmail Ketua\tStatus Pembayaran\n1\trania@example.com\tLunas\n2\tsari@example.com\tLunas\n3\tbima@example.com\tLunas");
    await userEvent.click(screen.getByRole("button", { name: "Baca data" }));
    const summary = screen.getAllByRole("status").find((node) => node.textContent?.includes("tidak cocok"))!;
    expect(summary.textContent).toContain("1 tim baru terdaftar · 0 diperbarui · 1 sudah sama · 1 tidak cocok");
    expect(summary.textContent).toContain("Baris 4, bima@example.com: Tidak ada tim dengan kapten beremail ini.");
    expect(importRegistrations).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Simpan 1 tim" }));
    expect(importRegistrations).toHaveBeenCalledWith({ rows: [{ email: "rania@example.com", paid: true }] });
    expect(await screen.findByText(/Impor selesai: 1 tim baru terdaftar/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Selesai" }));
    expect(reloaded).toHaveBeenCalledTimes(1);
  });
});
