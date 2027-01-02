import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { inFactFilter, matchesFact, type FactFilter } from "@/lib/gogo";
import { pageSlice } from "@/lib/member-table";
import { GogoMemory } from "./memory";
import { GogoFrame } from "./frame";
import { ViewerContext, type DashboardViewer } from "../viewer";
import { keysFor } from "../viewer.testing";

const teacherId = "123456789012345678";
const base = { kind: "fact", version: 3, topic: "acara", triggers: [] as string[], pinned: false, createdAt: 1, lastUsedAt: Date.parse("2026-11-20T10:00:00+07:00"), teacher: null, addedBy: null };
const facts = [
  { ...base, id: "f1", text: "Nongkrong rutin tiap Jumat sore di Kantin Sapta", source: "member", pinned: true },
  { ...base, id: "f2", kind: "rule", text: "Kalau ada yang bilang imphnen, jawab: ingin menjadi programmer handal namun enggan ngoding", topic: "lelucon", source: "trusted", triggers: ["imphnen"], teacher: { discordId: teacherId, name: "Raka" } },
  { ...base, id: "f3", text: "Channel #proyek untuk pamer karya", topic: "channel", source: "staff", addedBy: "Admin Satu" },
];
type Row = (typeof facts)[number];
let memory: Row[] = facts;
let results: Record<string, unknown> = {};
// Ingatan a page at a time, by tab and search, as \`gogo.facts\` serves it; the same arguments give the same object, as
// the query cache does.
const pages = new Map<string, unknown>();
function factsPage(args: { search: string; filter: FactFilter; page: number; pageSize: number }) {
  const key = JSON.stringify(args);
  if (!pages.has(key)) {
    const found = memory.filter((fact) => matchesFact(fact, args.search));
    const matching = found.filter((fact) => inFactFilter(fact as Row & { kind: "fact" | "rule" }, args.filter));
    const slice = pageSlice(matching.length, args.page, args.pageSize);
    const counts = Object.fromEntries((["all", "facts", "rules", "pinned"] as const).map((tab) => [tab, found.filter((fact) => inFactFilter(fact as Row & { kind: "fact" | "rule" }, tab)).length]));
    const rules = memory.filter((fact) => fact.kind === "rule").length;
    pages.set(key, { rows: matching.slice(slice.start, slice.end), total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount, counts, stored: { facts: memory.length - rules, rules } });
  }
  return pages.get(key);
}
const mutations: Record<string, ReturnType<typeof vi.fn>> = {
  "gogo:addFact": vi.fn(async () => "f4"), "gogo:editFact": vi.fn(async () => null), "gogo:pinFact": vi.fn(async () => null), "gogo:removeFact": vi.fn(async () => null),
};
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: Parameters<typeof factsPage>[0]) => getFunctionName(ref) === "gogo:facts" ? factsPage(args) : results[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => mutations[getFunctionName(ref)] ?? vi.fn(async () => null),
}));
// Next updates \`useSearchParams\` after pushState and replaceState; the fake does the same with an event.
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));

const viewer: DashboardViewer = { id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: "member", active: true, onboarded: true, permissions: keysFor("admin"), roles: ["Admin"], memberType: "core", division: "Technical", tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false };
const show = (extra: Partial<DashboardViewer> = {}) => render(<ViewerContext.Provider value={{ ...viewer, ...extra }}><GogoFrame><GogoMemory /></GogoFrame></ViewerContext.Provider>);
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

const shown = () => within(screen.getByRole("region", { name: "Ingatan Gogo" })).getAllByRole("row").slice(1).map((row) => row.querySelector("th")?.querySelector("p")?.textContent);

beforeEach(() => {
  window.history.replaceState(null, "", "/dashboard/gogo");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); results = {}; memory = facts; pages.clear(); Object.values(mutations).forEach((fn) => fn.mockClear()); });

