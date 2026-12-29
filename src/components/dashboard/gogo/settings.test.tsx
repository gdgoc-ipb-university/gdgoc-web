import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { channelFilters, inChannelFilter, type ChannelFilter } from "@/lib/gogo";
import { matchesSearch, pageOf } from "@/lib/list-params";
import { GogoTeachers } from "./teachers";
import { GogoChannels } from "./channels";
import { ViewerContext, type DashboardViewer } from "../viewer";
import { keysFor } from "../viewer.testing";

const teacherId = "123456789012345678";
let results: Record<string, unknown> = {};
const mutations: Record<string, ReturnType<typeof vi.fn>> = {
  "gogo:allowTeacher": vi.fn(async () => null), "gogo:removeTeacher": vi.fn(async () => null),
  "gogo:saveChannel": vi.fn(async () => null), "gogo:resetChannels": vi.fn(async () => null),
};
// A result may be a fake server (#787) that answers each set of arguments; each set gives the same object, as the query cache
// does, so the kept result settles. `asked` records the arguments the page sent.
const answers = new WeakMap<object, Map<string, unknown>>();
const asked: Record<string, unknown>[] = [];
function answer(result: unknown, args: Record<string, unknown>) {
  if (typeof result !== "function") return result;
  asked.push(args);
  if (!answers.has(result)) answers.set(result, new Map());
  const pages = answers.get(result)!, key = JSON.stringify(args);
  if (!pages.has(key)) pages.set(key, result(args));
  return pages.get(key);
}
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: "skip" | Record<string, unknown>) => (args === "skip" ? undefined : answer(results[getFunctionName(ref)], args)),
  useMutation: (ref: FunctionReference<"mutation">) => mutations[getFunctionName(ref)],
}));

const viewer: DashboardViewer = { id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: "owner", active: true, onboarded: true, permissions: keysFor("owner"), roles: [], memberType: "core", division: "Technical", tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false };
const show = (ui: React.ReactNode, extra: Partial<DashboardViewer> = {}) => render(<ViewerContext.Provider value={{ ...viewer, ...extra }}>{ui}</ViewerContext.Provider>);
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

// Next updates `useSearchParams` after pushState and replaceState; the fake does the same with an event.
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));
beforeEach(() => {
  window.history.replaceState(null, "", "/dashboard/gogo");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); results = {}; asked.length = 0; Object.values(mutations).forEach((fn) => fn.mockClear()); });

type Teacher = { discordId: string; name: string | null; allowedAt: number; allowedBy: { via: string; name: string | null } };
type Page = { search: string; page: number; pageSize: number };
/** The server's page of teachers: found by name or Discord ID, in the order given. */
const teachersOf = (list: Teacher[]) => ({ search, page, pageSize }: Page) => {
  const shown = pageOf(list.filter((teacher) => matchesSearch(search, teacher.name, teacher.discordId)), page, pageSize);
  return { rows: shown.rows, all: list.length, total: shown.total, page: shown.page, pageSize: shown.pageSize, pageCount: shown.pageCount };
};
const teachers = teachersOf([
  { discordId: teacherId, name: "Raka Wibisono", allowedAt: 1, allowedBy: { via: "discord", name: "Admin Server" } },
  { discordId: "223456789012345678", name: null, allowedAt: 2, allowedBy: { via: "dashboard", name: "Nadia" } },
]);

// Who may change the teachers comes with the overview (#673): owners and Moderator Discord.
const manages = { "gogo:overview": { canManageTeachers: true } };
const sees = { "gogo:overview": { canManageTeachers: false } };

