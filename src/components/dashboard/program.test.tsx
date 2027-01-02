import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect, useReducer } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { catalystCohort } from "@/lib/cohort";
import { pageSlice } from "@/lib/member-table";
import { ProgramRoster, ProgramsPage } from "./program";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { keysFor, roleFor, type TestViewer } from "./viewer.testing";

// The roster and its import against a fake backend that serves one Catalyst cohort, its participants a page at a time.
const cohort = { _id: "c1", slug: "catalyst-2026", name: "GDGoC Catalyst 2026/27", status: "setup", roles: catalystCohort.roles };
const row = (id: string, email: string, name: string, role: string, extra: object = {}) =>
  ({ _id: id, email, name, role, status: "active", ownerId: null, claimedAt: null, teamId: null, importedAt: Date.UTC(2026, 10, 27), fullName: null, campus: null, ...extra });
const rows = [
  row("e1", "budi@gmail.com", "Budi", "hacker", { ownerId: "u1", fullName: "Budi Santoso", claimedAt: 1 }),
  row("e2", "citra@gmail.com", "Citra", "hipster", { teamId: "t1" }),
  row("e4", "fina@gmail.com", "Fina", "hustler"),
  row("e3", "dina@gmail.com", "Dina", "hustler", { status: "withdrawn" }),
];
const mentors = [{ _id: "m1", ownerId: "u9", role: "hacker", name: "Raka Mentor", active: true }];
const teams = [{ _id: "t1", name: "Tim Kopi" }, { _id: "t2", name: "Tim Teh" }];
const active = rows.filter((row) => row.status === "active");
const roster = { cohort, mentors, teams, counts: { participants: rows.length, active: active.length, claimed: active.filter((row) => row.ownerId).length } };
// The team section's page (#787): teams by name with their active members, and who has no team by the form's name.
let teamRows = teams;
const asked: Record<string, unknown>[] = [];
function teamList(args: { page: number; pageSize: number }) {
  asked.push(args);
  const key = `teams:${JSON.stringify(args)}:${teamRows.length}`;
  if (!results.has(key)) {
    const slice = pageSlice(teamRows.length, args.page, args.pageSize);
    const unassigned = active.filter((row) => !row.teamId).map((row) => ({ _id: row._id, name: row.name, role: row.role }));
    results.set(key, {
      rows: teamRows.slice(slice.start, slice.end).map((team) => ({ ...team, members: active.filter((row) => row.teamId === team._id).map((row) => ({ _id: row._id, name: row.fullName ?? row.name, role: row.role })) })),
      unassigned, active: active.length, assigned: active.length - unassigned.length, total: teamRows.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
    });
  }
  return results.get(key);
}
// The same arguments give the same object, as the query cache does.
const results = new Map<string, unknown>();
function participants(args: Record<string, unknown>) {
  const key = JSON.stringify(args);
  if (!results.has(key)) {
    const term = String(args.search).toLowerCase();
    const statusOf = (row: (typeof rows)[number]) => row.status === "withdrawn" ? "withdrawn" : row.ownerId ? "claimed" : "unclaimed";
    const found = rows.filter((row) => (args.status === "all" || statusOf(row) === args.status) && (args.team === "all" || (row.status === "active" && !row.teamId))
      && (!term || [row.fullName ?? "", row.name, row.email].some((value) => value.toLowerCase().includes(term))));
    const counts: Record<string, number> = { all: found.length, hacker: 0, hipster: 0, hustler: 0 };
    for (const row of found) counts[row.role] += 1;
    const shown = (args.role === "all" ? found : found.filter((row) => row.role === args.role)).sort((a, b) => a.name.localeCompare(b.name, "id"));
    const slice = pageSlice(shown.length, Number(args.page), Number(args.pageSize));
    results.set(key, { rows: shown.slice(slice.start, slice.end), counts, total: shown.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount });
  }
  return results.get(key);
}
const importRoster = rows.map(({ email, name, role }) => ({ email, name, role }));
const program = (index: number) => ({ _id: `c${index}`, slug: `program-${index}`, name: `Program ${index}`, status: "active", roles: catalystCohort.roles, active: 10, claimed: 4, withdrawn: 0 });
let programs: ReturnType<typeof program>[] = [];
// The server leaves out Hacker's mentors, the cohort's participants and those who review every task by role (#683).
const mentorOptions: Record<string, unknown> = { hacker: [{ ownerId: "u8", name: "Rani Putri", campus: "IPB University" }], hipster: [], hustler: [] };
const importEnrolments = vi.fn(async (args: { rows: unknown[] }) => ({ added: args.rows.length - 1, updated: 1, unchanged: 0, linked: 0 }));
const setMentor = vi.fn(async () => null);
const setTeam = vi.fn(async () => null);
const deleteTeam = vi.fn(async () => null);
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: Record<string, unknown> | "skip") => args === "skip" ? undefined
    : getFunctionName(ref) === "cohorts:participants" ? participants(args)
    : getFunctionName(ref) === "cohorts:teamList" ? teamList(args as { page: number; pageSize: number })
    : getFunctionName(ref) === "cohorts:mentorOptions" ? mentorOptions[String(args.role)]
    : ({ "cohorts:roster": roster, "cohorts:importRoster": importRoster, "cohorts:list": programs } as Record<string, unknown>)[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => ({ "cohorts:importEnrolments": importEnrolments, "cohorts:setMentor": setMentor, "cohorts:setTeam": setTeam, "cohorts:deleteTeam": deleteTeam } as Record<string, unknown>)[getFunctionName(ref)] ?? vi.fn(async () => null),
  useBackend: () => ({ query: exportBevy }),
}));
const exportBevy = vi.fn(async () => [{ email: "budi@gmail.com", name: "Budi Santoso" }, { email: "citra@gmail.com", name: "Citra" }]);
// Next updates `useSearchParams` after pushState and replaceState; the fake does the same with an event.
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));

