import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect, useReducer } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { pageSlice } from "@/lib/member-table";
import { GatheringDetail, GatheringsPage } from "./gatherings";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { keysFor } from "./viewer.testing";

// The gathering pages against a fake backend that serves three gatherings, one of them open, a page at a time.
const at = (value: string) => Date.parse(`${value}+07:00`);
const gathering = {
  _id: "g1", title: "Kumpul member November", startsAt: at("2026-11-21T09:00:00"), endsAt: at("2026-11-21T13:00:00"), venue: "Javano Coffee, Private Room 2",
  audience: ["member", "core", "bod"], status: "open", staff: true, helpers: [{ ownerId: "h1", name: "Sari Sekben" }], came: 2, absent: 1,
};
const checkIns = [
  { _id: "c2", ownerId: "u2", name: "Tamu", memberType: "member", division: null, checkedInAt: at("2026-11-21T09:20:00"), method: "manual", by: "Sari Sekben", outsideAudience: true },
  { _id: "c1", ownerId: "u1", name: "Rania Putri", memberType: "core", division: "Technical", checkedInAt: at("2026-11-21T09:05:00"), method: "scan", by: "Pemilik", outsideAudience: false },
];
const absent = { rows: [{ ownerId: "u3", name: "Bima Sakti", campus: "IPB University", memberType: "member", division: null }], more: false };
const card = (id: string, title: string, status: string, startsAt: string) =>
  ({ _id: id, title, startsAt: at(startsAt), endsAt: at(startsAt) + 2 * 3600000, venue: "Javano Coffee, Private Room 2", audience: ["member"], status, checkIns: 2, audienceSize: 3 });
const gatherings = [
  { ...card("g1", gathering.title, "open", "2026-11-21T09:00:00"), audience: gathering.audience, endsAt: gathering.endsAt },
  card("g2", "Rapat Core Team", "closed", "2026-11-10T19:00:00"),
  card("g3", "Kumpul member Desember", "draft", "2026-12-12T09:00:00"),
];

// The same arguments give the same object, as the query cache does.
const results = new Map<string, unknown>();
function serve(name: string, args: Record<string, unknown>) {
  const key = `${name}:${JSON.stringify(args)}`;
  if (!results.has(key)) results.set(key, ({
    "gatherings:list": () => {
      const term = String(args.search).toLowerCase();
      const found = gatherings.filter((row) => !term || row.title.toLowerCase().includes(term));
      const matching = args.status === "all" ? found : found.filter((row) => row.status === args.status);
      const slice = pageSlice(matching.length, Number(args.page), Number(args.pageSize));
      const counts = { all: found.length, draft: 0, open: 0, closed: 0 } as Record<string, number>;
      for (const row of found) counts[row.status] += 1;
      return { rows: matching.slice(slice.start, slice.end), counts, total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount };
    },
    "gatherings:get": () => {
      const term = String(args.search).toLowerCase();
      const matching = checkIns.filter((row) => !term || row.name.toLowerCase().includes(term));
      const slice = pageSlice(matching.length, Number(args.page), Number(args.pageSize));
      return { ...gathering, checkIns: { rows: matching.slice(slice.start, slice.end), total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount } };
    },
    "gatherings:absent": () => absent,
    // The members the server would add as door helpers (#683).
    "gatherings:helperOptions": () => [{ ownerId: "u5", name: "Dewi Lestari", campus: "IPB University" }],
  } as Record<string, () => unknown>)[name]());
  return results.get(key);
}
const mutations: Record<string, ReturnType<typeof vi.fn>> = {
  "gatherings:checkIn": vi.fn(async () => ({ result: "checkedIn", name: "Bima Sakti", checkedInAt: 1 })),
  "gatherings:setStatus": vi.fn(async () => null),
  "gatherings:setHelper": vi.fn(async () => null),
};
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: Record<string, unknown> | "skip") => args === "skip" ? undefined : serve(getFunctionName(ref), args),
  useMutation: (ref: FunctionReference<"mutation">) => mutations[getFunctionName(ref)] ?? vi.fn(async () => null),
  useBackend: () => ({ query: vi.fn(async () => []) }),
}));
// Next updates `useSearchParams` after pushState and replaceState; the fake does the same with an event.
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));

const viewer: DashboardViewer = { id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: "member", active: true, onboarded: true, permissions: keysFor("admin"), roles: ["Admin"], memberType: null, division: null, tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false };
const show = (node: React.ReactNode, extra: Partial<DashboardViewer> = {}) => render(<ViewerContext.Provider value={{ ...viewer, ...extra }}>{node}</ViewerContext.Provider>);
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};
const titles = () => screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);

beforeEach(() => {
  window.history.replaceState(null, "", "/dashboard/kehadiran");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); results.clear(); Object.values(mutations).forEach((fn) => fn.mockClear()); });

