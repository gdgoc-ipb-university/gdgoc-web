import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { LeagueReviewTeam } from "./team";

// One team's documents for a reviewer (#681), against a fake Convex.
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
vi.mock("convex/react", () => ({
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

  it("accepts all of a member's waiting documents at once", async () => {
    const user = userEvent.setup();
    render(<LeagueReviewTeam code="K7M2Q9XA" />);
    await user.click(within(member("Bima Sakti")).getByRole("button", { name: "Terima semua (2) milik Bima Sakti" }));
    expect(acceptMember).toHaveBeenCalledWith({ teamId: "team1", ownerId: "u1" });
    expect(within(member("Bima Sakti")).queryByRole("button", { name: /Terima semua/ })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("2 dokumen milik Bima Sakti diterima.");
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
