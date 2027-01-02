import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { submissionFilters, submissionState, type SubmissionFilter } from "@/lib/assignment";
import { pageSlice } from "@/lib/member-table";
import { AssignmentDetail } from "./assignment-detail";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { keysFor } from "./viewer.testing";

// A task's submissions a page at a time (#685), against a fake server that pages, filters and counts as `assignments.submissions`.
type Sent = { _id: string; name: string; submittedAt: number; reviewedAt: number | null; revisionRequestedAt: number | null; late: boolean };
const day = 86400000;
const start = Date.parse("2026-11-11T10:00:00+07:00");
const named: Sent[] = [
  { _id: "s1", name: "Rania Putri", submittedAt: start + 3 * day, reviewedAt: null, revisionRequestedAt: null, late: true },
  { _id: "s2", name: "Bima Saputra", submittedAt: start + 2 * day, reviewedAt: start + 4 * day, revisionRequestedAt: null, late: false },
  { _id: "s3", name: "Sari Lestari", submittedAt: start + day, reviewedAt: start + 4 * day, revisionRequestedAt: start + 4 * day, late: false },
];
let sent: Sent[] = named;
const row = (item: Sent) => ({
  ...item, email: `${item._id}@example.com`, campus: "IPB University", revision: 1, answer: `Jawaban ${item.name}`, answerDoc: null, files: [],
  score: item.reviewedAt ? 80 : null, breakdown: null, feedback: item.reviewedAt ? "Rapi." : null, feedbackDoc: null, reviewerName: item.reviewedAt ? "Aldi" : null,
  stale: false,
});
// The same arguments give the same object, as the query cache does.
const results = new Map<string, unknown>();
function submissions(args: { search: string; review: SubmissionFilter; page: number; pageSize: number }) {
  const key = JSON.stringify(args);
  if (!results.has(key)) {
    const found = sent.filter((item) => item.name.toLowerCase().includes(args.search.trim().toLowerCase()));
    const matching = found.filter((item) => args.review === "all" || submissionState(item) === args.review);
    const slice = pageSlice(matching.length, args.page, args.pageSize);
    const counts = Object.fromEntries(submissionFilters.map((tab) => [tab, found.filter((item) => tab === "all" || submissionState(item) === tab).length]));
    results.set(key, { rows: matching.slice(slice.start, slice.end).map(row), total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount, counts, submitted: sent.length, late: sent.filter((item) => item.late).length });
  }
  return results.get(key);
}
const task = {
  _id: "a1", _creationTime: 1, title: "Landing page", slug: "landing-page", description: "Langkah 1", dueAt: start + 2 * day,
  status: "published", revision: 3, createdBy: "me", createdAt: 1, updatedAt: 1, audience: ["member"], maxScore: 100,
};
const detail = { assignment: task, canManage: true, canReview: true, cohort: null, reviewers: [], flag: null, submission: null, files: [] };
// A saved review moves the submission on the server; the fake then wakes the list, as the refresh after a write does.
const review = vi.fn(async ({ submissionId }: { submissionId: string }) => {
  sent = sent.map((item) => item._id === submissionId ? { ...item, reviewedAt: start + 5 * day } : item);
  results.clear();
  window.dispatchEvent(new Event("test:url"));
  return null;
});
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: Parameters<typeof submissions>[0] | "skip") => args === "skip" ? undefined
    : getFunctionName(ref) === "assignments:get" ? detail : getFunctionName(ref) === "assignments:submissions" ? submissions(args) : undefined,
  useMutation: (ref: FunctionReference<"mutation">) => getFunctionName(ref) === "assignments:review" ? review : vi.fn(async () => null),
  useBackend: () => ({}),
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
vi.mock("./rich-text-editor", async () => ({ RichTextEditor: (await import("./rich-text-editor.stub")).RichTextEditorStub }));

const viewer: DashboardViewer = { id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: "member", active: true, onboarded: true, permissions: keysFor("admin"), roles: ["Admin"], memberType: null, division: null, tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false };
const show = () => render(<ViewerContext.Provider value={viewer}><AssignmentDetail id="landing-page" /></ViewerContext.Provider>);
const list = () => screen.getByRole("region", { name: "Kiriman" });
const names = () => within(list()).queryAllByRole("form").map((form) => form.getAttribute("aria-label")?.replace("Penilaian untuk ", ""));
const tabs = () => screen.getByRole("group", { name: "Status penilaian" });

