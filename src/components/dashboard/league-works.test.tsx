import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { apiError } from "@/lib/backend/api-error.stub";
import { matchesSearch, pageOf } from "@/lib/list-params";
import { LeagueWorks } from "./league-works";

// What teams handed in, for staff (#180), against a fake backend.
const at = (iso: string) => Date.parse(iso);
const file = (field: string, name: string) => ({ field, uploadId: `u-${field}`, name, size: 2 * 1024 * 1024, type: "application/pdf", sha256: "ab".repeat(32), uploadedAt: 1 });
const works = {
  links: [{ field: "repositori", url: "https://github.com/tim/proyek" }, { field: "aplikasi", url: "https://tim.example.com" }, { field: "video", url: "https://youtu.be/abc" }],
  files: [file("proposal", "proposal.pdf"), file("poster", "poster.png"), file("orisinalitas", "surat.pdf")],
};
const earlier = { version: 1, receipt: "KRAAAAAAAAAA", submittedAt: at("2027-01-02T10:00:00+07:00"), submittedBy: "Rania Putri", draftRevision: 0, links: works.links, files: [file("proposal", "proposal-lama.pdf"), ...works.files.slice(1)] };
const handed = {
  _id: "t1", name: "Tim Hujan", code: "ABC234", track: "software", trackName: "Software Development",
  final: { version: 2, receipt: "KR23456789AB", submittedAt: at("2027-01-04T21:30:00+07:00"), submittedBy: "Rania Putri", draftRevision: 0, ...works }, history: [earlier],
};
const once = {
  _id: "t2", name: "Tim Pelangi", code: "XYZ789", track: "software", trackName: "Software Development",
  final: { ...earlier, receipt: "KRCCCCCCCCCC", submittedAt: at("2026-12-22T09:00:00+07:00"), submittedBy: "Dimas Pratama" }, history: [],
};
type Team = Omit<typeof once, "history"> & { history: (typeof earlier)[] };
let rows: Team[] = [];
// The server's page (#787) for the arguments: found by name or code and track, latest first as given. Each set of
// arguments gives the same object, as the query cache does, so the kept result settles.
const pages = new Map<string, unknown>();
const asked: { search: string; track: string; page: number; pageSize: number }[] = [];
function staffSubmissions(args: (typeof asked)[number]) {
  asked.push(args);
  const key = JSON.stringify(args);
  if (!pages.has(key)) {
    const shown = pageOf(rows.filter((row) => (args.track === "all" || row.track === args.track) && matchesSearch(args.search, row.name, row.code)), args.page, args.pageSize);
    pages.set(key, { rows: shown.rows, all: rows.length, total: shown.total, page: shown.page, pageSize: shown.pageSize, pageCount: shown.pageCount });
  }
  return pages.get(key);
}
const download = vi.fn<(args: { uploadId: string }) => Promise<string>>(async () => { throw apiError({ code: "NOT_FOUND", message: "Berkas tidak ditemukan." }); });
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: (typeof asked)[number]) => getFunctionName(ref) === "leagueSubmissions:staffSubmissions" ? staffSubmissions(args) : undefined,
  useAction: () => download,
}));
// The page's lists load once (#471); here they read the same fake as `useQuery`, and `reloaded` records each reload.
const { reloaded } = vi.hoisted(() => ({ reloaded: vi.fn() }));
vi.mock("./loaded-query", async (importOriginal) => {
  const { useQuery } = await import("@/lib/backend/hooks");
  return { ...await importOriginal<typeof import("./loaded-query")>(), useLoadedQuery: useQuery, useReloadLoaded: () => reloaded };
});

