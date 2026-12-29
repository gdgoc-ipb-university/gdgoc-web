import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { LeagueReviewTeam } from "./team";

// One team's documents for a reviewer (#681), against a fake backend.
const at = Date.parse("2026-12-09T08:00:00+07:00");
const file = (id: string, review: string, extra: object = {}) => ({ _id: id, name: `${id}.jpg`, size: 734_003, format: "jpg", review, reason: null, uploadedAt: at, reviewedAt: null, reviewedBy: null, ...extra });
const docs = (files: [object | null, object | null, object | null]) => [
  { kind: "pelajar", label: "Bukti pelajar atau mahasiswa aktif", file: files[0] },
  { kind: "instagram", label: "Bukti mengikuti Instagram @gdgoc.ipb", file: files[1] },
  { kind: "twibbon", label: "Bukti unggahan twibbon", file: files[2] },
];
function teamData(extra: object = {}) {
  return {
    _id: "team1", name: "Garuda Works", code: "K7M2Q9XA", trackName: "Software Development", captainless: false, withdrawnAt: null, paid: true, accepted: false,
    progress: { needed: 6, accepted: 1, waiting: 3, again: 1, missing: 1, complete: false, submitted: false }, state: "waiting", own: false, next: "ZZZ999",
    members: [
      { _id: "m1", ownerId: "u1", name: "Bima Sakti", captain: true, you: false, memberPage: false, documents: docs([file("d1", "waiting"), file("d2", "accepted", { reviewedBy: "Aldio", reviewedAt: at }), file("d3", "waiting")]) },
      { _id: "m2", ownerId: "u2", name: "Citra Lestari", captain: false, you: false, memberPage: false, documents: docs([file("d4", "again", { reason: "Buram." }), null, file("d6", "waiting")]) },
    ],
    papers: [
      { _id: "w1", kind: "member", state: "waiting", member: "Citra Lestari", target: null, askedAt: at, decidedAt: null, reason: null },
      { _id: "w2", kind: "removal", state: "refused", member: "Bima Sakti", target: "Citra Lestari", askedAt: at, decidedAt: at, reason: "Belum ada bukti." },
    ],
    ...extra,
  };
}
let team: unknown;
const decide = vi.fn<(args: object) => Promise<null>>(async () => null);
const acceptMember = vi.fn<(args: object) => Promise<number>>(async () => 2);
const download = vi.fn<(args: object) => Promise<string>>(async () => "https://files.example/d1.jpg?sig");
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: () => undefined,
  useMutation: (ref: FunctionReference<"mutation">) => ({ "leagueDocuments:decide": decide, "leagueDocuments:acceptMember": acceptMember } as Record<string, unknown>)[getFunctionName(ref)],
  useAction: () => download,
}));
const { reloaded } = vi.hoisted(() => ({ reloaded: vi.fn() }));
vi.mock("../loaded-query", async (importOriginal) => ({
  ...await importOriginal<typeof import("../loaded-query")>(), useLoadedQuery: (_ref: unknown, args: unknown) => args === "skip" ? undefined : team, useReloadLoaded: () => reloaded,
}));
let reviewer = true;
vi.mock("../viewer", () => ({ useDashboardViewer: () => ({ permissions: reviewer ? ["league.documents.review"] : [] }), can: (viewer: { permissions: string[] }, key: string) => viewer.permissions.includes(key) }));

beforeEach(() => {
  team = teamData();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); reviewer = true; });

const member = (name: string) => screen.getByRole("region", { name });

