import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { LeagueWithdrawals } from "./league-withdrawals";

// The staff's withdrawal requests (#589) against a fake Convex.
const row = (extra: object = {}) => ({
  _id: "w1", kind: "member", state: "waiting", reason: null, askedAt: Date.parse("2026-12-20T10:00:00+07:00"), name: "pernyataan.pdf", size: 204_800, member: "Bima Sakti",
  team: { name: "Tim Hujan", code: "K7M2Q9XA", trackName: "Software Development", paid: true, members: 3 }, decidedAt: null, decidedBy: null, ...extra,
});
let rows: object[] | undefined = [];
const calls: [string, unknown][] = [];
const call = (ref: FunctionReference<"mutation" | "action">) => async (args: unknown) => { calls.push([getFunctionName(ref), args]); return getFunctionName(ref) === "leagueWithdrawals:download" ? "https://bucket.example/get" : null; };
vi.mock("convex/react", () => ({
  useQuery: () => rows,
  useMutation: (ref: FunctionReference<"mutation">) => call(ref),
  useAction: (ref: FunctionReference<"action">) => call(ref),
}));
// The page's lists load once (#471); here they read the same fake as `useQuery`, and `reloaded` records each reload.
const { reloaded } = vi.hoisted(() => ({ reloaded: vi.fn() }));
vi.mock("./loaded-query", async (importOriginal) => {
  const { useQuery } = await import("convex/react");
  return { ...await importOriginal<typeof import("./loaded-query")>(), useLoadedQuery: useQuery, useReloadLoaded: () => reloaded };
});
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};
afterEach(() => { cleanup(); reloaded.mockClear(); calls.length = 0; vi.unstubAllGlobals(); });

describe("Tech League withdrawals for staff", () => {
  it("says when nothing waits, and that no fee is returned", () => {
    rows = [];
    render(<LeagueWithdrawals />);
    const section = screen.getByRole("region", { name: "Pengunduran diri" });
    expect(section.textContent).toContain("Tidak ada pengajuan yang menunggu.");
    expect(section.textContent).toContain("Biaya pendaftaran tidak dikembalikan.");
    expect(within(section).queryByRole("listitem")).toBeNull();
  });

  it("shows a captain's request to remove a member with the member, the captain's reason, and what confirming does (#672)", async () => {
    rows = [row({ kind: "removal", member: "Rania Putri", target: "Bima Sakti", captainReason: "Tidak pernah ikut mengerjakan karya." })];
    const { container } = render(<LeagueWithdrawals />);
    const item = screen.getByRole("listitem");
    expect(within(item).getByRole("heading").textContent).toBe("Kapten mengeluarkan anggota · Bima Sakti");
    expect(item.textContent).toContain("diajukan Rania Putri (kapten)");
    expect(item.textContent).toContain("Alasan kapten: Tidak pernah ikut mengerjakan karya.");
    fireEvent.click(within(item).getByRole("button", { name: "Konfirmasi Kapten mengeluarkan anggota · Bima Sakti" }));
    expect(within(item).getByRole("group").textContent).toContain("Bima Sakti dikeluarkan dari Tim Hujan, dan dokumen pendaftarannya dihapus. Kode undangan tim diganti.");
    await accessible(container);
    fireEvent.click(within(item).getByRole("button", { name: "Ya, konfirmasi" }));
    await waitFor(() => expect(calls).toEqual([["leagueWithdrawals:decide", { withdrawalId: "w1", decision: "confirmed" }]]));
  });

  it("confirms a member's request only after a second click that says what happens", async () => {
    rows = [row()];
    const { container } = render(<LeagueWithdrawals />);
    const item = screen.getByRole("listitem");
    expect(item.textContent).toContain("Anggota mengundurkan diri · Bima Sakti");
    expect(item.textContent).toContain("Tim Hujan K7M2Q9XA · Software Development · 3 anggota · lunas · diajukan Bima Sakti, 20 Des 2026, 10.00 WIB");
    await accessible(container);
    fireEvent.click(within(item).getByRole("button", { name: "Konfirmasi Anggota mengundurkan diri · Bima Sakti" }));
    expect(calls).toEqual([]);
    expect(within(item).getByRole("group", { name: "Konfirmasi Anggota mengundurkan diri · Bima Sakti" }).textContent).toContain("Bima Sakti dikeluarkan dari Tim Hujan, dan dokumen pendaftarannya dihapus.");
    fireEvent.click(within(item).getByRole("button", { name: "Ya, konfirmasi" }));
    await waitFor(() => expect(calls).toEqual([["leagueWithdrawals:decide", { withdrawalId: "w1", decision: "confirmed" }]]));
    await waitFor(() => expect(reloaded).toHaveBeenCalledTimes(1));
  });

  it("refuses only with a reason, and opens the statement through the signed link", async () => {
    rows = [row({ kind: "team", member: "Rania Putri" })];
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    const { container } = render(<LeagueWithdrawals />);
    const item = screen.getByRole("listitem");
    expect(item.textContent).toContain("Tim mengundurkan diri · Tim Hujan");
    fireEvent.click(within(item).getByRole("button", { name: /^Unduh/ }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://bucket.example/get"));
    calls.length = 0;
    fireEvent.click(within(item).getByRole("button", { name: /^Tolak/ }));
    await accessible(container);
    fireEvent.click(within(item).getByRole("button", { name: "Kirim penolakan" }));
    expect(within(item).getByRole("alert").textContent).toBe("Tulis alasan supaya pengaju tahu kenapa ditolak.");
    expect(calls).toEqual([]);
    fireEvent.change(within(item).getByLabelText("Alasan menolak"), { target: { value: "Surat belum ditandatangani." } });
    fireEvent.click(within(item).getByRole("button", { name: "Kirim penolakan" }));
    await waitFor(() => expect(calls).toEqual([["leagueWithdrawals:decide", { withdrawalId: "w1", decision: "refused", reason: "Surat belum ditandatangani." }]]));
  });

  it("shows a decided request with who decided and why, and no buttons to decide again", () => {
    rows = [row({ state: "refused", reason: "Surat belum ditandatangani.", decidedAt: Date.parse("2026-12-21T09:00:00+07:00"), decidedBy: "Panitia Uji" })];
    render(<LeagueWithdrawals />);
    const item = screen.getByRole("listitem");
    expect(item.textContent).toContain("Ditolak oleh Panitia Uji, 21 Des 2026, 09.00 WIB. Alasan: Surat belum ditandatangani.");
    expect(within(item).queryByRole("button", { name: /Konfirmasi|Tolak/ })).toBeNull();
  });
});