// Next updates `useSearchParams` after pushState and replaceState; the fake does the same with an event.
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));
const open = (url: string) => window.history.replaceState(null, "", url);
beforeEach(() => {
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
beforeEach(() => open("/dashboard/tech-league?tab=karya"));
afterEach(() => { cleanup(); vi.restoreAllMocks(); reloaded.mockClear(); download.mockClear(); pages.clear(); asked.length = 0; });

const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

describe("Tech League works for staff", () => {
  it("lists each team's current submission and when, and keeps the earlier saves behind Riwayat", async () => {
    rows = [handed, once];
    const { container } = render(<LeagueWorks />);
    expect(screen.getByText(/^2 tim sudah mengumpulkan\./)).toBeTruthy();
    const [first, second, ...rest] = [...container.querySelectorAll<HTMLElement>(".dash-league-works > li")];
    expect(rest).toEqual([]);
    expect(first.querySelector("summary")!.textContent).toBe("Tim Hujan ABC234 Software DevelopmentTerkumpul, diubah 1 kali4 Jan 2027, 21.30 WIB");
    expect(second.querySelector("summary")!.textContent).toBe("Tim Pelangi XYZ789 Software DevelopmentTerkumpul22 Des 2026, 09.00 WIB");
    await userEvent.click(first.querySelector("summary")!);
    expect(first.textContent).toContain("Terakhir diubah 4 Jan 2027, 21.30 WIB oleh Rania Putri. Nomor tanda terima KR23456789AB. Diubah 1 kali sejak pertama dikumpulkan.");
    expect(within(first).getAllByRole("link", { name: "https://github.com/tim/proyek" })[0].getAttribute("href")).toBe("https://github.com/tim/proyek");
    expect(first.textContent).toContain(`proposal.pdf · 2 MB`);
    expect(first.textContent).toContain(`SHA-256 ${"ab".repeat(32)}`);
    expect(first.textContent).not.toMatch(/[Vv]ersi|[Dd]raf/);
    // The history is closed until staff open it.
    const history = first.querySelector("details details") as HTMLDetailsElement;
    expect(history.open).toBe(false);
    expect(history.querySelector("summary")!.textContent).toBe("Riwayat (1 simpanan sebelumnya)");
    await userEvent.click(history.querySelector("summary")!);
    expect(history.textContent).toContain("2 Jan 2027, 10.00 WIB oleh Rania Putri. Nomor tanda terima KRAAAAAAAAAA.");
    expect(history.textContent).toContain("proposal-lama.pdf");
    await userEvent.click(second.querySelector("summary")!);
    expect(second.textContent).toContain("Dikumpulkan 22 Des 2026, 09.00 WIB oleh Dimas Pratama. Nomor tanda terima KRCCCCCCCCCC. Belum pernah diubah.");
    expect(second.querySelector("details details")).toBeNull();
    expect((await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it("asks the server for a download address per file, and says when it fails", async () => {
    rows = [handed];
    render(<LeagueWorks />);
    await userEvent.click(screen.getByText("Tim Hujan"));
    await userEvent.click(screen.getAllByRole("button", { name: "Unduh Poster karya" })[0]);
    expect(download).toHaveBeenCalledWith({ uploadId: "u-poster" });
    expect((await screen.findByRole("alert")).textContent).toBe("Berkas tidak ditemukan.");
  });

  it("says so while no team has saved anything", () => {
    rows = [];
    render(<LeagueWorks />);
    expect(screen.getByRole("heading", { name: "Belum ada karya." })).toBeTruthy();
  });

  it("finds a team by name or code and by category in the URL, keeping the Karya tab, and clears both when nothing matches (#685)", async () => {
    rows = [handed, once, { ...once, _id: "t3", name: "Tim Senja", code: "UIX123", track: "uiux", trackName: "UI/UX Design" }];
    render(<LeagueWorks />);
    const names = () => [...document.querySelectorAll(".dash-league-works > li strong")].map((name) => name.textContent);
    fireEvent.change(screen.getByRole("searchbox", { name: "Cari nama tim atau kode" }), { target: { value: "xyz7" } });
    await waitFor(() => expect(window.location.search).toBe("?q=xyz7&tab=karya"));
    expect(names()).toEqual(["Tim Pelangi"]);
    expect(asked.at(-1)).toEqual({ search: "xyz7", track: "all", page: 1, pageSize: 25 });
    cleanup();

    open("/dashboard/tech-league?tab=karya&track=uiux");
    render(<LeagueWorks />);
    expect(names()).toEqual(["Tim Senja"]);
    expect(asked.at(-1)).toEqual({ search: "", track: "uiux", page: 1, pageSize: 25 });
    expect(screen.getByText(/^3 tim sudah mengumpulkan\./)).toBeTruthy();
    expect(screen.getByText("UI/UX Design", { selector: ".select-value, .select-value *" })).toBeTruthy();
    cleanup();

    open("/dashboard/tech-league?tab=karya&track=uiux&q=hujan");
    const empty = render(<LeagueWorks />);
    expect(screen.getByRole("heading", { name: "Tidak ada karya yang cocok." }).parentElement!.textContent).toContain("Tidak ada nama tim atau kode yang cocok dengan “hujan” di UI/UX Design.");
    await accessible(empty.container);
    fireEvent.click(screen.getByRole("button", { name: "Hapus pencarian dan filter" }));
    expect(window.location.search).toBe("?tab=karya");
    expect(names()).toEqual(["Tim Hujan", "Tim Pelangi", "Tim Senja"]);
  });

  it("asks the server for one page at a time, and follows it back from a page past the end (#787)", () => {
    rows = Array.from({ length: 30 }, (_, index) => ({ ...once, _id: `t${index}`, name: `Tim ${index + 1}`, code: `KODE${index}` }));
    open("/dashboard/tech-league?tab=karya&page=9");
    const { container } = render(<LeagueWorks />);
    expect(asked[0]).toEqual({ search: "", track: "all", page: 9, pageSize: 25 });
    expect(window.location.search).toBe("?tab=karya&page=2");
    expect(container.querySelectorAll(".dash-league-works > li")).toHaveLength(5);
    expect(screen.getByRole("status", { name: "" }).textContent).toBe("Menampilkan 26–30 dari 30 tim");
    fireEvent.click(screen.getByRole("button", { name: "Halaman 1" }));
    expect(window.location.search).toBe("?tab=karya");
    expect(container.querySelectorAll(".dash-league-works > li")).toHaveLength(25);
  });
});
