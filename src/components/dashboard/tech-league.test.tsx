import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFunctionName, type FunctionReference } from "convex/server";
import { TechLeagueTeams } from "./tech-league";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { keysFor } from "./viewer.testing";

// The staff view of Tech League teams and the registration import against a fake Convex.
const team = (id: string, name: string, code: string, track: string, trackName: string, captain: { name: string; email: string } | null, extra: object = {}) => ({
  _id: id, name, code, track, trackName, standing: "complete", accepted: false, documents: { needed: 6, accepted: 0, waiting: 0, again: 0, missing: 6, complete: false, submitted: false }, createdAt: 1, submittedAt: null, registration: null, lock: null, captain,
  members: captain ? [{ ownerId: `${id}-c`, name: captain.name, captain: true, member: true }, { ownerId: `${id}-m`, name: "Bima Sakti", captain: false, member: false }] : [], ...extra,
});
const teams = [
  team("t1", "Tim Hujan", "ABC234", "software", "Software Development", { name: "Rania Putri", email: "rania@example.com" }),
  team("t2", "Tim Pelangi", "XYZ789", "uiux", "UI/UX Design", { name: "Sari Dewi", email: "sari@example.com" }, { registration: { paid: true, importedAt: 1 }, accepted: true }),
  team("t3", "Tim Kabut", "KMN456", "business", "Business Plan", null, { standing: "flagged", registration: { paid: false, importedAt: 1 } }),
  team("t4", "Tim Senja", "PQR567", "software", "Software Development", { name: "Dewi Lestari", email: "dewi@example.com" },
    { lock: { wave: "early", price: null, lockedAt: Date.parse("2026-12-07T09:30:00+07:00"), payBy: Date.parse("2099-12-12T23:59:59.999+07:00"), guidebookAccepted: false } }),
];
const importRegistrations = vi.fn(async (args: { rows: unknown[] }) => ({ registered: args.rows.length, updated: 0, unchanged: 0, unmatched: [] }));
vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : ({ "league:staffTeams": teams } as Record<string, unknown>)[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => ({ "league:importRegistrations": importRegistrations } as Record<string, unknown>)[getFunctionName(ref)] ?? vi.fn(async () => null),
}));
// The page's lists load once (#471); here they read the same fake as `useQuery`, and `reloaded` records each reload.
const { reloaded } = vi.hoisted(() => ({ reloaded: vi.fn() }));
vi.mock("./loaded-query", async (importOriginal) => {
  const { useQuery } = await import("convex/react");
  return { ...await importOriginal<typeof import("./loaded-query")>(), useLoadedQuery: useQuery, useReloadLoaded: () => reloaded };
});

const viewer: DashboardViewer = { id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: "admin", active: true, onboarded: true, permissions: keysFor("admin"), roles: ["Admin"], memberType: null, division: null, tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false };
const show = (role: DashboardViewer["role"] = "admin") => render(<ViewerContext.Provider value={{ ...viewer, role, permissions: keysFor(role) }}><TechLeagueTeams /></ViewerContext.Provider>);

afterEach(() => { cleanup(); reloaded.mockClear(); importRegistrations.mockClear(); });

describe("Tech League for staff", () => {
  it("lists teams by track with the captain's email as the only contact", () => {
    show();
    const table = screen.getByRole("table");
    const [, kabut, hujan, senja, pelangi] = within(table).getAllByRole("row");
    expect(kabut.textContent).toContain("Tanpa kapten");
    expect(hujan.textContent).toContain("rania@example.com");
    expect(hujan.textContent).toContain("Belum terdaftar");
    // Registration documents (#520): how many are accepted, or "Diterima" once the team is paid and all are.
    expect(hujan.textContent).toContain("Dokumen 0/6");
    expect(pelangi.textContent).toContain("Diterima");
    expect(pelangi.textContent).toContain("Terdaftar");
    expect(table.textContent).not.toContain("bima");
    // "Daftar"'s lock (#459): wave, price, when (here before the guidebook was linked) and the deadline to pay.
    expect(senja.textContent).toContain("Menunggu pembayaran");
    expect(senja.textContent).toContain("Gelombang awal · Harga belum ditetapkan · didaftarkan 2026-12-07 09:30 WIB, sebelum guidebook terbit · bayar sebelum 2099-12-12 23:59 WIB");
    // Only members link to a member page (#458).
    expect(within(hujan).getByRole("link", { name: "Rania Putri" }).getAttribute("href")).toBe("/dashboard/anggota/t1-c");
    expect(within(hujan).queryByRole("link", { name: "Bima Sakti" })).toBeNull();
  });

  it("is for staff only", () => {
    show("member");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("previews an import before saving, lists unmatched rows, and sends only the changes", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Impor pendaftaran" }));
    await userEvent.click(screen.getByRole("textbox", { name: "Atau tempel sel dari Google Sheets" }));
    await userEvent.paste("Timestamp\tEmail Ketua\tStatus Pembayaran\n1\trania@example.com\tLunas\n2\tsari@example.com\tLunas\n3\tbima@example.com\tLunas");
    await userEvent.click(screen.getByRole("button", { name: "Baca data" }));
    const summary = screen.getAllByRole("status").find((node) => node.textContent?.includes("tidak cocok"))!;
    expect(summary.textContent).toContain("1 tim baru terdaftar · 0 diperbarui · 1 sudah sama · 1 tidak cocok");
    expect(summary.textContent).toContain("Baris 4, bima@example.com: Tidak ada tim dengan kapten beremail ini.");
    expect(importRegistrations).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Simpan 1 tim" }));
    expect(importRegistrations).toHaveBeenCalledWith({ rows: [{ email: "rania@example.com", paid: true }] });
    expect(await screen.findByText(/Impor selesai: 1 tim baru terdaftar/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Selesai" }));
    expect(reloaded).toHaveBeenCalledTimes(1);
  });
});
