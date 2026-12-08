import { useEffect, useReducer } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Select } from "../select";
import { ListChips, ListEmpty, ListSearch, StateTabs, useListParams, useServerPage } from "./list-tools";

// The list tools every staff list shares (#682), on a fake list whose state lives in the URL.

// Next updates `useSearchParams` after pushState and replaceState; the fake does the same with an event.
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/contoh",
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));

const spec = { state: ["waiting", "done", "all"], track: ["all", "uiux", "software"] } as const;
type Filters = { state: "waiting" | "done" | "all"; track: "all" | "uiux" | "software" };
const counts = { waiting: 4, done: 12, all: 16 };

/** A list whose server holds 16 rows and pulls a page past the end back to the last one. */
function Fake({ pageCount = 3 }: { pageCount?: number }) {
  const list = useListParams<Filters>(spec as unknown as { state: Filters["state"][]; track: Filters["track"][] });
  useServerPage(list, Math.min(list.state.page, pageCount));
  const { search, filters, page, pageSize } = list.state;
  return <>
    <ListSearch id="cari" label="Cari tim" value={list.input} onChange={list.setInput} />
    <StateTabs label="Status" value={filters.state} onChange={(value) => list.filter("state", value)}
      tabs={(["waiting", "done", "all"] as const).map((value) => ({ value, label: { waiting: "Menunggu", done: "Selesai", all: "Semua" }[value], count: counts[value] }))} />
    <p data-testid="state">{JSON.stringify({ search, filters, page, pageSize })}</p>
    <button type="button" onClick={() => list.turnPage(page + 1)}>Berikutnya</button>
    {search === "kosong" && <ListEmpty title="Tidak ada tim di sini." onReset={list.reset}>Tidak ada yang cocok.</ListEmpty>}
  </>;
}
const state = () => JSON.parse(screen.getByTestId("state").textContent!);

beforeEach(() => {
  window.history.replaceState(null, "", "/dashboard/contoh");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("staff list tools", () => {
  it("reads the list from the URL, leaving out defaults and unknown values", () => {
    window.history.replaceState(null, "", "/dashboard/contoh?q=rimba&state=done&track=nope&page=2&size=50");
    render(<Fake />);
    expect(state()).toEqual({ search: "rimba", filters: { state: "done", track: "all" }, page: 2, pageSize: 50 });
    expect((screen.getByRole("searchbox", { name: "Cari tim" }) as HTMLInputElement).value).toBe("rimba");
  });

  it("adds a history entry for a tab or a page, back to page 1 on a new tab, and shows each tab's count", async () => {
    const user = userEvent.setup();
    const { container } = render(<Fake />);
    expect(screen.getByRole("button", { name: "Menunggu 4" }).getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Berikutnya" }));
    expect(window.location.search).toBe("?page=2");
    await user.click(screen.getByRole("button", { name: "Selesai 12" }));
    expect(window.location.search).toBe("?state=done");
    expect(window.history.pushState).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Selesai 12" }).getAttribute("aria-pressed")).toBe("true");
    const audit = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(audit.violations.map(({ id }) => id)).toEqual([]);
  });

  it("searches 300 ms after the last key, replacing the history entry, from page 1", async () => {
    window.history.replaceState(null, "", "/dashboard/contoh?page=3");
    const user = userEvent.setup();
    render(<Fake />);
    await user.type(screen.getByRole("searchbox", { name: "Cari tim" }), "kopi");
    expect(state().search).toBe("");
    await waitFor(() => expect(window.location.search).toBe("?q=kopi"));
    expect(window.history.pushState).not.toHaveBeenCalled();
  });

  it("fades the edge that hides tabs, on either side as the row scrolls (#686)", () => {
    let left = 0;
    vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(500);
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(300);
    vi.spyOn(Element.prototype, "scrollLeft", "get").mockImplementation(() => left);
    render(<Fake />);
    const row = screen.getByRole("group", { name: "Status" });
    const edges = () => [row.hasAttribute("data-more-start"), row.hasAttribute("data-more-end")];
    expect(edges()).toEqual([false, true]);
    left = 100; fireEvent.scroll(row);
    expect(edges()).toEqual([true, true]);
    left = 200; fireEvent.scroll(row);
    expect(edges()).toEqual([true, false]);
  });

  it("follows a page the server pulled back, and clears search and filters from the empty state", async () => {
    window.history.replaceState(null, "", "/dashboard/contoh?q=kosong&track=uiux&page=9");
    const user = userEvent.setup();
    render(<Fake pageCount={2} />);
    expect(window.location.search).toBe("?q=kosong&track=uiux&page=2");
    await user.click(screen.getByRole("button", { name: "Hapus pencarian dan filter" }));
    expect(window.location.search).toBe("");
    expect((screen.getByRole("searchbox", { name: "Cari tim" }) as HTMLInputElement).value).toBe("");
  });

  it("shows a removable chip per filter in use, and \"Hapus semua\" once there are two (#786)", async () => {
    const user = userEvent.setup();
    const cleared: string[] = [];
    const chip = (key: string) => ({ key, label: `Kategori: ${key}`, onClear: () => cleared.push(key) });
    const { rerender, container } = render(<ListChips chips={[]} onClearAll={() => cleared.push("all")} />);
    expect(container.innerHTML).toBe("");
    rerender(<ListChips chips={[chip("UI/UX")]} onClearAll={() => cleared.push("all")} />);
    expect(screen.queryByRole("button", { name: "Hapus semua" })).toBeNull();
    rerender(<ListChips chips={[chip("UI/UX"), chip("Bisnis")]} onClearAll={() => cleared.push("all")} />);
    await user.click(screen.getByRole("button", { name: "Hapus filter Kategori: Bisnis" }));
    await user.click(screen.getByRole("button", { name: "Hapus semua" }));
    expect(cleared).toEqual(["Bisnis", "all"]);
  });

  it("counts an inline select's options in its list, never in the chosen value (#786)", async () => {
    const user = userEvent.setup();
    render(<Select variant="inline" label="Jenjang" value="all" onChange={() => {}} options={[{ value: "all", label: "Semua", count: 1200 }, { value: "school", label: "Siswa SMA/SMK", count: 0 }, { value: "mixed", label: "Campuran" }]} />);
    const trigger = screen.getByRole("button", { name: "Semua Jenjang" });
    expect(trigger.textContent).toBe("Semua");
    await user.click(trigger);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Semua1.200", "Siswa SMA/SMK0", "Campuran"]);
  });
});
