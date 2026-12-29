import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { matchesAssignment, type AssignmentListFilter, type MemberTaskTab } from "@/lib/assignment";
import { pageSlice } from "@/lib/member-table";
import { AssignmentsPage } from "./assignments";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { keysFor } from "./viewer.testing";

// Kelola tugas a page at a time (#685), against a fake server that pages, filters and counts as `assignments.staffList`.
type Task = { _id: string; slug: string; title: string; status: "draft" | "published" | "closed" };
const row = (task: Task) => ({
  ...task, summary: `Instruksi ${task.title}`, kind: "assignment", audience: ["member"], cohort: null, cohortRoles: undefined,
  dueAt: Date.parse("2026-12-20T23:59:00+07:00"), submissionCount: 2, solveCount: 0, lateCount: 0, reviewedCount: 1,
});
const named: Task[] = [
  { _id: "t1", slug: "landing-page", title: "Landing page komunitas", status: "published" },
  { _id: "t2", slug: "poster", title: "Desain poster acara", status: "closed" },
  { _id: "t3", slug: "riset-ux", title: "Wawancara pengguna", status: "draft" },
];
let tasks: Task[] = named;
// The same arguments give the same object, as the query cache does.
const results = new Map<string, unknown>();
function staffList(args: { search: string; status: AssignmentListFilter; page: number; pageSize: number }) {
  const key = JSON.stringify(args);
  if (!results.has(key)) {
    const found = tasks.filter((task) => matchesAssignment(task, args.search));
    const matching = found.filter((task) => args.status === "all" || task.status === args.status);
    const slice = pageSlice(matching.length, args.page, args.pageSize);
    const counts = Object.fromEntries((["all", "draft", "published", "closed"] as const).map((tab) => [tab, found.filter((task) => tab === "all" || task.status === tab).length]));
    results.set(key, { rows: matching.slice(slice.start, slice.end).map(row), total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount, counts });
  }
  return results.get(key);
}
// A member's tabs (#787): the server's page of open or closed tasks, in the order given, with both tabs' counts.
const asked: { status: MemberTaskTab; page: number; pageSize: number }[] = [];
function mine(args: (typeof asked)[number]) {
  asked.push(args);
  const key = `mine:${JSON.stringify(args)}`;
  if (!results.has(key)) {
    const tab = (status: MemberTaskTab) => tasks.filter((task) => task.status === status);
    const slice = pageSlice(tab(args.status).length, args.page, args.pageSize);
    results.set(key, {
      rows: tab(args.status).slice(slice.start, slice.end).map((task) => ({
        _id: task._id, slug: task.slug, title: task.title, summary: `Instruksi ${task.title}`, dueAt: Date.parse("2026-12-20T23:59:00+07:00"), status: task.status,
        kind: null, points: null, submittedAt: null, late: false, maxScore: 100, score: null, reviewedAt: null, stale: false, revisionRequestedAt: null,
      })),
      counts: { published: tab("published").length, closed: tab("closed").length }, total: tab(args.status).length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
    });
  }
  return results.get(key);
}
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: "skip" | Parameters<typeof staffList>[0] & Parameters<typeof mine>[0]) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref);
    return name === "assignments:staffList" ? staffList(args) : name === "assignments:mine" ? mine(args) : undefined;
  },
  useMutation: () => vi.fn(async () => null),
}));
// Next updates `useSearchParams` after pushState and replaceState; the fake does the same with an event.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));

const viewer: DashboardViewer = { id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: "member", active: true, onboarded: true, permissions: keysFor("admin"), roles: ["Admin"], memberType: null, division: null, tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false };
const show = (extra: Partial<DashboardViewer> = {}) => render(<ViewerContext.Provider value={{ ...viewer, ...extra }}><AssignmentsPage /></ViewerContext.Provider>);
const titles = () => screen.queryAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);
const tabs = () => screen.getByRole("group", { name: "Status tugas" });

beforeEach(() => {
  window.history.replaceState(null, "", "/dashboard/tugas");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); results.clear(); asked.length = 0; tasks = named; });