describe("one team's documents for a reviewer", () => {
  it("shows each member's documents and where the team stands, and accepts one, moving to the next waiting", async () => {
    const user = userEvent.setup();
    const { container } = render(<LeagueReviewTeam code="k7m2q9xa" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Garuda Works");
    expect(screen.getByText(/1 dari 6 dokumen diterima · 3 menunggu · 1 diminta ulang · 1 belum diunggah/)).toBeTruthy();
    const bima = member("Bima Sakti");
    expect(within(bima).getAllByRole("listitem").map((item) => item.querySelector(".app-status")?.textContent)).toEqual(["Menunggu pemeriksaan", "Diterima", "Menunggu pemeriksaan"]);
    expect(within(bima).getByText("Diterima oleh Aldio, 9 Des 2026, 08.00 WIB.", { exact: false })).toBeTruthy();
    expect(within(member("Citra Lestari")).getByText(/Alasan: Buram\./)).toBeTruthy();
    expect(screen.getByText("Mengundurkan diri dari tim · Citra Lestari")).toBeTruthy();
    expect(screen.getByText("Kapten mengeluarkan anggota · Citra Lestari")).toBeTruthy();
    await user.click(within(bima).getByRole("button", { name: "Terima Bukti pelajar atau mahasiswa aktif · Bima Sakti" }));
    expect(decide).toHaveBeenCalledWith({ documentId: "d1", decision: "accepted" });
    expect(reloaded).toHaveBeenCalledTimes(1);
    // The document shows as accepted at once, and the next one still waiting takes the focus.
    expect(within(bima).getAllByRole("listitem")[0].querySelector(".app-status")?.textContent).toBe("Diterima");
    await waitFor(() => expect(document.activeElement).toBe(within(bima).getAllByRole("listitem")[2]));
    expect(screen.getByRole("status").textContent).toBe("Diterima: Bukti pelajar atau mahasiswa aktif · Bima Sakti.");
    const audit = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(audit.violations.map(({ id }) => id)).toEqual([]);
  });

  it("asks again with a preset reason the reviewer can edit, and needs one", async () => {
    const user = userEvent.setup();
    render(<LeagueReviewTeam code="K7M2Q9XA" />);
    const twibbon = within(member("Bima Sakti")).getAllByRole("listitem")[2];
    await user.click(within(twibbon).getByRole("button", { name: /^Minta ulang/ }));
    await user.click(within(twibbon).getByRole("button", { name: "Kirim permintaan" }));
    expect(within(twibbon).getByRole("alert").textContent).toBe("Tulis alasan supaya tim tahu apa yang perlu diperbaiki.");
    expect(decide).not.toHaveBeenCalled();
    await user.click(within(twibbon).getByRole("button", { name: "@gdgoc.ipb belum ditandai di unggahan twibbon." }));
    await user.type(within(twibbon).getByRole("textbox", { name: "Alasan minta ulang Bukti unggahan twibbon · Bima Sakti" }), " Tandai lalu unggah ulang.");
    await user.click(within(twibbon).getByRole("button", { name: "Kirim permintaan" }));
    expect(decide).toHaveBeenCalledWith({ documentId: "d3", decision: "again", reason: "@gdgoc.ipb belum ditandai di unggahan twibbon. Tandai lalu unggah ulang." });
  });

  it("accepts all of a member's waiting documents only after a confirmation that names them", async () => {
    const user = userEvent.setup();
    render(<LeagueReviewTeam code="K7M2Q9XA" />);
    // Bima has two waiting (d1, d3) and one accepted; Citra's waiting one (d6) is not his.
    await user.keyboard("j");
    await user.click(within(member("Bima Sakti")).getByRole("button", { name: "Terima semua (2) milik Bima Sakti" }));
    const dialog = screen.getByRole("alertdialog", { name: "Terima semua dokumen Bima Sakti?" });
    expect(dialog.textContent).toContain("menerima 2 dokumen milik Bima Sakti di tim Garuda Works");
    expect(dialog.textContent).toContain("Dokumen yang diminta ulang dan yang belum diunggah tidak diubah.");
    // Nothing is sent yet, a shortcut typed over the dialog does not reach the rows, and Batal closes it.
    await user.keyboard("a");
    expect(decide).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(decide).not.toHaveBeenCalled();
    expect(acceptMember).not.toHaveBeenCalled();
    await user.click(within(member("Bima Sakti")).getByRole("button", { name: "Terima semua (2) milik Bima Sakti" }));
    await user.click(screen.getByRole("button", { name: "Ya, terima 2 dokumen" }));
    await waitFor(() => expect(decide).toHaveBeenCalledTimes(2));
    expect(decide.mock.calls.map(([args]) => args)).toEqual([{ documentId: "d1", decision: "accepted" }, { documentId: "d3", decision: "accepted" }]);
    // The counted documents only, one decide each (acceptMember takes whatever waits at that moment).
    expect(acceptMember).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("2 dokumen milik Bima Sakti diterima."));
    expect(within(member("Bima Sakti")).queryByRole("button", { name: /Terima semua/ })).toBeNull();
    expect(within(member("Citra Lestari")).getByRole("button", { name: "Terima semua (1) milik Citra Lestari" })).toBeTruthy();
    expect(within(member("Citra Lestari")).getAllByRole("listitem").map((item) => item.querySelector(".app-status")?.textContent)).toEqual(["Diminta ulang", "Belum diunggah", "Menunggu pemeriksaan"]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("tells a member's tally when one of their documents was replaced meanwhile, under that member's name", async () => {
    const user = userEvent.setup();
    const replaced = Object.assign(new Error("refused"), { data: { code: "NOT_FOUND", message: "Dokumen ini sudah diganti atau dihapus. Muat ulang antrean." } });
    decide.mockImplementation(async (args) => { if ((args as { documentId: string }).documentId === "d3") throw replaced; return null; });
    render(<LeagueReviewTeam code="K7M2Q9XA" />);
    await user.click(within(member("Bima Sakti")).getByRole("button", { name: "Terima semua (2) milik Bima Sakti" }));
    await user.click(screen.getByRole("button", { name: "Ya, terima 2 dokumen" }));
    await waitFor(() => expect(within(member("Bima Sakti")).getByRole("alert").textContent).toBe("1 dokumen diterima, 1 gagal: Dokumen ini sudah diganti atau dihapus. Muat ulang antrean. Yang gagal masih menunggu pemeriksaan; muat ulang halaman lalu periksa lagi."));
    expect(screen.getByRole("status").textContent).toBe("1 dokumen milik Bima Sakti diterima, 1 gagal.");
    expect(within(member("Bima Sakti")).getByRole("button", { name: "Terima semua (1) milik Bima Sakti" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Terima semua yang menunggu \(3\)/ })).toBeNull();
    decide.mockReset(); decide.mockImplementation(async () => null);
  });

  it("accepts every waiting document of the team after a confirmation that counts them, and leaves the asked-again and missing ones", async () => {
    const user = userEvent.setup();
    render(<LeagueReviewTeam code="K7M2Q9XA" />);
    // Three documents wait: two of Bima's and one of Citra's. Citra's asked-again one (d4) and her missing one stay out.
    // A row is active (J), so an A typed while the dialog is open would accept it, if the shortcuts were not held back.
    await user.keyboard("j");
    await user.click(screen.getByRole("button", { name: "Terima semua yang menunggu (3)" }));
    const dialog = screen.getByRole("alertdialog", { name: "Terima semua dokumen yang menunggu?" });
    expect(dialog.textContent).toContain("menerima 3 dokumen dari 2 anggota tim Garuda Works");
    expect(dialog.textContent).toContain("Dokumen yang diminta ulang dan yang belum diunggah tidak diubah.");
    // Cancelling sends nothing, and the shortcuts do not reach the rows behind the dialog.
    await user.keyboard("a");
    await user.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(decide).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Terima semua yang menunggu (3)" }));
    await user.click(screen.getByRole("button", { name: "Ya, terima 3 dokumen" }));
    await waitFor(() => expect(decide).toHaveBeenCalledTimes(3));
    expect(decide.mock.calls.map(([args]) => args)).toEqual([
      { documentId: "d1", decision: "accepted" }, { documentId: "d3", decision: "accepted" }, { documentId: "d6", decision: "accepted" },
    ]);
    expect(acceptMember).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("3 dokumen diterima."));
    expect(screen.queryByRole("button", { name: /Terima semua yang menunggu/ })).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(within(member("Bima Sakti")).getAllByRole("listitem").map((item) => item.querySelector(".app-status")?.textContent)).toEqual(["Diterima", "Diterima", "Diterima"]);
    expect(within(member("Citra Lestari")).getAllByRole("listitem").map((item) => item.querySelector(".app-status")?.textContent)).toEqual(["Diminta ulang", "Belum diunggah", "Diterima"]);
    expect(reloaded).toHaveBeenCalled();
  });

  it("says how many went through when a document was replaced meanwhile, and leaves that one waiting", async () => {
    const user = userEvent.setup();
    const replaced = Object.assign(new Error("refused"), { data: { code: "NOT_FOUND", message: "Dokumen ini sudah diganti atau dihapus. Muat ulang antrean." } });
    decide.mockImplementation(async (args) => { if ((args as { documentId: string }).documentId === "d3") throw replaced; return null; });
    render(<LeagueReviewTeam code="K7M2Q9XA" />);
    await user.click(screen.getByRole("button", { name: "Terima semua yang menunggu (3)" }));
    await user.click(screen.getByRole("button", { name: "Ya, terima 3 dokumen" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("2 dokumen diterima, 1 gagal: Dokumen ini sudah diganti atau dihapus. Muat ulang antrean. Yang gagal masih menunggu pemeriksaan; muat ulang halaman lalu periksa lagi."));
    // The failure did not stop the rest: all three were tried, and the one that failed still waits and can be accepted again.
    expect(decide).toHaveBeenCalledTimes(3);
    expect(within(member("Bima Sakti")).getAllByRole("listitem").map((item) => item.querySelector(".app-status")?.textContent)).toEqual(["Diterima", "Diterima", "Menunggu pemeriksaan"]);
    expect(screen.getByRole("button", { name: "Terima semua yang menunggu (1)" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("2 dokumen diterima, 1 gagal.");
    decide.mockReset(); decide.mockImplementation(async () => null);
  });

  it("offers no team-wide accept for a reviewer's own team, a team that withdrew, or one with nothing waiting", () => {
    team = teamData({ own: true });
    render(<LeagueReviewTeam code="K7M2Q9XA" />);
    expect(screen.queryByRole("button", { name: /Terima semua yang menunggu/ })).toBeNull();
    cleanup();
    team = teamData({ withdrawnAt: at });
    render(<LeagueReviewTeam code="K7M2Q9XA" />);
    expect(screen.queryByRole("button", { name: /Terima semua yang menunggu/ })).toBeNull();
    cleanup();
    const reviewed = teamData();
    for (const person of (reviewed as { members: { documents: { file: { review: string } | null }[] }[] }).members) for (const item of person.documents) if (item.file) item.file.review = "accepted";
    team = reviewed;
    render(<LeagueReviewTeam code="K7M2Q9XA" />);
    expect(screen.queryByRole("button", { name: /Terima semua yang menunggu/ })).toBeNull();
  });

  it("moves with J and K, accepts with A, asks again with R, and previews with P", async () => {
    const user = userEvent.setup();
    render(<LeagueReviewTeam code="K7M2Q9XA" />);
    const rows = screen.getAllByRole("listitem").filter((item) => item.classList.contains("dash-review-doc"));
    await user.keyboard("j");
    expect(document.activeElement).toBe(rows[0]);
    await user.keyboard("jk");
    expect(document.activeElement).toBe(rows[0]);
    await user.keyboard("a");
    expect(decide).toHaveBeenLastCalledWith({ documentId: "d1", decision: "accepted" });
    await waitFor(() => expect(document.activeElement).toBe(rows[2]));
    await user.keyboard("r");
    expect(within(rows[2]).getByRole("textbox")).toBe(document.activeElement);
    // Typing a reason is not a shortcut.
    await user.keyboard("aj");
    expect(decide).toHaveBeenCalledTimes(1);
    await user.keyboard("{Escape}");
    await user.keyboard("p");
    const dialog = await screen.findByRole("dialog", { name: "Bukti unggahan twibbon · Bima Sakti" });
    expect(download).toHaveBeenCalledWith({ documentId: "d3", preview: true });
    expect((await within(dialog).findByRole("img", { name: "Bukti unggahan twibbon · Bima Sakti" })).getAttribute("src")).toBe("https://files.example/d1.jpg?sig");
  });

  it("shows a reviewer's own team without deciding, and a missing team", () => {
    team = teamData({ own: true });
    render(<LeagueReviewTeam code="K7M2Q9XA" />);
    expect(screen.getByText(/Ini timmu\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Terima/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Lihat/ })).toHaveLength(5);
    cleanup();
    team = null;
    render(<LeagueReviewTeam code="nope00" />);
    expect(screen.getByRole("heading", { name: "Tim tidak ditemukan." })).toBeTruthy();
    expect(screen.getByText(/Kode NOPE00/)).toBeTruthy();
  });

  it("is for reviewers only", () => {
    reviewer = false;
    render(<LeagueReviewTeam code="K7M2Q9XA" />);
    expect(screen.getByRole("heading", { name: "Belum ada akses ke halaman ini." })).toBeTruthy();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });
});
