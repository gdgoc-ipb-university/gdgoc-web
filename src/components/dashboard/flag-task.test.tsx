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
import { TutorialBlock } from "./flag-tutorial";
import { keysFor } from "./viewer.testing";

// Flag tasks (#240), and turning the deadline off for either kind (#276), in Kelola tugas against a fake backend.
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
// The staff solves a page at a time, searched by name; the same arguments give the same object, as the query cache does.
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
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: Record<string, unknown> | "skip") => args === "skip" ? undefined
    : getFunctionName(ref) === "flags:solves" ? solves(args) : ({ "assignments:get": detail, "assignments:slugPreview": "join-discord" } as Record<string, unknown>)[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => ({ "assignments:create": create, "assignments:update": update } as Record<string, unknown>)[getFunctionName(ref)] ?? vi.fn(async () => null),
  usePaginatedQuery: () => ({ results: [], status: "Exhausted", loadMore: vi.fn() }),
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

describe("a flag task's tutorial (#970)", () => {
  const offer = { cost: 20, opened: false, text: null, doc: null };
  const at = (solves: number, extra: Partial<Challenge> = {}): Challenge => ({ maxPoints: 100, minPoints: 50, decrement: 1, pointsNow: Math.max(50, 100 - solves), solves, firstBlood: null, mine: null, nextTryAt: null, tutorial: offer, ...extra });
  const page = (challenge: Challenge, onOpen = vi.fn(async () => ({ text: "Langkah pertama.", doc: null })), open = true) => {
    const view = (value: Challenge) => <><MemberFlag challenge={value} open={open} closedText="Tugas ini sudah ditutup." onSubmit={vi.fn()} /><TutorialBlock challenge={value} open={open} onOpen={onOpen} /></>;
    const { rerender, container } = render(view(challenge));
    return { onOpen, container, update: (value: Challenge) => rerender(view(value)) };
  };
  const stat = (name: string) => screen.getByText(name).parentElement!.textContent;
  const block = () => screen.queryByRole("region", { name: "Butuh panduan langkah demi langkah?" });

  it("says what it costs now and until when, and opens only after the member confirms", async () => {
    const { onOpen, container, update } = page(at(10));
    expect(stat("Poin sekarang")).toBe("Poin sekarang90Untuk solver ke-11, atau 70 dengan tutorial. Terus turun sampai kamu memecahkannya.");
    expect(block()!.textContent).toContain("Sekarang: 90 poin, atau 70 poin dengan tutorial. Nilainya terus turun sampai kamu memecahkannya.");
    await accessible(container);
    await userEvent.click(screen.getByRole("button", { name: "Buka tutorial" }));
    const dialog = screen.getByRole("alertdialog", { name: "Buka tutorial?" });
    for (const text of ["mengurangi 20 poin", "Tanpa tutorial, sekarang90 poin", "Dengan tutorial, sekarang70 poin", "terus turun", "tidak bisa lagi mendapat first blood", "tidak bisa dibatalkan"]) expect(dialog.textContent).toContain(text);
    await accessible(dialog);
    await userEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(onOpen).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Buka tutorial" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, buka tutorial" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    update(at(10, { pointsNow: 70, tutorial: { ...offer, opened: true, text: "Langkah pertama." } }));
    expect(screen.getByRole("region", { name: "Tutorial" }).textContent).toContain("Langkah pertama.");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Tutorial" }));
    expect(stat("Poin sekarang")).toBe("Poin sekarang70Untuk solver ke-11, sudah dikurangi 20 karena tutorial. Terus turun sampai kamu memecahkannya.");
    expect(stat("First blood")).toContain("tidak bisa mendapatkannya");
  });

  it("keeps the dialog open with the reason when opening fails", async () => {
    page(at(0), vi.fn(async () => { throw Object.assign(new Error("Tugas ini sudah ditutup."), { data: { code: "CLOSED", message: "Tugas ini sudah ditutup." } }); }));
    await userEvent.click(screen.getByRole("button", { name: "Buka tutorial" }));
    await userEvent.click(screen.getByRole("button", { name: "Ya, buka tutorial" }));
    expect(within(screen.getByRole("alertdialog")).getByRole("alert").textContent).toBe("Tugas ini sudah ditutup.");
  });

  it.each([["fixed points", { maxPoints: 100, minPoints: 100, decrement: 0, pointsNow: 100 }, "100 poin, atau 80 poin dengan tutorial."], ["the floor", { solves: 60, pointsNow: 50 }, "Sekarang: 50 poin, atau 30 poin dengan tutorial."]])("doesn't say the value drops at %s", async (_, extra, text) => {
    page(at(3, extra));
    expect(block()!.textContent).toContain(text);
    await userEvent.click(screen.getByRole("button", { name: "Buka tutorial" }));
    expect(document.body.textContent).not.toMatch(/turun/);
  });

  it("is free for a solver, without the dialog, also once the task is closed", async () => {
    const { onOpen } = page(at(1, { mine: { points: 100, order: 1, solvedAt: 1 } }), undefined, false);
    expect(block()!.textContent).toContain("gratis");
    await userEvent.click(screen.getByRole("button", { name: "Baca tutorial" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("region", { name: "Tutorial" }).textContent).toContain("Langkah pertama.");
  });

  it("is absent on a closed unsolved task, a task without one, and a server from before tutorials", () => {
    for (const [challenge, open] of [[at(1), false], [at(1, { tutorial: null }), true], [at(1, { tutorial: undefined }), true]] as const) {
      page(challenge, undefined, open);
      expect(block()).toBeNull();
      if (open) expect(stat("Poin sekarang")).toBe("Poin sekarang99Untuk solver ke-2.");
      cleanup();
    }
  });

  it("marks first blood and tutorial solves in the staff list", () => {
    results.set(JSON.stringify({ id: "a1", search: "", page: 1, pageSize: 25 }), { rows: [{ ...solved[0], withTutorial: true, firstBlood: false }, { ...solved[1], withTutorial: false, firstBlood: true }], total: 2, page: 1, pageSize: 25, pageCount: 1, solved: 2, wrong: 2, wrongMembers: 1 });
    detail = { ...staffDetail, tutorial: { text: "Langkah pertama.", doc: null } };
    show(<AssignmentDetail id="join-discord" />);
    expect(screen.getAllByRole("row").slice(1).map((row) => row.querySelector(".dash-board-why")?.textContent)).toEqual(["Dengan tutorial · 2 flag salah sebelumnya", "First blood · Tanpa flag salah"]);
    const summary = screen.getByRole("region", { name: "Flag dan poin" }).textContent;
    expect(summary).toContain("Dengan tutorial, solver ke-1: 80");
    expect(summary).toContain("Langkah pertama.");
  });

  const tutorial = () => screen.queryByRole("textbox", { name: /^Tutorial/ });
  const sentFlag = () => (update.mock.calls[0] as unknown as [{ values: { flag: object } }])[0].values.flag;
  const save = () => userEvent.click(screen.getByRole("button", { name: "Simpan perubahan" }));

  it("is written in Kelola tugas, where the preview then shows both values", async () => {
    detail = { ...staffDetail, tutorial: null, challenge: at(1, { maxPoints: 100, minPoints: 20, decrement: 10 }) };
    show(<EditAssignmentPage id="join-discord" />);
    expect(screen.queryByText(/Dengan tutorial, solver/)).toBeNull();
    await userEvent.type(tutorial()!, "Buka situsnya.");
    expect(screen.getByText(/Dengan tutorial, solver ke-1: 80, .*Sekarang: 90 poin, atau 70 poin dengan tutorial\. Nilainya terus turun/)).toBeTruthy();
    await userEvent.clear(field("Poin minimal")); await userEvent.type(field("Poin minimal"), "100");
    await userEvent.clear(field("Turun per solve")); await userEvent.type(field("Turun per solve"), "0");
    expect(screen.getByText("Setiap solver mendapat 100 poin, atau 80 poin dengan tutorial.")).toBeTruthy();
    await save();
    expect(sentFlag()).toMatchObject({ tutorial: "Buka situsnya.", tutorialDoc: expect.stringContaining("Buka situsnya.") });
  });

  it("opens with the stored tutorial, and has no field against a server from before tutorials", async () => {
    detail = { ...staffDetail, tutorial: { text: "Langkah pertama.", doc: null } };
    show(<EditAssignmentPage id="join-discord" />);
    expect((tutorial() as HTMLTextAreaElement).value).toBe("Langkah pertama.");
    await userEvent.clear(tutorial()!);
    await save();
    expect(sentFlag()).toMatchObject({ tutorial: "" });
    cleanup(); update.mockClear();
    detail = staffDetail;
    show(<EditAssignmentPage id="join-discord" />);
    expect(tutorial()).toBeNull();
    await save();
    expect(sentFlag()).not.toHaveProperty("tutorial");
  });
});
