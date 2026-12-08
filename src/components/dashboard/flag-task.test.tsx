import { afterEach, describe, expect, it, vi } from "vitest";
import { useEffect, useReducer } from "react";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { pageSlice } from "@/lib/member-table";
import { EditAssignmentPage, NewAssignmentPage } from "./assignments";
import { AssignmentDetail } from "./assignment-detail";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { MemberFlag, type Challenge, type SubmitFlag } from "./flag-task";
import { keysFor } from "./viewer.testing";

// Flag tasks (#240), and turning the deadline off for either kind (#276), in Kelola tugas against a fake Convex.
const task = {
  _id: "a1", _creationTime: 1, title: "Join Discord", slug: "join-discord", description: "Flag-nya ada di #pengumuman.", dueAt: Date.parse("2026-11-20T23:59:00+07:00"),
  status: "published", revision: 3, createdBy: "me", createdAt: 1, updatedAt: 1, audience: ["member"], kind: "flag", maxPoints: 100, minPoints: 20, decrement: 10,
};
const staffDetail = { assignment: task, canManage: true, canReview: true, cohort: null, reviewers: [], flag: "GDGOC{join-discord}", submission: null, files: [] };
let detail: object = staffDetail;
const solved = [
  { order: 1, name: "Rania Putri", inactive: false, solvedAt: Date.parse("2026-11-11T10:42:00+07:00"), points: 100, wrong: 2 },
  { order: 2, name: "Bima Sakti", inactive: true, solvedAt: Date.parse("2026-11-11T11:05:00+07:00"), points: 90, wrong: 0 },
];
// The staff solves a page at a time, searched by name; the same arguments give the same object, as Convex's cache does.
const results = new Map<string, unknown>();
function solves(args: Record<string, unknown>) {
  const key = JSON.stringify(args);
  if (!results.has(key)) {
    const matching = solved.filter((row) => row.name.toLowerCase().includes(String(args.search).toLowerCase()));
    const slice = pageSlice(matching.length, Number(args.page), Number(args.pageSize));
    results.set(key, { rows: matching.slice(slice.start, slice.end), total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount, solved: solved.length, wrong: 9, wrongMembers: 4 });
  }
  return results.get(key);
}
const create = vi.fn(async () => "a2");
const update = vi.fn(async () => "join-discord");
vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">, args: Record<string, unknown> | "skip") => args === "skip" ? undefined
    : getFunctionName(ref) === "flags:solves" ? solves(args) : ({ "assignments:get": detail, "assignments:slugPreview": "join-discord" } as Record<string, unknown>)[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => ({ "assignments:create": create, "assignments:update": update } as Record<string, unknown>)[getFunctionName(ref)] ?? vi.fn(async () => null),
  usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: vi.fn() }),
  useConvex: () => ({}),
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
const show = (page: React.ReactNode) => render(<ViewerContext.Provider value={viewer}>{page}</ViewerContext.Provider>);
const field = (name: RegExp | string) => screen.getByRole("spinbutton", { name }) as HTMLInputElement;

afterEach(() => { cleanup(); create.mockClear(); update.mockClear(); vi.useRealTimers(); vi.restoreAllMocks(); results.clear(); detail = staffDetail; window.history.replaceState(null, "", "/"); });
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id }) => id)).toEqual([]);
};

