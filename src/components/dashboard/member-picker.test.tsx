import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { apiError } from "@/lib/backend/api-error.stub";
import { MemberPicker } from "./member-picker";

// The one member picker (#683) against a fake answer from one of the `*Options` queries.
const people = [
  { ownerId: "u1", name: "Rania Putri", campus: "IPB University" },
  { ownerId: "u2", name: "Raka Saputra", campus: "Universitas Pakuan" },
];

function Picker({ onAdd, campus = true }: { onAdd: (ownerId: string) => Promise<unknown>; campus?: boolean }) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const found = term.length < 2 ? undefined : people.filter((row) => row.name.toLowerCase().includes(term)).map((row) => ({ ...row, campus: campus ? row.campus : null }));
  return <MemberPicker id="reviewer-search" label="Tambah penilai" noun="penilai" search={search} onSearchChange={setSearch} found={found} onAdd={onAdd}
    emptyText="Tidak ada member aktif dengan nama itu yang bisa ditambahkan." />;
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("MemberPicker", () => {
  it("names the picked member on the button, adds them, and says so", async () => {
    const onAdd = vi.fn(async () => null);
    const user = userEvent.setup();
    const { container } = render(<Picker onAdd={onAdd} />);
    const input = screen.getByRole("combobox", { name: "Tambah penilai" });
    await user.click(screen.getByRole("button", { name: "Jadikan penilai" }));
    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.getByText("Cari lalu pilih member yang akan dijadikan penilai.")).toBeTruthy();
    expect(input.getAttribute("aria-invalid")).toBe("true");

    await user.type(input, "ran");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Rania PutriIPB University"]);
    await user.click(screen.getByRole("option", { name: "Rania Putri" }));
    expect(input.getAttribute("aria-invalid")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Jadikan Rania Putri penilai" }));
    expect(onAdd).toHaveBeenCalledWith("u1");
    expect(screen.getByRole("status").textContent).toBe("Rania Putri ditambahkan sebagai penilai.");
    expect((input as HTMLInputElement).value).toBe("");
    expect(screen.getByRole("button", { name: "Jadikan penilai" })).toBeTruthy();
    const audit = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(audit.violations.map(({ id }) => id)).toEqual([]);
  });

  it("keeps the pick and shows the server's refusal on the field", async () => {
    const onAdd = vi.fn(async () => { throw apiError({ code: "VALIDATION", message: "Maksimal 10 penilai per tugas." }); });
    const user = userEvent.setup();
    render(<Picker onAdd={onAdd} />);
    const input = screen.getByRole("combobox", { name: "Tambah penilai" });
    await user.type(input, "raka");
    await user.click(screen.getByRole("option", { name: "Raka Saputra" }));
    await user.click(screen.getByRole("button", { name: "Jadikan Raka Saputra penilai" }));
    expect(screen.getByText("Maksimal 10 penilai per tugas.")).toBeTruthy();
    expect((input as HTMLInputElement).value).toBe("Raka Saputra");
    expect(screen.getByRole("button", { name: "Jadikan Raka Saputra penilai" })).toBeTruthy();
    expect(screen.queryByText(/ditambahkan sebagai/)).toBeNull();
  });

  it("shows only the name to viewers the server gives no campus", async () => {
    const user = userEvent.setup();
    render(<Picker onAdd={vi.fn(async () => null)} campus={false} />);
    await user.type(screen.getByRole("combobox", { name: "Tambah penilai" }), "ra");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Rania Putri", "Raka Saputra"]);
  });
});