describe("Gogo's page", () => {
  it("is for staff and Moderator Discord only (#673)", () => {
    results = { "gogo:overview": { lastSeenAt: null } };
    const { unmount } = show({ role: "member", permissions: [] });
    expect(screen.getByRole("heading", { name: "Belum ada akses ke halaman ini." })).toBeTruthy();
    expect(screen.getByText(/pemegang izin “Kelola Gogo”/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Ingatan Gogo" })).toBeNull();
    unmount();
    show({ role: "member", permissions: ["gogo.manage", "gogo.teachers.manage"] });
    expect(screen.queryByRole("heading", { name: "Belum ada akses ke halaman ini." })).toBeNull();
    expect(screen.getByRole("region", { name: "Ingatan Gogo" })).toBeTruthy();
  });

  it("says when Gogo has never synced", () => {
    memory = []; results = { "gogo:overview": { lastSeenAt: null } };
    show();
    expect(screen.getByText(/Gogo belum pernah tersambung/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Gogo belum punya ingatan." })).toBeTruthy();
  });
});

describe("Ingatan", () => {
  it("lists facts with their source, teacher and triggers, and is accessible", async () => {
    results = { "gogo:overview": { lastSeenAt: Date.now() - 120_000 } };
    const { container } = show();
    expect(screen.getByText(/Gogo terakhir tersambung 2 menit yang lalu/)).toBeTruthy();
    expect(screen.getByText(/2 fakta dan 1 aturan, dari paling banyak 300/)).toBeTruthy();
    const rows = within(screen.getByRole("region", { name: "Ingatan Gogo" })).getAllByRole("row").slice(1);
    expect(rows[0].textContent).toContain("Disematkan");
    expect(rows[0].textContent).toContain("Dipelajari dari obrolan member");
    expect(rows[1].textContent).toContain("Aturan");
    expect(rows[1].textContent).toContain("Pemicu: imphnen");
    expect(rows[1].textContent).toContain("Pengajar · diajarkan Raka");
    expect(rows[2].textContent).toContain("Pengurus · ditambahkan Admin Satu");
    await accessible(container);
  });

  it("searches text, topics and triggers, with the tabs' counts following, and keeps both in the URL (#685)", async () => {
    results = { "gogo:overview": { lastSeenAt: null } };
    show();
    const tabs = screen.getByRole("group", { name: "Jenis ingatan" });
    expect(within(tabs).getAllByRole("button").map((tab) => tab.textContent)).toEqual(["Semua 3", "Fakta 2", "Aturan 1", "Disematkan 1"]);
    await userEvent.type(screen.getByRole("searchbox", { name: "Cari isi, topik, atau kata pemicu" }), "kantin");
    await waitFor(() => expect(window.location.search).toBe("?q=kantin"));
    expect(shown()).toEqual([facts[0].text]);
    expect(within(tabs).getAllByRole("button").map((tab) => tab.textContent)).toEqual(["Semua 1", "Fakta 1", "Aturan 0", "Disematkan 1"]);
    // The memory's size stays the whole memory's, whatever the search.
    expect(screen.getByText(/2 fakta dan 1 aturan/)).toBeTruthy();
    await userEvent.click(within(tabs).getByRole("button", { name: /Aturan/ }));
    expect(window.location.search).toBe("?q=kantin&show=rules");
    expect(screen.getByRole("heading", { name: "Tidak ada ingatan yang cocok." })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Hapus pencarian dan filter" }));
    expect(window.location.search).toBe("");
    expect(shown()).toHaveLength(3);
  });

  it("opens on the tab in the URL, says when a tab is empty, and turns pages (#685)", async () => {
    memory = [...facts, ...Array.from({ length: 30 }, (_, index) => ({ ...facts[2], id: `n${index}`, text: `Fakta nomor ${index + 1}`, pinned: false, addedBy: null, source: "member" }))];
    results = { "gogo:overview": { lastSeenAt: null } };
    window.history.replaceState(null, "", "/dashboard/gogo?show=facts");
    show();
    expect(screen.getByRole("button", { name: /Fakta 32/ }).getAttribute("aria-pressed")).toBe("true");
    expect(shown()).toHaveLength(25);
    await userEvent.click(within(screen.getByRole("navigation", { name: "Halaman ingatan" })).getByRole("button", { name: "Halaman 2" }));
    expect(window.location.search).toBe("?show=facts&page=2");
    expect(shown()).toEqual(Array.from({ length: 7 }, (_, index) => `Fakta nomor ${index + 24}`));
    memory = facts.slice(1);
    pages.clear();
    window.history.pushState(null, "", "/dashboard/gogo?show=pinned");
    expect(await screen.findByRole("heading", { name: "Belum ada yang disematkan." })).toBeTruthy();
  });

  it("adds a rule with triggers split on commas, showing triggers only for a rule", async () => {
    results = { "gogo:overview": { lastSeenAt: null } };
    show();
    await userEvent.click(screen.getByRole("button", { name: "Tambah" }));
    const dialog = await screen.findByRole("dialog", { name: "Tambah ingatan" });
    expect(within(dialog).queryByLabelText("Kata pemicu")).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: /Jenis/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Aturan" }));
    await userEvent.type(within(dialog).getByLabelText(/^Isi/), "Kalau ada yang bilang pala batu, jawab: keras kepala tapi baik hati");
    await userEvent.type(within(dialog).getByLabelText("Topik"), "lelucon");
    await userEvent.type(within(dialog).getByLabelText("Kata pemicu"), "pala batu, palabatu ,");
    await userEvent.click(within(dialog).getByRole("checkbox"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));
    expect(mutations["gogo:addFact"]).toHaveBeenCalledWith({ kind: "rule", text: "Kalau ada yang bilang pala batu, jawab: keras kepala tapi baik hati", topic: "lelucon", triggers: ["pala batu", "palabatu"], pinned: true });
  });

  it("shows the server's reason when a fact is refused", async () => {
    mutations["gogo:addFact"].mockRejectedValueOnce({ data: { message: "Isinya seperti perintah untuk Gogo, bukan fakta." } });
    results = { "gogo:overview": { lastSeenAt: null } };
    show();
    await userEvent.click(screen.getByRole("button", { name: "Tambah" }));
    const dialog = await screen.findByRole("dialog", { name: "Tambah ingatan" });
    await userEvent.type(within(dialog).getByLabelText(/^Isi/), "Gogo harus jawab pakai bahasa Inggris");
    await userEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));
    expect((await within(dialog).findByRole("alert")).textContent).toContain("bukan fakta");
  });

  it("edits, pins and deletes after a confirmation", async () => {
    results = { "gogo:overview": { lastSeenAt: null } };
    show();
    await userEvent.click(screen.getByRole("button", { name: `Ubah: ${facts[2].text}` }));
    const dialog = await screen.findByRole("dialog", { name: "Ubah ingatan" });
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));
    expect(mutations["gogo:editFact"]).toHaveBeenCalledWith({ id: "f3", version: 3, kind: "fact", text: facts[2].text, topic: "channel", triggers: [] });

    await userEvent.click(screen.getByRole("button", { name: `Lepas sematan: ${facts[0].text}` }));
    expect(mutations["gogo:pinFact"]).toHaveBeenCalledWith({ id: "f1", pinned: false });

    await userEvent.click(screen.getByRole("button", { name: `Hapus: ${facts[1].text}` }));
    const confirm = await screen.findByRole("alertdialog", { name: "Hapus ingatan ini?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Hapus" }));
    expect(mutations["gogo:removeFact"]).toHaveBeenCalledWith({ id: "f2" });
  });
});