describe("flag tasks in Kelola tugas", () => {
  it("swaps the score and rubric for a flag and its points, with a live preview", async () => {
    const { container } = show(<NewAssignmentPage />);
    expect(screen.queryByRole("textbox", { name: "Flag" })).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "Flag, dinilai otomatis" }));
    expect(screen.queryByRole("spinbutton", { name: /Nilai maksimal/ })).toBeNull();
    expect(screen.queryByRole("group", { name: /Rubrik/ })).toBeNull();
    expect(screen.getByText("Solver ke-1: 100, ke-2: 90, ke-5: 60, minimum 20 mulai solver ke-9.")).toBeTruthy();
    await userEvent.clear(field("Turun per solve"));
    await userEvent.type(field("Turun per solve"), "40");
    expect(screen.getByText("Solver ke-1: 100, ke-2: 60, minimum 20 mulai solver ke-3.")).toBeTruthy();
    await userEvent.clear(field("Poin minimal"));
    expect(screen.queryByText(/^Solver ke-1:/)).toBeNull();
    await accessible(container);
  });

  it("checks the flag and points before saving, then sends them trimmed", async () => {
    show(<NewAssignmentPage />);
    await userEvent.click(screen.getByRole("radio", { name: "Flag, dinilai otomatis" }));
    await userEvent.type(screen.getByRole("textbox", { name: /Judul tugas/ }), "Join Discord");
    await userEvent.type(screen.getByRole("textbox", { name: /Instruksi/ }), "Cari flag-nya di Discord.");
    await userEvent.clear(field("Poin minimal"));
    await userEvent.type(field("Poin minimal"), "150");
    await userEvent.click(screen.getByRole("button", { name: "Buka untuk sasaran" }));
    expect(create).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Flag" }));
    expect(screen.getByText(/tidak boleh melebihi/)).toBeTruthy();
    await userEvent.type(screen.getByRole("textbox", { name: "Flag" }), "  GDGOC{{join-discord} "); // "{{" types a literal brace
    await userEvent.clear(field("Poin minimal"));
    await userEvent.type(field("Poin minimal"), "20");
    await userEvent.click(screen.getByRole("button", { name: "Buka untuk sasaran" }));
    expect(create).toHaveBeenCalledWith({ values: expect.objectContaining({ title: "Join Discord", flag: { flag: "GDGOC{join-discord}", maxPoints: "100", minPoints: "20", decrement: "10" } }), publish: true });
  });

  it("edits a flag task without the kind switch, starting from its flag and points", async () => {
    show(<EditAssignmentPage id="join-discord" />);
    expect(screen.queryByRole("radio", { name: "Flag, dinilai otomatis" })).toBeNull();
    expect((screen.getByRole("textbox", { name: "Flag" }) as HTMLInputElement).value).toBe("GDGOC{join-discord}");
    await userEvent.clear(field("Poin maksimal"));
    await userEvent.type(field("Poin maksimal"), "200");
    await userEvent.click(screen.getByRole("button", { name: "Simpan perubahan" }));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ id: "a1", revision: 3, values: expect.objectContaining({ flag: { flag: "GDGOC{join-discord}", maxPoints: "200", minPoints: "20", decrement: "10" } }) }));
  });

  it("shows staff the flag and points instead of submissions and reviewers", () => {
    show(<AssignmentDetail id="join-discord" />);
    const summary = screen.getByRole("region", { name: "Flag dan poin" });
    expect(summary.textContent).toContain("GDGOC{join-discord}");
    for (const name of ["Penilai tugas ini", "Kiriman", "Siapa yang belum"]) expect(screen.queryByRole("heading", { name })).toBeNull();
    const list = screen.getByRole("region", { name: "Yang sudah memecahkan" });
    expect(list.textContent).toContain("2 solve · 9 flag salah dari 4 member");
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((row) => row.querySelector(".dash-board-why")?.textContent)).toEqual(["First blood · 2 flag salah sebelumnya", "Tanpa flag salah"]);
    expect(rows.map((row) => row.textContent?.includes("Nonaktif"))).toEqual([false, true]);
  });

  it("searches the solves by name, keeping the search in the URL and each solve's place (#685)", async () => {
    window.history.replaceState(null, "", "/dashboard/tugas/join-discord");
    for (const method of ["pushState", "replaceState"] as const) {
      const original = window.history[method].bind(window.history);
      vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
    }
    show(<AssignmentDetail id="join-discord" />);
    const list = screen.getByRole("region", { name: "Yang sudah memecahkan" });
    await userEvent.type(within(list).getByRole("searchbox", { name: "Cari nama yang memecahkan" }), "bima");
    await waitFor(() => expect(window.location.search).toBe("?q=bima"));
    expect(within(list).getAllByRole("row").slice(1).map((row) => row.querySelector(".dash-rank")?.textContent)).toEqual(["2"]);
    // The counts stay the task's, whatever the search.
    expect(list.textContent).toContain("2 solve · 9 flag salah dari 4 member");
    await userEvent.clear(within(list).getByRole("searchbox", { name: "Cari nama yang memecahkan" }));
    await userEvent.type(within(list).getByRole("searchbox", { name: "Cari nama yang memecahkan" }), "zaki");
    expect(await within(list).findByText("Tidak ada yang cocok.")).toBeTruthy();
    await userEvent.click(within(list).getByRole("button", { name: "Hapus pencarian" }));
    expect(window.location.search).toBe("");
  });
});