describe("Pengajar", () => {
  it("lists teachers with who allowed them, and is accessible", async () => {
    results = { ...manages, "gogo:teachers": teachers };
    const { container } = show(<GogoTeachers />);
    const rows = within(screen.getByRole("region", { name: "Pengajar Gogo" })).getAllByRole("row").slice(1);
    expect(rows[0].textContent).toContain("di Discord oleh Admin Server");
    expect(rows[1].textContent).toContain("Tanpa nama");
    expect(rows[1].textContent).toContain("di dashboard oleh Nadia");
    await accessible(container);
  });

  it("lets owners search members who linked Discord by name or Discord username and allow one", async () => {
    results = { ...manages, "gogo:teachers": teachers, "gogo:teacherCandidates": [{ discordId: "323456789012345678", name: "Sari Lestari", username: "sari.dev" }] };
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = vi.fn();
    show(<GogoTeachers />);
    const search = screen.getByRole("combobox", { name: "Cari anggota" });
    expect(search.getAttribute("placeholder")).toBe("Nama atau username Discord");
    await userEvent.type(search, "sari.d");
    // The Discord username tells namesakes apart (#673), named for screen readers.
    const option = await screen.findByRole("option", { name: "Sari Lestari" });
    expect(option.textContent).toBe("Sari LestariDiscord: sari.dev");
    expect(document.getElementById(option.getAttribute("aria-describedby")!)?.textContent).toBe("Discord: sari.dev");
    await userEvent.click(option);
    expect((search as HTMLInputElement).value).toBe("Sari Lestari");
    await userEvent.click(screen.getByRole("button", { name: "Izinkan" }));
    expect(mutations["gogo:allowTeacher"]).toHaveBeenCalledWith({ discordId: "323456789012345678" });
  });

  it("lets owners allow by Discord id and remove after a confirmation", async () => {
    results = { ...manages, "gogo:teachers": teachers };
    show(<GogoTeachers />);
    await userEvent.type(screen.getByLabelText("Atau ID Discord"), "12345");
    await userEvent.click(screen.getByRole("button", { name: "Izinkan" }));
    expect(screen.getByRole("alert").textContent).toContain("17 sampai 20 angka");
    expect(mutations["gogo:allowTeacher"]).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByLabelText("Atau ID Discord"));
    await userEvent.type(screen.getByLabelText("Atau ID Discord"), "423456789012345678");
    await userEvent.click(screen.getByRole("button", { name: "Izinkan" }));
    expect(mutations["gogo:allowTeacher"]).toHaveBeenCalledWith({ discordId: "423456789012345678" });

    await userEvent.click(screen.getByRole("button", { name: "Hapus pengajar Raka Wibisono" }));
    await userEvent.click(within(await screen.findByRole("alertdialog", { name: "Hapus pengajar ini?" })).getByRole("button", { name: "Hapus" }));
    expect(mutations["gogo:removeTeacher"]).toHaveBeenCalledWith({ discordId: teacherId });
  });

  it("shows admins the list without the controls", () => {
    results = { ...sees, "gogo:teachers": teachers };
    show(<GogoTeachers />, { role: "member" });
    expect(screen.queryByRole("button", { name: "Izinkan" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Hapus pengajar/ })).toBeNull();
    expect(screen.getByText(/Hanya pemilik dan moderator Discord/)).toBeTruthy();
  });

  it("gives a Moderator Discord who isn't staff the controls (#673)", () => {
    results = { ...manages, "gogo:teachers": teachers };
    show(<GogoTeachers />, { role: "member" });
    expect(screen.getByRole("button", { name: "Izinkan" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Hapus pengajar/ })).toHaveLength(2);
  });

  it("finds a teacher by name or Discord ID, kept in the URL, and clears the search when nothing matches (#685)", async () => {
    results = { ...sees, "gogo:teachers": teachers };
    window.history.replaceState(null, "", "/dashboard/gogo/pengajar?q=raka");
    const { container } = show(<GogoTeachers />);
    const names = () => within(screen.getByRole("region", { name: "Pengajar Gogo" })).getAllByRole("row").slice(1).map((row) => row.querySelector("strong")!.textContent);
    expect(names()).toEqual(["Raka Wibisono"]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Cari nama atau ID Discord pengajar" }), { target: { value: "22345" } });
    await waitFor(() => expect(window.location.search).toBe("?q=22345"));
    expect(names()).toEqual(["Tanpa nama"]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Cari nama atau ID Discord pengajar" }), { target: { value: "sari" } });
    expect((await screen.findByRole("heading", { name: "Tidak ada pengajar yang cocok." })).parentElement!.textContent).toContain("Tidak ada nama atau ID Discord pengajar yang cocok dengan “sari”.");
    await accessible(container);
    await userEvent.click(screen.getByRole("button", { name: "Hapus pencarian" }));
    expect(window.location.search).toBe("");
    expect(names()).toHaveLength(2);
  });

  it("asks the server for a page of teachers at a time, and follows it back from a page past the end (#787)", async () => {
    const many = Array.from({ length: 12 }, (_, index) => ({ discordId: `1234567890123456${String(index).padStart(2, "0")}`, name: `Pengajar ${index + 1}`, allowedAt: 100 - index, allowedBy: { via: "dashboard", name: "Nadia" } }));
    results = { ...sees, "gogo:teachers": teachersOf(many) };
    window.history.replaceState(null, "", "/dashboard/gogo/pengajar?size=10&page=5");
    const { container } = show(<GogoTeachers />);
    const names = () => within(screen.getByRole("region", { name: "Pengajar Gogo" })).getAllByRole("row").slice(1).map((row) => row.querySelector("strong")!.textContent);
    expect(asked[0]).toEqual({ search: "", page: 5, pageSize: 10 });
    await waitFor(() => expect(window.location.search).toBe("?page=2&size=10"));
    expect(names()).toEqual(["Pengajar 11", "Pengajar 12"]);
    expect(screen.getByRole("heading", { name: /^Pengajar yang diizinkan/ }).textContent).toBe("Pengajar yang diizinkan 12");
    expect(screen.getByText(/^Menampilkan/).textContent).toBe("Menampilkan 11–12 dari 12 pengajar");
    await accessible(container);
    await userEvent.click(screen.getByRole("button", { name: "Halaman sebelumnya" }));
    expect(window.location.search).toBe("?size=10");
    expect(names()).toHaveLength(10);
    // A search goes back to the first page, and the count above stays every teacher.
    fireEvent.change(screen.getByRole("searchbox", { name: "Cari nama atau ID Discord pengajar" }), { target: { value: "pengajar 1" } });
    await waitFor(() => expect(asked.at(-1)).toEqual({ search: "pengajar 1", page: 1, pageSize: 10 }));
    expect(names()).toEqual(["Pengajar 1", "Pengajar 10", "Pengajar 11", "Pengajar 12"]);
    expect(screen.getByRole("heading", { name: /^Pengajar yang diizinkan/ }).textContent).toBe("Pengajar yang diizinkan 12");
    expect(screen.queryByRole("navigation", { name: "Halaman pengajar" })).toBeNull();
  });
});

const channel = { channelId: "1571107405788618853", name: "ngobrol", category: "Komunitas", envChat: true, reads: true, chimes: true, liveliness: "normal", paused: false, pausedUntil: null as number | null };
/** The server's page of channels: found by name or category, on the tab or kept there, with each tab's count. */
const channelsOf = (configured: boolean, list: (typeof channel)[]) => ({ search, show, keep, now, page, pageSize }: Page & { show: ChannelFilter; keep: string[]; now: number }) => {
  const found = list.filter((row) => matchesSearch(search.replace(/^#/, ""), row.name, row.category));
  const shown = pageOf(found.filter((row) => inChannelFilter(row, show, now) || keep.includes(row.channelId)), page, pageSize);
  const counts = Object.fromEntries(channelFilters.map((value) => [value, found.filter((row) => inChannelFilter(row, value, now)).length]));
  return { configured, all: list.length, counts, rows: shown.rows, total: shown.total, page: shown.page, pageSize: shown.pageSize, pageCount: shown.pageCount };
};

describe("Channel", () => {
  it("says the environment decides until staff save, and shows each channel's env value", async () => {
    results = { "gogo:channels": channelsOf(false, [channel, { ...channel, channelId: "2", name: "info", envChat: false, reads: false }]) };
    const { container } = show(<GogoChannels />);
    expect(screen.queryByRole("button", { name: "Kembali ke env" })).toBeNull();
    const rows = within(screen.getByRole("region", { name: "Channel Gogo" })).getAllByRole("row").slice(1);
    expect(rows[0].textContent).toContain("Dibaca menurut env");
    expect(rows[1].textContent).toContain("Tidak ada di env");
    expect((within(rows[1]).getByRole("checkbox", { name: "Ikut nimbrung di #info" }) as HTMLInputElement).disabled).toBe(true);
    await accessible(container);
  });

  it("saves a change with the row's other settings", async () => {
    results = { "gogo:channels": channelsOf(true, [channel]) };
    show(<GogoChannels />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Ikut nimbrung di #ngobrol" }));
    expect(mutations["gogo:saveChannel"]).toHaveBeenCalledWith({ channelId: channel.channelId, reads: true, chimes: false, liveliness: "normal", paused: false, pausedUntil: null });
  });

  it("shows a pause end and hands the choice back to the environment after a confirmation", async () => {
    const until = Date.now() + 3_600_000;
    results = { "gogo:channels": channelsOf(true, [{ ...channel, paused: true, pausedUntil: until }]) };
    show(<GogoChannels />);
    expect(screen.getByText(/Dijeda sampai/, { selector: ".select-value, .select-value *" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Kembali ke env" }));
    await userEvent.click(within(await screen.findByRole("alertdialog", { name: "Kembali ke env?" })).getByRole("button", { name: "Kembali ke env" }));
    expect(mutations["gogo:resetChannels"]).toHaveBeenCalledWith({});
  });

  const three = [channel, { ...channel, channelId: "2", name: "info", envChat: false, reads: false }, { ...channel, channelId: "3", name: "pengumuman", paused: true }];

  it("shows the channels by tab with counts and by name or category, all in the URL (#685)", async () => {
    results = { "gogo:channels": channelsOf(true, three) };
    window.history.replaceState(null, "", "/dashboard/gogo/channel?show=read");
    const { container } = show(<GogoChannels />);
    const names = () => within(screen.getByRole("region", { name: "Channel Gogo" })).getAllByRole("row").slice(1).map((row) => row.querySelector("strong")!.textContent);
    expect([...screen.getByRole("group", { name: "Channel yang ditampilkan" }).querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Semua 3", "Dibaca 2", "Tidak dibaca 1", "Dijeda 1"]);
    expect(names()).toEqual(["#ngobrol", "#pengumuman"]);
    await userEvent.click(screen.getByRole("button", { name: /^Dijeda/ }));
    expect(window.location.search).toBe("?show=paused");
    expect(names()).toEqual(["#pengumuman"]);
    await accessible(container);
    fireEvent.change(screen.getByRole("searchbox", { name: "Cari channel atau kategori" }), { target: { value: "#info" } });
    await waitFor(() => expect(window.location.search).toBe("?q=%23info&show=paused"));
    expect(screen.getByRole("heading", { name: "Tidak ada channel yang cocok." }).parentElement!.textContent).toContain("Tidak ada channel atau kategori yang cocok dengan “#info” di tab “Dijeda”.");
    await userEvent.click(screen.getByRole("button", { name: /^Semua/ }));
    expect(names()).toEqual(["#info"]);
  });

  it("keeps a channel changed under a tab in its place until the tab changes (#685)", async () => {
    results = { "gogo:channels": channelsOf(true, three) };
    window.history.replaceState(null, "", "/dashboard/gogo/channel?show=read");
    const { rerender } = show(<GogoChannels />);
    const names = () => within(screen.getByRole("region", { name: "Channel Gogo" })).getAllByRole("row").slice(1).map((row) => row.querySelector("strong")!.textContent);
    await userEvent.click(screen.getByRole("checkbox", { name: "Baca #ngobrol" }));
    expect(mutations["gogo:saveChannel"]).toHaveBeenCalledWith(expect.objectContaining({ channelId: channel.channelId, reads: false }));
    results = { "gogo:channels": channelsOf(true, [{ ...channel, reads: false }, ...three.slice(1)]) };
    rerender(<ViewerContext.Provider value={viewer}><GogoChannels /></ViewerContext.Provider>);
    expect(names()).toEqual(["#ngobrol", "#pengumuman"]);
    expect(screen.getByRole("button", { name: /^Dibaca/ }).textContent).toBe("Dibaca 1");
    await userEvent.click(screen.getByRole("button", { name: /^Tidak dibaca/ }));
    expect(names()).toEqual(["#ngobrol", "#info"]);
    await userEvent.click(screen.getByRole("button", { name: /^Dibaca/ }));
    expect(names()).toEqual(["#pengumuman"]);
  });

  it("asks the server for a page of channels at a time with the tab, search and kept channels, and follows it back from a page past the end (#787)", async () => {
    const many = Array.from({ length: 30 }, (_, index) => ({ ...channel, channelId: String(100 + index), name: `kanal-${index + 1}`, reads: index % 3 !== 0 }));
    results = { "gogo:channels": channelsOf(true, many) };
    window.history.replaceState(null, "", "/dashboard/gogo/channel?show=read&size=10&page=4");
    const { container } = show(<GogoChannels />);
    const names = () => within(screen.getByRole("region", { name: "Channel Gogo" })).getAllByRole("row").slice(1).map((row) => row.querySelector("strong")!.textContent);
    expect(asked[0]).toMatchObject({ search: "", show: "read", keep: [], page: 4, pageSize: 10 });
    await waitFor(() => expect(window.location.search).toBe("?show=read&page=2&size=10"));
    expect(names()).toEqual(["#kanal-17", "#kanal-18", "#kanal-20", "#kanal-21", "#kanal-23", "#kanal-24", "#kanal-26", "#kanal-27", "#kanal-29", "#kanal-30"]);
    expect([...screen.getByRole("group", { name: "Channel yang ditampilkan" }).querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Semua 30", "Dibaca 20", "Tidak dibaca 10", "Dijeda 0"]);
    expect(screen.getByText(/^Menampilkan/).textContent).toBe("Menampilkan 11–20 dari 20 channel");
    await accessible(container);
    // A channel changed on the tab is sent along with the next query, and stays on its page.
    await userEvent.click(screen.getByRole("checkbox", { name: "Baca #kanal-17" }));
    expect(asked.at(-1)).toMatchObject({ show: "read", keep: [many[16].channelId], page: 2 });
    await userEvent.click(screen.getByRole("button", { name: "Halaman 1" }));
    expect(window.location.search).toBe("?show=read&size=10");
    expect(asked.at(-1)).toMatchObject({ show: "read", keep: [many[16].channelId], page: 1 });
    await userEvent.click(screen.getByRole("button", { name: /^Tidak dibaca/ }));
    expect(asked.at(-1)).toMatchObject({ show: "unread", keep: [], page: 1 });
  });

  it("says when a tab is empty", () => {
    results = { "gogo:channels": channelsOf(true, [channel]) };
    window.history.replaceState(null, "", "/dashboard/gogo/channel?show=paused");
    show(<GogoChannels />);
    expect(screen.getByRole("heading", { name: "Tidak ada channel yang dijeda." })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hapus pencarian dan filter" })).toBeNull();
  });
});
