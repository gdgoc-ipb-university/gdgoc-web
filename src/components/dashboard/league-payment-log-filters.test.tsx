import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { LogFilterDialog, dialogChips, noDialogFilters, type DialogFilters } from "./league-payment-log-filters";

// The payment log's filter dialog and its chips (#838).

afterEach(cleanup);

function Harness({ value, onApply }: { value: DialogFilters; onApply: (filters: DialogFilters) => void }) {
  const [open, setOpen] = useState(true);
  return <>
    <button type="button" onClick={() => setOpen(true)}>Filter</button>
    <LogFilterDialog open={open} value={value} onClose={() => setOpen(false)} onApply={(next) => { onApply(next); setOpen(false); }} />
  </>;
}

describe("the payment log's filter dialog", () => {
  it("keeps its choices as a draft until Terapkan, and Batal leaves the filters as they were", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const { container } = render(<Harness value={{ ...noDialogFilters, wave: "early" }} onApply={onApply} />);
    const dialog = screen.getByRole("dialog", { name: "Filter log pembayaran" });
    const group = (name: RegExp) => within(dialog).getByRole("radiogroup", { name });
    const names = (name: RegExp) => within(group(name)).getAllByRole("radio").map((radio) => radio.closest("label")?.textContent);
    expect((within(group(/^Gelombang/)).getByRole("radio", { name: "Gelombang awal" }) as HTMLInputElement).checked).toBe(true);
    expect(names(/^Kejadian/)).toContain("Webhook");
    expect(names(/^Cara bayar/)).toEqual(["Semua cara", "QRIS", "Virtual account", "VA BCA", "VA BNI", "VA BRI", "VA Mandiri", "VA Permata", "VA CIMB Niaga", "Transfer manual"]);
    const from = within(dialog).getByLabelText("Dari") as HTMLInputElement;
    expect([from.min, from.max]).toEqual(["2026-12-07", "2027-02-28"]);
    await user.click(within(group(/^Kategori/)).getByRole("radio", { name: "UI/UX Design" }));
    await user.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(onApply).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Filter" }));
    const again = screen.getByRole("dialog", { name: "Filter log pembayaran" });
    expect((within(again).getByRole("radio", { name: "UI/UX Design" }) as HTMLInputElement).checked).toBe(false);
    await user.click(within(again).getByRole("radio", { name: "Kedaluwarsa" }));
    fireEvent.change(within(again).getByLabelText("Sampai"), { target: { value: "2026-12-09" } });
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((violation) => violation.id)).toEqual([]);
    await user.click(within(again).getByRole("button", { name: "Terapkan" }));
    expect(onApply).toHaveBeenCalledWith({ ...noDialogFilters, kind: "expired", wave: "early", to: "2026-12-09" });
  });

  it("resets every choice at once, and offers it only when something is chosen", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(<Harness value={noDialogFilters} onApply={onApply} />);
    const reset = screen.getByRole("button", { name: "Atur ulang" }) as HTMLButtonElement;
    expect(reset.disabled).toBe(true);
    await user.click(screen.getByRole("radio", { name: "QRIS" }));
    expect(reset.disabled).toBe(false);
    await user.click(reset);
    expect((screen.getByRole("radio", { name: "Semua cara" }) as HTMLInputElement).checked).toBe(true);
    await user.click(screen.getByRole("button", { name: "Terapkan" }));
    expect(onApply).toHaveBeenCalledWith(noDialogFilters);
  });

  it("names each filter in a chip that clears only it", () => {
    const onClear = vi.fn();
    const chips = dialogChips({ kind: "webhook", method: "va:bni", wave: "regular", track: "uiux", from: "2026-12-08", to: "2026-12-09" }, onClear);
    expect(chips.map((chip) => chip.label)).toEqual(["Kejadian: Webhook", "Cara bayar: VA BNI", "Gelombang reguler", "Kategori: UI/UX Design", "Tanggal: 8 Des sampai 9 Des"]);
    chips[4].onClear();
    expect(onClear).toHaveBeenCalledWith({ from: "", to: "" });
    expect(dialogChips({ ...noDialogFilters, to: "2026-12-09" }, onClear).map((chip) => chip.label)).toEqual(["Tanggal: sampai 9 Des"]);
    expect(dialogChips({ ...noDialogFilters, from: "2026-12-09", to: "2026-12-09" }, onClear).map((chip) => chip.label)).toEqual(["Tanggal: 9 Des"]);
    expect(dialogChips(noDialogFilters, onClear)).toEqual([]);
  });
});
