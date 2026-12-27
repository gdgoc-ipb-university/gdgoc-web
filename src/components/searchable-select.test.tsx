import { createRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { filterOptions, SearchableSelect, searchNote, type SearchOption } from "./searchable-select";

// The one searchable select (#682): typing, a server that answers later, nothing found, too little typed, clearing.
const people: SearchOption[] = [
  { id: "u1", label: "Rania Pratama", detail: "IPB University" },
  { id: "u2", label: "Raka Saputra", detail: "Universitas Pakuan" },
  { id: "u3", label: "Bima Sakti", detail: "IPB University" },
];

/** A picker that searches "the server" and adds what is picked, as the dashboard's member pickers do. */
function Picker({ loading = false, onPick }: { loading?: boolean; onPick: (option: SearchOption) => void }) {
  const [search, setSearch] = useState("");
  const options = search.trim().length < 2 || loading ? undefined : filterOptions(people, search);
  return <SearchableSelect id="pick" label="Tambah penilai" search={search} onSearchChange={setSearch} options={options}
    value={null} onChange={(option) => { if (option) { onPick(option); setSearch(""); } }} minSearch={2} emptyText="Tidak ada member aktif yang cocok." />;
}

/** A form field that keeps what was chosen. */
function Field({ initial = null }: { initial?: SearchOption | null }) {
  const [search, setSearch] = useState(initial?.label ?? "");
  const [value, setValue] = useState<SearchOption | null>(initial);
  return <form aria-label="Pengajar" onSubmit={(event) => event.preventDefault()}>
    <SearchableSelect label="Anggota" name="member" search={search} onSearchChange={setSearch} options={filterOptions(people, search)} value={value} onChange={setValue} menuTrigger="focus" />
    <output>{value?.id ?? "kosong"}</output>
  </form>;
}

/** What the list says to screen readers: its own status line, beside any React Aria announces. */
const announced = () => screen.getAllByRole("status").map((status) => status.textContent).find((text) => text?.endsWith(".") || text?.endsWith("…"));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("SearchableSelect", () => {
  it("places the list again once the dialog it opened in has stopped sliding", async () => {
    const user = userEvent.setup();
    let top = 600;
    const { promise: finished, resolve: stop } = Promise.withResolvers<void>();
    const { container } = render(<Picker onPick={() => {}} />);
    const field = container.querySelector(".search-select-control")!;
    field.getBoundingClientRect = () => new DOMRect(0, top, 300, 48);
    container.getAnimations = () => [{ finished, effect: null } as unknown as Animation];
    await user.type(screen.getByRole("combobox"), "ra");
    const place = () => { const { top, bottom } = document.querySelector<HTMLElement>(".search-select-popover")!.style; return { top, bottom }; };
    await waitFor(() => expect(Object.values(place()).join("")).toMatch(/px/));
    const before = place();
    top = 300;
    await act(async () => { stop(); await finished; });
    await waitFor(() => expect(place()).not.toEqual(before));
  });

  it("asks for more typing, then lists what matches with its detail, and picks with the keyboard", async () => {
    const onPick = vi.fn();
    const user = userEvent.setup();
    const { container } = render(<Picker onPick={onPick} />);
    const input = screen.getByRole("combobox", { name: "Tambah penilai" });
    await user.type(input, "r");
    expect(screen.getByRole("listbox").textContent).toBe("Ketik minimal 2 huruf untuk mencari.");
    await user.type(input, "a");
    const options = screen.getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["Rania PratamaIPB University", "Raka SaputraUniversitas Pakuan"]);
    expect(announced()).toBe("2 pilihan.");
    await user.type(input, "k");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onPick).toHaveBeenCalledWith(people[1]);
    expect((input as HTMLInputElement).value).toBe("");
    const audit = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(audit.violations.map(({ id }) => id)).toEqual([]);
  });

  it("says it is searching while the answer is on its way, and when nothing matches", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Picker loading onPick={vi.fn()} />);
    const input = screen.getByRole("combobox", { name: "Tambah penilai" });
    await user.type(input, "zz");
    expect(screen.getByRole("listbox").textContent).toBe("Mencari…");
    expect(announced()).toBe("Mencari…");
    rerender(<Picker onPick={vi.fn()} />);
    expect(screen.getByRole("listbox").textContent).toBe("Tidak ada member aktif yang cocok.");
    expect(announced()).toBe("Tidak ada member aktif yang cocok.");
  });

  it("keeps a choice, submits its id, and clears it with one button", async () => {
    const user = userEvent.setup();
    render(<Field />);
    const input = screen.getByRole("combobox", { name: "Anggota" });
    expect(screen.queryByRole("button", { name: "Kosongkan pencarian" })).toBeNull();
    await user.click(input);
    expect(screen.getAllByRole("option")).toHaveLength(3);
    await user.click(screen.getByRole("option", { name: /Bima Sakti/ }));
    expect((input as HTMLInputElement).value).toBe("Bima Sakti");
    expect(screen.getByText("u3")).toBeTruthy();
    expect(new FormData(screen.getByRole<HTMLFormElement>("form")).get("member")).toBe("u3");
    // Typing something else drops the choice.
    await user.type(input, "x");
    expect(screen.getByText("kosong")).toBeTruthy();
    await user.clear(input);
    await user.type(input, "bima");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(screen.getByText("u3")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Kosongkan pencarian" }));
    expect((input as HTMLInputElement).value).toBe("");
    expect(screen.getByText("kosong")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  it("shows a chosen value that the current results do not include", () => {
    render(<Field initial={{ id: "u9", label: "Laras Hakim", detail: "Telkom University" }} />);
    expect((screen.getByRole("combobox", { name: "Anggota" }) as HTMLInputElement).value).toBe("Laras Hakim");
    expect(screen.getByText("u9")).toBeTruthy();
  });
});

describe("searching a list on the page", () => {
  it("matches label or detail, ignoring case, and keeps at most the limit", () => {
    expect(filterOptions(people, "ipb").map((option) => option.id)).toEqual(["u1", "u3"]);
    expect(filterOptions(people, "  RAKA ").map((option) => option.id)).toEqual(["u2"]);
    expect(filterOptions(people, "", 2)).toHaveLength(2);
  });

  it("describes where the list stands", () => {
    expect(searchNote({ search: "a", options: undefined, minSearch: 2 }).text).toBe("Ketik minimal 2 huruf untuk mencari.");
    expect(searchNote({ search: "ab", options: undefined, minSearch: 2 })).toEqual({ text: "Mencari…", busy: true });
    expect(searchNote({ search: "ab", options: [] }).text).toBe("Tidak ada yang cocok.");
  });
  it("draws the onboarding look, passes the input's own props, and reads a detail's label to screen readers (#683)", async () => {
    const ref = createRef<HTMLInputElement>();
    const user = userEvent.setup();
    const discord = { id: "u1", label: "Sari Lestari", detail: "sari.dev", detailIcon: "discord", detailLabel: "Discord:" } as const;
    const { container } = render(<SearchableSelect look="onboarding" label="Kampus" required search="" onSearchChange={vi.fn()} options={[discord]} value={null}
      onChange={vi.fn()} inputRef={ref} enterKeyHint="next" maxLength={150} autoCapitalize="words" menuTrigger="focus" />);
    expect(container.querySelector(".onboard-combobox .onboard-combo-control input")).toBe(ref.current);
    expect(container.querySelector(".search-select-icon")).toBeNull();
    expect([ref.current!.getAttribute("enterkeyhint"), ref.current!.getAttribute("maxlength"), ref.current!.getAttribute("autocapitalize")]).toEqual(["next", "150", "words"]);
    await user.click(ref.current!);
    const option = screen.getByRole("option", { name: "Sari Lestari" });
    expect(option.className).toContain("onboard-combo-option");
    expect(option.textContent).toBe("Sari LestariDiscord: sari.dev");
    expect(option.querySelector("small svg")).toBeTruthy();
  });
});
