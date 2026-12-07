import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { LeagueReviewList } from "./list";

// The season's teams for a document reviewer (#681), against a fake Convex and a URL kept in the test's window.
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/tech-league/dokumen",
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));

const hour = 3_600_000;
const documents = (counts: Partial<Record<"needed" | "accepted" | "waiting" | "again" | "missing", number>>) => ({ needed: 9, accepted: 0, waiting: 0, again: 0, missing: 0, ...counts });
const garuda = { _id: "t1", name: "Garuda Works", code: "K7M2Q9XA", trackName: "Software Development", members: 3, documents: documents({ accepted: 3, waiting: 5, missing: 1 }), waitingSince: Date.now() - 3 * hour - 5 * 60_000, lastUploadAt: null, paid: true, state: "waiting", accepted: false };
const rimba = { _id: "t2", name: "Rimba Kolektif", code: "R1MBA2XQ", trackName: "UI/UX Design", members: 2, documents: documents({ needed: 6, accepted: 6 }), waitingSince: null, lastUploadAt: null, paid: false, state: "accepted", accepted: false };
const counts = { waiting: 12, again: 3, missing: 40, accepted: 7, withdrawn: 1 };
type Args = { search: string; state: string; track: string; page: number; pageSize: number };
let answer: (args: Args) => object | undefined;
const asked: Args[] = [];
// Like the real hook, the same arguments give back the same result object.
const answers = new Map<string, object | undefined>();
vi.mock("../loaded-query", async (importOriginal) => ({
  ...await importOriginal<typeof import("../loaded-query")>(),
  useLoadedQuery: (_ref: unknown, args: Args | "skip") => {
    if (args === "skip") return undefined;
    asked.push(args);
    const key = JSON.stringify(args);
    if (!answers.has(key)) answers.set(key, answer(args));
    return answers.get(key);
  },
}));
let reviewer = true;
vi.mock("../viewer", () => ({ useDashboardViewer: () => ({ permissions: reviewer ? ["league.documents.review"] : [] }), can: (viewer: { permissions: string[] }, key: string) => viewer.permissions.includes(key) }));

const page = (rows: object[], extra: object = {}) => ({ rows, counts, all: 63, total: rows.length, page: 1, pageSize: 25, pageCount: 1, ...extra });

beforeEach(() => {
  answer = () => page([garuda, rimba]);
  window.history.replaceState(null, "", "/dashboard/tech-league/dokumen");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); asked.length = 0; answers.clear(); reviewer = true; sessionStorage.clear(); });

describe("the team list for document reviewers", () => {
  it("shows each team with where its documents stand, a count per tab, and a link to the team", async () => {
    const { container } = render(<LeagueReviewList />);
    expect(asked.at(-1)).toEqual({ search: "", state: "waiting", track: "all", page: 1, pageSize: 25 });
    const tabs = within(screen.getByRole("group", { name: "Keadaan dokumen tim" })).getAllByRole("button");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Perlu diperiksa 12", "Diminta ulang 3", "Belum lengkap 40", "Dokumen lengkap 7", "Semua tim 63"]);
    expect(tabs[0].getAttribute("aria-pressed")).toBe("true");
    const [first, second] = screen.getAllByRole("row").slice(1);
    expect(within(first).getByRole("link", { name: "Garuda Works" }).getAttribute("href")).toBe("/dashboard/tech-league/dokumen/K7M2Q9XA");
    expect(first.textContent).toContain("3 dari 9 diterima5 menunggu · 1 belum diunggah");
    expect(within(first).getByText("3 jam")).toBeTruthy();
    expect(second.textContent).toContain("Dokumen lengkap");
    expect(second.textContent).toContain("Belum bayar");
    expect(within(second).getByText("—")).toBeTruthy();
    const audit = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(audit.violations.map(({ id }) => id)).toEqual([]);
  });

  it("keeps the tab in the URL, asks the server for it, and remembers the list for the team page's way back", async () => {
    const user = userEvent.setup();
    render(<LeagueReviewList />);
    await user.click(screen.getByRole("button", { name: "Diminta ulang 3" }));
    expect(window.location.search).toBe("?state=again");
    expect(window.history.pushState).toHaveBeenCalledTimes(1);
    expect(asked.at(-1)).toMatchObject({ state: "again", page: 1 });
    await waitFor(() => expect(sessionStorage.getItem("dashboard:dokumen:list")).toBe("?state=again"));
  });

  it("says when a search finds no team, and clears it", async () => {
    window.history.replaceState(null, "", "/dashboard/tech-league/dokumen?q=zzz&track=uiux");
    answer = (args) => args.search ? page([]) : page([garuda, rimba]);
    const user = userEvent.setup();
    render(<LeagueReviewList />);
    expect(asked.at(-1)).toMatchObject({ search: "zzz", track: "uiux" });
    expect(screen.getByRole("heading", { name: "Tidak ada tim yang cocok." })).toBeTruthy();
    expect(screen.getByText(/Tidak ada tim, kode, atau anggota yang cocok dengan “zzz” di tab “Perlu diperiksa”\./)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Hapus pencarian dan filter" }));
    expect(window.location.search).toBe("");
    expect(screen.getAllByRole("row")).toHaveLength(3);
  });

  it("says why a tab is empty when nothing hides a team, and is for reviewers only", () => {
    answer = () => page([], { counts: { ...counts, waiting: 0 } });
    render(<LeagueReviewList />);
    expect(screen.getByRole("heading", { name: "Tidak ada tim yang menunggu pemeriksaan." })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hapus pencarian dan filter" })).toBeNull();
    cleanup();
    reviewer = false;
    asked.length = 0;
    answers.clear();
    render(<LeagueReviewList />);
    expect(screen.getByRole("heading", { name: "Belum ada akses ke halaman ini." })).toBeTruthy();
    expect(asked).toEqual([]);
  });
});