beforeEach(() => {
  window.history.replaceState(null, "", "/dashboard/tugas/landing-page");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); review.mockClear(); results.clear(); sent = named; });

describe("a task's submissions (#685)", () => {
  it("lists a page of submissions with each review state's count, and is accessible", async () => {
    const { container } = show();
    expect(within(list()).getByText("3 kiriman · 1 terlambat")).toBeTruthy();
    expect(within(tabs()).getAllByRole("button").map((tab) => tab.textContent)).toEqual(["Semua 3", "Belum dinilai 1", "Dinilai 1", "Revisi diminta 1"]);
    expect(names()).toEqual(["Rania Putri", "Bima Saputra", "Sari Lestari"]);
    expect(within(list()).queryByRole("navigation", { name: "Halaman kiriman" })).toBeNull();
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
  });

  it("searches by name and filters by review state, keeping both in the URL", async () => {
    show();
    await userEvent.type(screen.getByRole("searchbox", { name: "Cari nama member" }), "sari");
    await waitFor(() => expect(window.location.search).toBe("?q=sari"));
    expect(names()).toEqual(["Sari Lestari"]);
    expect(within(tabs()).getAllByRole("button").map((tab) => tab.textContent)).toEqual(["Semua 1", "Belum dinilai 0", "Dinilai 0", "Revisi diminta 1"]);
    await userEvent.click(within(tabs()).getByRole("button", { name: /Dinilai 0/ }));
    expect(window.location.search).toBe("?q=sari&review=reviewed");
    expect(screen.getByRole("heading", { name: "Tidak ada kiriman yang cocok." })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Hapus pencarian dan filter" }));
    expect(window.location.search).toBe("");
    expect(names()).toHaveLength(3);
  });

  it("opens on the tab in the URL, turns pages, and says when a tab is empty", async () => {
    sent = [...named, ...Array.from({ length: 30 }, (_, index): Sent => ({ _id: `n${index}`, name: `Member ${index + 1}`, submittedAt: start - index * 60000, reviewedAt: null, revisionRequestedAt: null, late: false }))];
    window.history.replaceState(null, "", "/dashboard/tugas/landing-page?review=waiting");
    show();
    expect(within(tabs()).getByRole("button", { name: /Belum dinilai 31/ }).getAttribute("aria-pressed")).toBe("true");
    expect(names()).toHaveLength(25);
    await userEvent.click(within(screen.getByRole("navigation", { name: "Halaman kiriman" })).getByRole("button", { name: "Halaman 2" }));
    expect(window.location.search).toBe("?review=waiting&page=2");
    expect(names()).toEqual(Array.from({ length: 6 }, (_, index) => `Member ${index + 25}`));
    sent = named.filter((item) => submissionState(item) !== "waiting");
    results.clear();
    window.history.pushState(null, "", "/dashboard/tugas/landing-page?review=waiting");
    expect(await screen.findByRole("heading", { name: "Semua kiriman sudah dinilai." })).toBeTruthy();
  });

  it("confirms a review that moves a submission out of the open tab, and returns focus to the list", async () => {
    window.history.replaceState(null, "", "/dashboard/tugas/landing-page?review=waiting");
    show();
    expect(names()).toEqual(["Rania Putri"]);
    await userEvent.type(screen.getByRole("spinbutton", { name: /Nilai/ }), "90");
    await userEvent.click(screen.getByRole("button", { name: "Simpan penilaian" }));
    expect(review).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Rania Putri: Penilaian tersimpan. Member bisa melihatnya sekarang. Kiriman ini tidak lagi di tab “Belum dinilai”.")).toBeTruthy();
    expect(names()).toEqual([]);
    expect(screen.getByRole("heading", { name: "Semua kiriman sudah dinilai." })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Kiriman", level: 2 }));
    expect(within(tabs()).getByRole("button", { name: /Dinilai 2/ })).toBeTruthy();
  });

  it("keeps a submission's own confirmation when it stays in the open tab", async () => {
    show();
    const form = () => screen.getByRole("form", { name: "Penilaian untuk Rania Putri" });
    await userEvent.type(within(form()).getByRole("spinbutton", { name: /Nilai/ }), "90");
    await userEvent.click(within(form()).getByRole("button", { name: "Simpan penilaian" }));
    expect(await within(form()).findByText("Penilaian tersimpan. Member bisa melihatnya sekarang.")).toBeTruthy();
    expect(screen.queryByText(/tidak lagi di tab/)).toBeNull();
  });
});