describe("Kelola tugas (#685)", () => {
  it("lists a page of tasks with each status's count, and is accessible", async () => {
    const { container } = show();
    expect(within(tabs()).getAllByRole("button").map((tab) => tab.textContent)).toEqual(["Semua 3", "Draft 1", "Dibuka 1", "Ditutup 1"]);
    expect(titles()).toEqual(["Landing page komunitas", "Desain poster acara", "Wawancara pengguna"]);
    expect(screen.getByText("Instruksi Landing page komunitas")).toBeTruthy();
    expect(screen.getAllByText("2 kiriman · 1 dinilai")).toHaveLength(3);
    expect(screen.getAllByRole("link", { name: /Kelola/ })).toHaveLength(3);
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
  });

  it("searches by title or slug and filters by status, keeping both in the URL", async () => {
    show();
    await userEvent.type(screen.getByRole("searchbox", { name: "Cari judul atau slug tugas" }), "riset");
    await waitFor(() => expect(window.location.search).toBe("?q=riset"));
    expect(titles()).toEqual(["Wawancara pengguna"]);
    expect(within(tabs()).getAllByRole("button").map((tab) => tab.textContent)).toEqual(["Semua 1", "Draft 1", "Dibuka 0", "Ditutup 0"]);
    await userEvent.click(within(tabs()).getByRole("button", { name: /Ditutup/ }));
    expect(window.location.search).toBe("?q=riset&status=closed");
    expect(screen.getByRole("heading", { name: "Tidak ada tugas yang cocok." })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Hapus pencarian dan filter" }));
    expect(window.location.search).toBe("");
    expect(titles()).toHaveLength(3);
  });

  it("opens on the tab in the URL, says when it is empty, and turns pages", async () => {
    tasks = [...named, ...Array.from({ length: 30 }, (_, index): Task => ({ _id: `n${index}`, slug: `tugas-${index + 1}`, title: `Tugas nomor ${index + 1}`, status: "published" }))];
    window.history.replaceState(null, "", "/dashboard/tugas?status=published");
    show();
    expect(within(tabs()).getByRole("button", { name: /Dibuka 31/ }).getAttribute("aria-pressed")).toBe("true");
    expect(titles()).toHaveLength(25);
    await userEvent.click(within(screen.getByRole("navigation", { name: "Halaman tugas" })).getByRole("button", { name: "Halaman 2" }));
    expect(window.location.search).toBe("?status=published&page=2");
    expect(titles()).toEqual(Array.from({ length: 6 }, (_, index) => `Tugas nomor ${index + 25}`));
    tasks = named.filter((task) => task.status !== "draft");
    results.clear();
    window.history.pushState(null, "", "/dashboard/tugas?status=draft");
    expect(await screen.findByRole("heading", { name: "Tidak ada draft." })).toBeTruthy();
  });

  it("starts with an invitation when there are no tasks, and offers Buat tugas only to managers", () => {
    tasks = [];
    const { unmount } = show();
    expect(screen.getByRole("heading", { name: "Belum ada tugas." })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Status tugas" })).toBeNull();
    expect(screen.getByRole("link", { name: /Buat tugas pertama/ })).toBeTruthy();
    unmount();
    tasks = named;
    results.clear();
    show({ permissions: ["assignments.review"] });
    expect(screen.queryByRole("link", { name: /Buat tugas/ })).toBeNull();
    expect(screen.getAllByRole("link", { name: /Nilai/ })).toHaveLength(3);
  });
});

describe("a member's Tugas (#787)", () => {
  const member = { role: "member" as const, permissions: [], roles: [], memberType: "member" as const };
  const memberTabs = () => screen.getByRole("group", { name: "Tugas yang ditampilkan" });

  it("asks for a page of open tasks with both tabs' counts, follows it back from a page past the end, and is accessible", async () => {
    tasks = [...Array.from({ length: 30 }, (_, index): Task => ({ _id: `o${index}`, slug: `tugas-${index + 1}`, title: `Tugas nomor ${index + 1}`, status: "published" })), named[1]];
    window.history.replaceState(null, "", "/dashboard/tugas?size=10&page=5");
    const { container } = show(member);
    expect(asked[0]).toEqual({ status: "published", page: 5, pageSize: 10 });
    await waitFor(() => expect(window.location.search).toBe("?page=3&size=10"));
    expect(within(memberTabs()).getAllByRole("button").map((tab) => tab.textContent)).toEqual(["Sedang dibuka 30", "Sudah ditutup 1"]);
    expect(titles()).toEqual(Array.from({ length: 10 }, (_, index) => `Tugas nomor ${index + 21}`));
    expect(screen.getAllByRole("link", { name: /Kerjakan/ })).toHaveLength(10);
    expect(screen.getByText(/^Menampilkan/).textContent).toBe("Menampilkan 21–30 dari 30 tugas");
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);

    // Every closed task can be reached from its own tab, which starts at its first page.
    await userEvent.click(within(memberTabs()).getByRole("button", { name: /^Sudah ditutup/ }));
    expect(window.location.search).toBe("?status=closed&size=10");
    expect(asked.at(-1)).toEqual({ status: "closed", page: 1, pageSize: 10 });
    expect(titles()).toEqual(["Desain poster acara"]);
    expect(screen.getByRole("link", { name: /Lihat kiriman/ })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Halaman tugas" })).toBeNull();
  });

  it("says when a tab has no tasks", async () => {
    tasks = [named[0]];
    window.history.replaceState(null, "", "/dashboard/tugas?status=closed");
    show(member);
    expect(screen.getByRole("heading", { name: "Belum ada tugas yang ditutup." })).toBeTruthy();
    expect(within(memberTabs()).getAllByRole("button").map((tab) => tab.textContent)).toEqual(["Sedang dibuka 1", "Sudah ditutup 0"]);
    await userEvent.click(within(memberTabs()).getByRole("button", { name: /^Sedang dibuka/ }));
    expect(titles()).toEqual(["Landing page komunitas"]);
  });
});