describe("gatherings", () => {
  it("lists gatherings with their time and venue, and lets staff create one", async () => {
    const { container } = show(<GatheringsPage />);
    const link = screen.getByRole("link", { name: /Kumpul member November/ });
    expect(link.textContent).toContain("Sab, 21 Nov 2026 · 09.00–13.00 WIB · Javano Coffee, Private Room 2");
    expect(screen.getByRole("button", { name: "Buat kegiatan" })).toBeTruthy();
    await accessible(container);
  });

  it("filters by status from the URL and its tabs, with each status's count (#685)", async () => {
    window.history.replaceState(null, "", "/dashboard/kehadiran?status=closed");
    show(<GatheringsPage />);
    const tabs = screen.getByRole("group", { name: "Status kegiatan" });
    expect(within(tabs).getAllByRole("button").map((tab) => tab.textContent)).toEqual(["Semua 3", "Draft 1", "Check-in dibuka 1", "Selesai 1"]);
    expect(titles()).toEqual(["Rapat Core Team"]);
    await userEvent.click(within(tabs).getByRole("button", { name: /Draft/ }));
    expect(window.location.search).toBe("?status=draft");
    expect(titles()).toEqual(["Kumpul member Desember"]);
    await userEvent.type(screen.getByRole("searchbox", { name: "Cari nama kegiatan atau tempat" }), "rapat");
    expect(await screen.findByText("Tidak ada kegiatan yang cocok.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Hapus pencarian dan filter" }));
    expect(window.location.search).toBe("");
    expect(titles()).toHaveLength(3);
  });

  it("is closed to members who run no door", () => {
    show(<GatheringsPage />, { role: "member", permissions: [] });
    expect(screen.getByText("Belum ada akses ke halaman ini.")).toBeTruthy();
  });

  it("shows who came, finds who has not by name, and checks them in by hand", async () => {
    window.history.replaceState(null, "", "/dashboard/kehadiran/g1");
    const { container } = show(<GatheringDetail id="g1" />);
    const came = screen.getByRole("region", { name: "Daftar hadir" });
    expect(within(came).getAllByRole("row").slice(1).map((tr) => tr.textContent)).toEqual([
      expect.stringContaining("TamuDi luar sasaran"), expect.stringContaining("Rania Putri"),
    ]);
    expect(within(came).getAllByRole("row")[2].textContent).toContain("09.05 WIB");
    expect(screen.getByRole("heading", { name: "1 anggota sasaran belum hadir" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Catat hadir" })).toBeNull();
    await userEvent.type(screen.getByRole("searchbox", { name: "Cari nama" }), "bima");
    await userEvent.click(screen.getByRole("button", { name: "Catat hadir" }));
    expect(mutations["gatherings:checkIn"]).toHaveBeenCalledWith({ id: "g1", ownerId: "u3" });
    expect((await screen.findByText("Bima Sakti tercatat hadir.")).getAttribute("role")).toBe("status");
    expect(screen.getByRole("heading", { name: "Penjaga pintu" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Tutup check-in" }));
    expect(mutations["gatherings:setStatus"]).toHaveBeenCalledWith({ id: "g1", status: "closed" });
    await accessible(container);
  });

  it("adds a member the server offers as a door helper, by name, and removes one (#683)", async () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = vi.fn();
    window.history.replaceState(null, "", "/dashboard/kehadiran/g1");
    const user = userEvent.setup();
    show(<GatheringDetail id="g1" />);
    const section = screen.getByRole("region", { name: "Penjaga pintu" });
    await user.type(within(section).getByRole("combobox", { name: "Tambah penjaga pintu" }), "de");
    await user.click(await screen.findByRole("option", { name: "Dewi Lestari" }));
    await user.click(within(section).getByRole("button", { name: "Jadikan Dewi Lestari penjaga pintu" }));
    expect(mutations["gatherings:setHelper"]).toHaveBeenCalledWith({ id: "g1", ownerId: "u5", helper: true });
    expect(within(section).getByRole("status").textContent).toBe("Dewi Lestari ditambahkan sebagai penjaga pintu.");
    await user.click(within(section).getByRole("button", { name: "Hapus Sari Sekben dari penjaga pintu" }));
    expect(mutations["gatherings:setHelper"]).toHaveBeenLastCalledWith({ id: "g1", ownerId: "h1", helper: false });
    vi.unstubAllGlobals();
  });

  it("searches who came, keeping the search in the URL (#685)", async () => {
    window.history.replaceState(null, "", "/dashboard/kehadiran/g1?q=rania");
    show(<GatheringDetail id="g1" />);
    expect(within(screen.getByRole("region", { name: "Daftar hadir" })).getAllByRole("row").slice(1).map((tr) => tr.textContent)).toEqual([expect.stringContaining("Rania Putri")]);
    expect(screen.getByRole("heading", { name: "2 hadir" })).toBeTruthy();
    await userEvent.clear(screen.getByRole("searchbox", { name: "Cari nama yang hadir" }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Cari nama yang hadir" }), "zaki");
    expect(await screen.findByText("Tidak ada yang cocok.")).toBeTruthy();
    expect(window.location.search).toBe("?q=zaki");
    await userEvent.click(screen.getByRole("button", { name: "Hapus pencarian" }));
    expect(window.location.search).toBe("");
  });

  it("gives a door helper the lists and manual check-in, but not the controls, helpers or CSV", async () => {
    window.history.replaceState(null, "", "/dashboard/kehadiran/g1");
    show(<GatheringDetail id="g1" />, { role: "member", permissions: [], doorHelper: true });
    await userEvent.type(screen.getByRole("searchbox", { name: "Cari nama" }), "bima");
    expect(screen.getByRole("button", { name: "Catat hadir" })).toBeTruthy();
    for (const name of ["Tutup check-in", "Unduh CSV", "Batalkan kehadiran Rania Putri"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Penjaga pintu" })).toBeNull();
  });
});