describe("a task without a deadline (#276)", () => {
  const undated = { ...task, dueAt: undefined };
  const due = () => screen.getByLabelText(/Tenggat \(WIB\)/) as HTMLInputElement;
  const noDue = () => screen.getByRole("checkbox", { name: "Tanpa tenggat" }) as HTMLInputElement;
  const sent = (mock: typeof create | typeof update) => (mock.mock.calls[0] as unknown as [{ values: Record<string, unknown> }])[0].values;

  it("keeps the deadline on by default, and turning it off keeps the date for turning it back on", async () => {
    show(<NewAssignmentPage />);
    expect(noDue().checked).toBe(false);
    const date = due().value;
    expect(date).toMatch(/T23:59$/);
    await userEvent.type(screen.getByRole("textbox", { name: /Judul tugas/ }), "Refleksi bebas");
    await userEvent.type(screen.getByRole("textbox", { name: /Instruksi/ }), "Tulis kapan saja.");
    await userEvent.click(noDue());
    expect(due().disabled).toBe(true);
    await userEvent.click(noDue());
    expect(due().disabled).toBe(false);
    expect(due().value).toBe(date);
    // With the deadline on, a date is required again; turning it off clears that error.
    await userEvent.clear(due());
    await userEvent.click(screen.getByRole("button", { name: "Buka untuk sasaran" }));
    expect(create).not.toHaveBeenCalled();
    expect(screen.getByText("Pilih tanggal dan jam tenggat.")).toBeTruthy();
    await userEvent.click(noDue());
    expect(screen.queryByText("Pilih tanggal dan jam tenggat.")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Buka untuk sasaran" }));
    expect(sent(create)).toMatchObject({ title: "Refleksi bebas", noDue: true });
  });

  it("saves a flag task without a deadline", async () => {
    show(<NewAssignmentPage />);
    await userEvent.click(screen.getByRole("radio", { name: "Flag, dinilai otomatis" }));
    await userEvent.type(screen.getByRole("textbox", { name: /Judul tugas/ }), "Join Discord");
    await userEvent.type(screen.getByRole("textbox", { name: /Instruksi/ }), "Cari flag-nya di Discord.");
    await userEvent.type(screen.getByRole("textbox", { name: "Flag" }), "GDGOC{{join-discord}");
    await userEvent.click(noDue());
    expect(screen.getByText("Flag diterima sampai tugas ini ditutup.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Buka untuk sasaran" }));
    expect(sent(create)).toMatchObject({ noDue: true, flag: { flag: "GDGOC{join-discord}", maxPoints: "100", minPoints: "20", decrement: "10" } });
  });

  it("opens an undated task with the box ticked, and unticking it saves a deadline", async () => {
    detail = { ...staffDetail, assignment: undated };
    show(<EditAssignmentPage id="join-discord" />);
    expect(noDue().checked).toBe(true);
    expect(due().disabled).toBe(true);
    expect(due().value).toMatch(/T23:59$/);
    await userEvent.click(noDue());
    await userEvent.click(screen.getByRole("button", { name: "Simpan perubahan" }));
    expect(sent(update)).toMatchObject({ dueAt: due().value });
    expect(sent(update)).not.toHaveProperty("noDue");
  });

  it("turns a dated task's deadline off on edit", async () => {
    show(<EditAssignmentPage id="join-discord" />);
    expect(noDue().checked).toBe(false);
    expect(due().value).toBe("2026-11-20T23:59");
    await userEvent.click(noDue());
    await userEvent.click(screen.getByRole("button", { name: "Simpan perubahan" }));
    expect(sent(update)).toMatchObject({ noDue: true });
  });

  const challenge: Challenge = { maxPoints: 100, minPoints: 20, decrement: 10, pointsNow: 100, solves: 0, firstBlood: null, mine: null, nextTryAt: null };

  it("tells staff it takes flags until it is closed, and still takes a member's flag long after", () => {
    vi.useFakeTimers({ now: Date.parse("2027-03-01T10:00:00+07:00") });
    detail = { ...staffDetail, assignment: undated };
    show(<AssignmentDetail id="join-discord" />);
    expect(screen.getByText("Member dari sasaran bisa mengirim flag sampai tugas ini ditutup.")).toBeTruthy();
    expect(screen.getByText("Tanpa tenggat")).toBeTruthy();
    cleanup();
    detail = { ...staffDetail, assignment: undated, canManage: false, canReview: false, flag: null, challenge };
    show(<AssignmentDetail id="join-discord" />);
    expect(screen.getByRole("button", { name: "Kirim flag" })).toBeTruthy();
    expect(screen.queryByText("Tenggatnya sudah lewat.")).toBeNull();
  });
});

