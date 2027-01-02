import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { pageSlice } from "@/lib/member-table";
import { AssignmentDetail } from "./assignment-detail";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { keysFor } from "./viewer.testing";

// Who has not submitted, a page at a time (#685), against a fake server that pages as `assignments.missing`, and the copy
// that reads the whole list from `assignments.missingContacts`.
const people = Array.from({ length: 30 }, (_, index) => ({ key: `m${index}`, name: `Member ${String(index + 1).padStart(2, "0")}`, email: `m${index + 1}@example.com`, campus: "IPB University", unclaimed: false }));
const results = new Map<string, unknown>();
function missing(args: { page: number; pageSize: number }) {
  const key = JSON.stringify(args);
  if (!results.has(key)) {
    const slice = pageSlice(people.length, args.page, args.pageSize);
    results.set(key, { active: 40, submitted: 10, total: people.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount, rows: people.slice(slice.start, slice.end) });
  }
  return results.get(key);
}
const task = {
  _id: "a1", _creationTime: 1, title: "Landing page", slug: "landing-page", description: "Langkah 1", dueAt: Date.parse("2026-11-20T23:59:00+07:00"),
  status: "published", revision: 3, createdBy: "me", createdAt: 1, updatedAt: 1, audience: ["member"], maxScore: 100,
};
const detail = { assignment: task, canManage: true, canReview: true, cohort: null, reviewers: [], flag: null, submission: null, files: [] };
const noSubmissions = { rows: [], total: 0, page: 1, pageSize: 25, pageCount: 1, counts: { all: 0, waiting: 0, reviewed: 0, revision: 0 }, submitted: 0, late: 0 };
const contacts = vi.fn(async () => people.map(({ name, email }) => ({ name, email })));
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: { page: number; pageSize: number } | "skip") => args === "skip" ? undefined
    : ({ "assignments:get": detail, "assignments:submissions": noSubmissions } as Record<string, unknown>)[getFunctionName(ref)] ?? (getFunctionName(ref) === "assignments:missing" ? missing(args) : undefined),
  useMutation: () => vi.fn(async () => null),
  useBackend: () => ({ query: (ref: FunctionReference<"query">) => getFunctionName(ref) === "assignments:missingContacts" ? contacts() : Promise.reject(new Error("tidak ada")) }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/dashboard/tugas/landing-page", useSearchParams: () => new URLSearchParams() }));
vi.mock("./rich-text-editor", async () => ({ RichTextEditor: (await import("./rich-text-editor.stub")).RichTextEditorStub }));

const viewer: DashboardViewer = { id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: "member", active: true, onboarded: true, permissions: keysFor("admin"), roles: ["Admin"], memberType: null, division: null, tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false };
const show = () => render(<ViewerContext.Provider value={viewer}><AssignmentDetail id="landing-page" /></ViewerContext.Provider>);
const list = () => screen.getByRole("region", { name: "Siapa yang belum" });
const names = () => [...list().querySelectorAll(".dash-missing-list > li strong")].map((name) => name.textContent);
const writeText = vi.fn(async (text: string) => { void text; });

beforeEach(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true }); });
afterEach(() => { cleanup(); results.clear(); writeText.mockReset(); contacts.mockClear(); });

describe("who has not submitted (#685)", () => {
  it("shows a page of names with the count and turns pages, and is accessible", async () => {
    const { container } = show();
    expect(within(list()).getByText("30 dari 40 member sasaran belum mengirim")).toBeTruthy();
    expect(names()).toHaveLength(25);
    expect(names()[0]).toBe("Member 01");
    expect(within(list()).getByText("m1@example.com · IPB University")).toBeTruthy();
    await userEvent.click(within(within(list()).getByRole("navigation", { name: "Halaman yang belum mengumpulkan" })).getByRole("button", { name: "Halaman 2" }));
    expect(names()).toEqual(["Member 26", "Member 27", "Member 28", "Member 29", "Member 30"]);
    // The page is the list's own, not the URL's, which the submissions above use.
    expect(window.location.search).toBe("");
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
  });

  it("copies everyone, not just the page, as name and email lines", async () => {
    show();
    await userEvent.click(within(list()).getByRole("button", { name: "Salin daftar nama dan email (30)" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const text = writeText.mock.calls[0][0];
    expect(text.split("\n")).toHaveLength(30);
    expect(text.split("\n")[29]).toBe("Member 30 — m30@example.com");
    expect(await within(list()).findByRole("button", { name: "Daftar tersalin" })).toBeTruthy();
  });

  it("shows the whole list to select by hand when the browser refuses to copy", async () => {
    writeText.mockRejectedValue(new Error("NotAllowedError"));
    show();
    await userEvent.click(within(list()).getByRole("button", { name: /Salin daftar nama dan email/ }));
    expect(await within(list()).findByRole("alert")).toHaveProperty("textContent", "Tidak bisa menyalin otomatis. Pilih dan salin daftar di bawah.");
    const manual = within(list()).getByRole("textbox", { name: "Daftar member yang belum mengumpulkan" }) as HTMLTextAreaElement;
    expect(manual.readOnly).toBe(true);
    expect(manual.value.split("\n")[0]).toBe("Member 01 — m1@example.com");
  });
});