const viewer: DashboardViewer = { id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: "member", active: true, onboarded: true, permissions: keysFor("admin"), roles: ["Admin"], memberType: null, division: null, tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false };
const show = (role: TestViewer = "admin") => render(<ViewerContext.Provider value={{ ...viewer, role: roleFor(role), permissions: keysFor(role) }}><ProgramRoster slug="catalyst-2026" /></ViewerContext.Provider>);
const bodyRows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

beforeEach(() => {
  window.history.replaceState(null, "", "/dashboard/program/catalyst-2026");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); results.clear(); teamRows = teams; programs = []; asked.length = 0; importEnrolments.mockClear(); setMentor.mockClear(); setTeam.mockClear(); deleteTeam.mockClear(); });

describe("program roster", () => {
  it("lists participants with role and sign-in status as an accessible table, and searches by name or email", async () => {
    const { container } = show();
    expect(bodyRows().map((tr) => tr.textContent)).toEqual([
      expect.stringContaining("Budi Santoso"), expect.stringContaining("Citra"), expect.stringContaining("Dina"), expect.stringContaining("Fina"),
    ]);
    expect(bodyRows()[1].textContent).toContain("Tim Kopi");
    expect(bodyRows()[0].textContent).toContain("Sudah masuk");
    expect(bodyRows()[0].textContent).toContain("Di form: Budi");
    expect(bodyRows()[1].textContent).toContain("Belum masuk");
    expect(bodyRows()[2].textContent).toContain("Mengundurkan diri");
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
    await userEvent.type(screen.getByRole("searchbox", { name: "Cari nama atau email peserta" }), "citra@");
    await waitFor(() => expect(bodyRows()).toHaveLength(1));
    expect(window.location.search).toBe("?q=citra%40");
  });

  it("filters by role tab, status and team from the URL, with each role's count, and offers a way back (#685)", async () => {
    window.history.replaceState(null, "", "/dashboard/program/catalyst-2026?role=hustler");
    show();
    const tabs = screen.getByRole("group", { name: "Peran" });
    expect(within(tabs).getAllByRole("button").map((tab) => tab.textContent)).toEqual(["Semua 4", "Hacker 1", "Hipster 1", "Hustler 2"]);
    expect(bodyRows().map((tr) => tr.querySelector("th")?.textContent)).toEqual([expect.stringContaining("Dina"), expect.stringContaining("Fina")]);
    await userEvent.click(within(tabs).getByRole("button", { name: /Hacker/ }));
    expect(window.location.search).toBe("?role=hacker");
    expect(bodyRows()).toHaveLength(1);
    window.history.pushState(null, "", "/dashboard/program/catalyst-2026?team=none");
    expect(await screen.findByText("Fina")).toBeTruthy();
    expect(bodyRows().map((tr) => tr.querySelector("th")?.textContent)).toEqual([expect.stringContaining("Budi Santoso"), expect.stringContaining("Fina")]);
    window.history.pushState(null, "", "/dashboard/program/catalyst-2026?role=hipster&status=withdrawn");
    expect(await screen.findByText("Tidak ada peserta yang cocok.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Hapus pencarian dan filter" }));
    expect(window.location.search).toBe("");
    expect(bodyRows()).toHaveLength(4);
  });

  it("shows teams with their role mix and who has no team, adds and removes members, and deletes a team after asking", async () => {
    show();
    const section = screen.getByRole("region", { name: "Tim" });
    expect(section.textContent).toContain("2 tim · 1 dari 3 peserta aktif sudah punya tim");
    const kopi = within(section).getByRole("heading", { name: "Tim Kopi" }).closest("li")!;
    expect(kopi.textContent).toContain("Hipster 1");
    // The two active participants without a team are counted, and listed in the table through a link (#685).
    const unassigned = within(section).getByRole("heading", { name: /Belum punya tim/ }).parentElement!;
    expect(unassigned.textContent).toContain("(2)");
    expect(within(unassigned).getByRole("link", { name: "Lihat 2 peserta tanpa tim" }).getAttribute("href")).toBe("/dashboard/program/catalyst-2026?team=none#peserta");
    await userEvent.click(within(kopi as HTMLElement).getByRole("button", { name: "Keluarkan Citra dari Tim Kopi" }));
    expect(setTeam).toHaveBeenCalledWith({ id: "e2", teamId: null });
    const teh = within(section).getByRole("heading", { name: "Tim Teh" }).closest("li")!;
    await userEvent.click(within(teh as HTMLElement).getByRole("button", { name: /Tambah anggota/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Fina · Hustler" }));
    expect(setTeam).toHaveBeenLastCalledWith({ id: "e4", teamId: "t2" });
    await userEvent.click(within(teh as HTMLElement).getByRole("button", { name: "Hapus tim" }));
    await userEvent.click(await screen.findByRole("button", { name: "Ya, hapus tim" }));
    expect(deleteTeam).toHaveBeenCalledWith({ id: "t2" });
  });

  it("pages the teams with their page in the URL beside the participants table's own (#787)", async () => {
    teamRows = Array.from({ length: 30 }, (_, index) => ({ _id: `t${index + 1}`, name: `Tim ${index + 1}` }));
    window.history.replaceState(null, "", "/dashboard/program/catalyst-2026?status=claimed&tim-size=10&tim-page=5");
    show();
    const section = screen.getByRole("region", { name: "Tim" });
    const names = () => within(section).getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent).filter((name) => name?.startsWith("Tim "));
    expect(asked[0]).toMatchObject({ cohortId: "c1", page: 5, pageSize: 10 });
    await waitFor(() => expect(window.location.search).toBe("?status=claimed&tim-page=3&tim-size=10"));
    expect(names()).toEqual(Array.from({ length: 10 }, (_, index) => `Tim ${index + 21}`));
    expect(section.textContent).toContain("30 tim · 1 dari 3 peserta aktif sudah punya tim");
    expect(within(section).getByText(/^Menampilkan/).textContent).toBe("Menampilkan 21–30 dari 30 tim");
    // Each list writes its own keys and keeps the other's.
    await userEvent.click(within(screen.getByRole("group", { name: "Peran" })).getByRole("button", { name: /^Hacker/ }));
    expect(window.location.search).toBe("?tim-page=3&tim-size=10&role=hacker&status=claimed");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Halaman tim" })).getByRole("button", { name: "Halaman 1" }));
    expect(window.location.search).toBe("?role=hacker&status=claimed&tim-size=10");
    expect(asked.at(-1)).toMatchObject({ page: 1, pageSize: 10 });
    expect(names()[0]).toBe("Tim 1");
  });

  it("lists each role's mentors, adds a member the server offers as a mentor of the chosen role, and removes one", async () => {
    const user = userEvent.setup();
    show();
    const section = screen.getByRole("region", { name: "Mentor per peran" });
    expect(within(section).getByRole("heading", { name: "Hacker" }).parentElement!.textContent).toContain("Raka Mentor");
    expect(within(section).getAllByText("Belum ada mentor.")).toHaveLength(2);
    await user.type(within(section).getByRole("combobox", { name: "Tambah mentor" }), "Ra");
    await user.click(await screen.findByRole("option", { name: "Rani Putri" }));
    await user.click(within(section).getByRole("button", { name: "Jadikan Rani Putri mentor Hacker" }));
    expect(setMentor).toHaveBeenCalledWith({ cohortId: "c1", ownerId: "u8", role: "hacker", mentor: true });
    expect(within(section).getByRole("status").textContent).toBe("Rani Putri ditambahkan sebagai mentor Hacker.");
    await user.click(within(section).getByRole("button", { name: "Hapus Raka Mentor dari mentor Hacker" }));
    expect(setMentor).toHaveBeenLastCalledWith({ cohortId: "c1", ownerId: "u9", role: "hacker", mentor: false });
  });

  it("leaves adding and removing mentors to those who manage programs", () => {
    render(<ViewerContext.Provider value={{ ...viewer, permissions: keysFor("member", ["programs.view"]), roles: ["Pengamat Program"] }}><ProgramRoster slug="catalyst-2026" /></ViewerContext.Provider>);
    const section = screen.getByRole("region", { name: "Mentor per peran" });
    expect(within(section).getByRole("heading", { name: "Hacker" }).parentElement!.textContent).toContain("Raka Mentor");
    expect(within(section).queryByRole("combobox")).toBeNull();
    expect(within(section).queryByRole("button")).toBeNull();
  });

  it("imports pasted cells: guesses the columns and roles, shows what changes and what is skipped, then sends only the changes", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Impor peserta" }));
    const sheet = [
      "Timestamp\tEmail Address\tNama Lengkap\tPilih peran",
      "1\tbudi@gmail.com\tBudi\tHacker (engineering)",
      "2\tcitra@gmail.com\tCitra\tHustler (PM)",
      "3\teka@gmail.com\tEka Putra\tHacker (engineering)",
      "4\tbukan-email\tFajar\tHipster (UI/UX)",
    ].join("\n");
    const paste = screen.getByRole("textbox", { name: "Atau tempel sel dari Google Sheets" });
    await userEvent.click(paste);
    await userEvent.paste(sheet);
    await userEvent.click(screen.getByRole("button", { name: "Baca data" }));
    expect(screen.getByText(/^4 baris terbaca/)).toBeTruthy();
    const summary = document.querySelector(".dash-import-summary")!;
    expect(summary.textContent).toContain("1 baru · 1 diperbarui · 1 sudah sama · 1 dilewati");
    await userEvent.click(within(summary as HTMLElement).getByText("Lihat baris yang dilewati"));
    expect(summary.textContent).toContain("Baris 5: Email “bukan-email” tidak valid.");

    await userEvent.click(screen.getByRole("button", { name: "Impor 2 peserta" }));
    await waitFor(() => expect(importEnrolments).toHaveBeenCalledTimes(1));
    expect(importEnrolments).toHaveBeenCalledWith({ cohortId: "c1", rows: [
      { email: "citra@gmail.com", name: "Citra", role: "hustler" }, { email: "eka@gmail.com", name: "Eka Putra", role: "hacker" },
    ] });
    expect(await screen.findByText("Impor selesai: 1 peserta ditambahkan, 1 diperbarui.")).toBeTruthy();
  });

  it("offers owners, not admins, the Bevy CSV of active participants with the consent note", async () => {
    show();
    expect(screen.queryByRole("button", { name: "CSV untuk Bevy" })).toBeNull();
    cleanup();
    show("owner");
    URL.createObjectURL = vi.fn(() => "blob:bevy");
    URL.revokeObjectURL = vi.fn();
    await userEvent.click(screen.getByRole("button", { name: "CSV untuk Bevy" }));
    const dialog = screen.getByRole("dialog", { name: "CSV untuk Bevy" });
    expect(dialog.textContent).toContain("3 peserta aktif");
    expect(dialog.textContent).toContain("Menyetujui bergabung sebagai member GDG on Campus IPB University lewat form pendaftaran GDGoC Catalyst 2026/27.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Unduh CSV" }));
    await waitFor(() => expect(exportBevy).toHaveBeenCalledTimes(1));
    const blob = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[0][0] as Blob;
    // Decoding drops the byte order mark, so it is checked in the bytes.
    expect([...new Uint8Array(await blob.arrayBuffer()).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(await blob.text()).toBe("email,first_name,last_name\r\nbudi@gmail.com,Budi,Santoso\r\ncitra@gmail.com,Citra,\r\n");
  });
});