describe("a flag task for members", () => {
  const fresh: Challenge = { maxPoints: 100, minPoints: 20, decrement: 10, pointsNow: 100, solves: 0, firstBlood: null, mine: null, nextTryAt: null };
  const member = (challenge: Challenge, onSubmit: SubmitFlag = vi.fn(), open = true) => render(<MemberFlag challenge={challenge} open={open} closedText="Tenggatnya sudah lewat." onSubmit={onSubmit} />);
  const stat = (name: string) => screen.getByText(name).parentElement!.textContent;

  it("shows the next solver's points, the solves and first blood, and keeps a wrong flag to fix", async () => {
    const onSubmit = vi.fn<SubmitFlag>(async () => ({ ok: false as const, code: "WRONG" as const, message: "Flag belum tepat.", triesLeft: 4 }));
    const { container } = member(fresh, onSubmit);
    expect(stat("Poin sekarang")).toBe("Poin sekarang100Untuk solver ke-1.");
    expect(stat("First blood")).toBe("First blood—Belum ada. Jadilah yang pertama.");
    await userEvent.click(screen.getByRole("button", { name: "Kirim flag" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeTruthy();
    await userEvent.type(screen.getByRole("textbox", { name: "Flag" }), "GDGOC{{tebak}");
    await userEvent.click(screen.getByRole("button", { name: "Kirim flag" }));
    expect(onSubmit).toHaveBeenCalledWith("GDGOC{tebak}");
    expect(screen.getByRole("alert").textContent).toBe("Flag belum tepat. Sisa 4 percobaan sebelum harus menunggu.");
    expect((screen.getByRole("textbox", { name: "Flag" }) as HTMLInputElement).value).toBe("GDGOC{tebak}");
    await accessible(container);
  });

  it("holds the form while the member is out of tries, then opens it on time", () => {
    vi.useFakeTimers({ now: Date.parse("2026-11-11T10:00:00+07:00") });
    member({ ...fresh, pointsNow: 90, solves: 1, firstBlood: { name: "Rania P.", you: false }, nextTryAt: Date.now() + 30000 });
    expect(stat("First blood")).toBe("First bloodRania P.Solver pertama.");
    expect(screen.getByRole("button", { name: "Kirim flag" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(/Percobaan berikutnya pukul 10\.00\.30 WIB/)).toBeTruthy();
    act(() => { vi.advanceTimersByTime(30100); });
    expect(screen.getByRole("button", { name: "Kirim flag" }).hasAttribute("disabled")).toBe(false);
  });

  it("shows a solve with its locked points and first blood, and moves focus to it", async () => {
    const onSubmit = vi.fn<SubmitFlag>(async () => ({ ok: true as const, points: 100, place: 1, solvedAt: Date.parse("2026-11-11T10:42:00+07:00") }));
    const { rerender } = member(fresh, onSubmit);
    await userEvent.type(screen.getByRole("textbox", { name: "Flag" }), "GDGOC{{join-discord}");
    await userEvent.click(screen.getByRole("button", { name: "Kirim flag" }));
    const solved: Challenge = { ...fresh, pointsNow: 90, solves: 1, firstBlood: { name: "Saya S.", you: true }, mine: { points: 100, order: 1, solvedAt: Date.parse("2026-11-11T10:42:00+07:00") } };
    rerender(<MemberFlag challenge={solved} open closedText="" onSubmit={onSubmit} />);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Flag-mu tepat!" }));
    const result = screen.getByRole("region", { name: "Flag-mu tepat!" });
    expect(result.textContent).toContain("100poin");
    expect(result.textContent).toContain("Solver ke-1 · first blood · 11 Nov 2026");
    expect(stat("First blood")).toBe("First bloodSaya S.Itu kamu!");
    expect(screen.queryByRole("textbox", { name: "Flag" })).toBeNull();
  });

  it("says when a task no longer takes flags", () => {
    member({ ...fresh, pointsNow: 20, solves: 12 }, vi.fn(), false);
    expect(stat("Poin sekarang")).toBe("Poin sekarang20Untuk solver ke-13, sudah minimum.");
    expect(screen.getByRole("region", { name: "Flag tidak diterima lagi." }).textContent).toContain("Tenggatnya sudah lewat.");
    expect(screen.queryByRole("button", { name: "Kirim flag" })).toBeNull();
  });
});