describe("the Program list (#787)", () => {
  it("pages the programs in the browser with the page in the URL, and says when there are none", async () => {
    programs = Array.from({ length: 12 }, (_, index) => program(index + 1));
    window.history.replaceState(null, "", "/dashboard/program?size=10&page=4");
    render(<ViewerContext.Provider value={{ ...viewer, role: roleFor("admin"), permissions: keysFor("admin") }}><ProgramsPage /></ViewerContext.Provider>);
    await waitFor(() => expect(window.location.search).toBe("?page=2&size=10"));
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(["Program 11", "Program 12"]);
    expect(screen.getByText(/^Menampilkan/).textContent).toBe("Menampilkan 11–12 dari 12 program");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Halaman program" })).getByRole("button", { name: "Halaman sebelumnya" }));
    expect(window.location.search).toBe("?size=10");
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(10);
    cleanup();

    programs = [];
    render(<ViewerContext.Provider value={{ ...viewer, role: roleFor("admin"), permissions: keysFor("admin") }}><ProgramsPage /></ViewerContext.Provider>);
    expect(screen.getByRole("heading", { name: "Belum ada program." })).toBeTruthy();
    expect(screen.getByText("Hubungi tim Web Tech untuk menyiapkan program sebelum mengimpor peserta.")).toBeTruthy();
  });
});
