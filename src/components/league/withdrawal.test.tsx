import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { LeagueTeamArea } from "./team";

// Withdrawing from a registered team (#589), in the league's team area against a fake backend and a fake upload.
const paid = { amount: 81611, price: 79000, fee: 2611, paidAt: Date.parse("2026-12-08T09:00:00+07:00"), reference: "TL23456789ABCDEFGHJK", method: "qris" };
const team = (extra: object = {}) => ({
  _id: "t1", name: "Tim Hujan", track: "software", trackName: "Software Development", captain: false, inviteCode: null, trackLocked: false, accepted: false, withdrawnAt: null,
  works: { submittedAt: null, changed: false }, documents: { needed: 6, accepted: 0, waiting: 6, again: 0, missing: 0, complete: false, submitted: true }, standing: "complete", size: { min: 2, max: 4 },
  lock: null, registration: null, paid,
  members: [
    { _id: "m1", name: "Rania Putri", captain: true, you: false, joinedAt: 1, profile: true },
    { _id: "m2", name: "Bima Sakti", captain: false, you: true, joinedAt: 2, profile: true },
  ],
  ...extra,
});
const captainTeam = (extra: object = {}) => team({ captain: true, inviteCode: "ABCD2345", members: [{ _id: "m1", name: "Rania Putri", captain: true, you: true, joinedAt: 1, profile: true }, { _id: "m2", name: "Bima Sakti", captain: false, you: false, joinedAt: 2, profile: true }], ...extra });
const current = (extra: object = {}) => ({ locked: true, uploadsReady: true, captain: false, withdrawnAt: null, member: null, team: null, removals: [], ...extra });
const waiting = (extra: object = {}) => ({ _id: "w1", state: "waiting", reason: null, askedAt: Date.parse("2026-12-20T10:00:00+07:00"), decidedAt: null, by: "Bima Sakti", own: true, file: { name: "pernyataan.pdf", size: 204_800 }, ...extra });
// The captain's request to remove Bima (#672), as the captain sees it.
const removal = (extra: object = {}) => ({ ...waiting({ _id: "r1", by: "Rania Putri" }), member: "Bima Sakti", memberId: "m2", captainReason: "Tidak pernah ikut mengerjakan karya.", ...extra });

const queries: Record<string, unknown> = {};
const calls: [string, unknown][] = [];
const results: Record<string, unknown> = { "leagueWithdrawals:request": { withdrawalId: "w1", url: "https://bucket.example/put" }, "leagueWithdrawals:confirm": {}, "leagueWithdrawals:download": "https://bucket.example/get" };
const call = (ref: FunctionReference<"mutation" | "action">) => async (args: unknown) => { calls.push([getFunctionName(ref), args]); return results[getFunctionName(ref)] ?? null; };
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : queries[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => call(ref),
  useAction: (ref: FunctionReference<"action">) => call(ref),
}));
const put = vi.fn<(url: string, file: Blob, type: string, onProgress: (fraction: number) => void) => Promise<void>>(async () => {});
vi.mock("@/lib/upload", () => ({ putFile: (url: string, file: Blob, type: string, onProgress: (fraction: number) => void) => put(url, file, type, onProgress) }));

const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};
const show = (mine: object, withdrawals: object | undefined = current()) => {
  queries["league:mine"] = { eligible: true, team: mine }; queries["leagueWithdrawals:current"] = withdrawals;
  return render(<LeagueTeamArea invite={null} onInvite={() => {}} registration="open" />);
};
const panel = () => screen.getByRole("region", { name: "Tim Hujan" });
const pdf = (name = "pernyataan.pdf", size = 204_800, type = "application/pdf") => new File([new Uint8Array(size)], name, { type });

afterEach(() => { cleanup(); calls.length = 0; put.mockClear(); for (const key of Object.keys(queries)) delete queries[key]; });

describe("withdrawing from a registered team", () => {
  it("keeps Keluar dari tim and Keluarkan while the team is not registered", () => {
    show(captainTeam({ paid: null }), current({ locked: false, captain: true }));
    expect(within(panel()).getByRole("button", { name: "Keluar dari tim" })).toBeTruthy();
    expect(within(panel()).getByRole("button", { name: "Keluarkan" })).toBeTruthy();
    expect(within(panel()).queryByRole("button", { name: /engundurkan diri/ })).toBeNull();
  });

  it("gives a member of a registered team one quiet button, and a form with the template, the statement and the fee rule", async () => {
    const { container } = show(team());
    expect(within(panel()).queryByRole("button", { name: "Keluar dari tim" })).toBeNull();
    expect(within(panel()).queryByRole("button", { name: "Tim mengundurkan diri" })).toBeNull();
    const open = within(panel()).getByRole("button", { name: "Mengundurkan diri dari tim" });
    expect(open.className).toBe("text-button league-danger");
    fireEvent.click(open);
    const form = within(panel()).getByRole("form", { name: "Mengundurkan diri dari tim" });
    expect(document.activeElement?.textContent).toBe("Mengundurkan diri dari tim");
    expect(form.textContent).toContain("Biaya pendaftaran dan biaya layanan pembayaran tidak dikembalikan.");
    expect(within(form).getByRole("link", { name: "Template Surat Pernyataan Pengunduran Diri Anggota Tim" }).getAttribute("href")).toBe("https://ipb.link/berkas-tech-league");
    expect(form.textContent).toContain("PDF, maksimal 2 MB");
    await accessible(container);
    // Nothing is sent without a statement, or with a file that is not a PDF.
    fireEvent.click(within(form).getByRole("button", { name: "Ajukan pengunduran diri" }));
    expect(within(form).getByRole("alert").textContent).toBe("Pilih surat pernyataan yang sudah ditandatangani.");
    const input = within(form).getByLabelText(/Surat pernyataan pengunduran diri/);
    fireEvent.change(input, { target: { files: [pdf("surat.png", 1000, "image/png")] } });
    fireEvent.click(within(form).getByRole("button", { name: "Ajukan pengunduran diri" }));
    expect(within(form).getByRole("alert").textContent).toContain("PDF");
    expect(calls).toEqual([]);
    fireEvent.change(input, { target: { files: [pdf()] } });
    fireEvent.click(within(form).getByRole("button", { name: "Ajukan pengunduran diri" }));
    await waitFor(() => expect(calls).toEqual([["leagueWithdrawals:request", { kind: "member", name: "pernyataan.pdf", type: "application/pdf", size: 204_800 }], ["leagueWithdrawals:confirm", { withdrawalId: "w1" }]]));
    expect(put).toHaveBeenCalledWith("https://bucket.example/put", expect.any(File), "application/pdf", expect.any(Function));
    // "Batal" closes the form and gives focus back.
    fireEvent.click(within(form).getByRole("button", { name: "Batal" }));
    expect(within(panel()).queryByRole("form")).toBeNull();
    expect(document.activeElement?.textContent).toBe("Mengundurkan diri dari tim");
  });

  it("shows a waiting request with its statement and lets the one who asked take it back after a second click", async () => {
    const { container } = show(team(), current({ member: waiting() }));
    expect(panel().textContent).toContain("Menunggu konfirmasi panitia");
    expect(panel().textContent).toContain("diajukan Minggu, 20 Desember 2026, 10.00 WIB");
    expect(panel().textContent).toContain("pernyataan.pdf · 0,2 MB");
    expect(within(panel()).queryByRole("button", { name: "Mengundurkan diri dari tim" })).toBeNull();
    await accessible(container);
    fireEvent.click(within(panel()).getByRole("button", { name: "Batalkan pengajuan" }));
    expect(calls).toEqual([]);
    fireEvent.click(within(panel()).getByRole("button", { name: "Ya, batalkan" }));
    await waitFor(() => expect(calls).toEqual([["leagueWithdrawals:cancel", { withdrawalId: "w1" }]]));
  });

  it("shows why a request was refused and lets them ask again", () => {
    show(team(), current({ member: waiting({ state: "refused", reason: "Surat belum ditandatangani." }) }));
    expect(within(panel()).getByRole("status").textContent).toBe("Pengajuan pengunduran dirimu ditolak panitia. Alasan: Surat belum ditandatangani. Kamu bisa mengajukan lagi.");
    expect(within(panel()).getByRole("button", { name: "Mengundurkan diri dari tim" })).toBeTruthy();
  });

  it("gives the captain the team's withdrawal, behind a box to tick", async () => {
    const { container } = show(captainTeam(), current({ captain: true }));
    expect(within(panel()).getByRole("button", { name: "Jadikan kapten" })).toBeTruthy();
    expect(within(panel()).queryByRole("button", { name: "Mengundurkan diri dari tim" })).toBeNull();
    expect(panel().textContent).toContain("Untuk keluar sendiri, serahkan peran kapten ke anggota lain dulu.");
    fireEvent.click(within(panel()).getByRole("button", { name: "Tim mengundurkan diri" }));
    const form = within(panel()).getByRole("form", { name: "Tim mengundurkan diri" });
    expect(within(form).getByRole("link", { name: "Template Surat Pernyataan Pengunduran Tim" }).getAttribute("href")).toBe("https://ipb.link/berkas-tech-league");
    expect(form.textContent).toContain("Biaya pendaftaran dan biaya layanan pembayaran tidak dikembalikan.");
    await accessible(container);
    fireEvent.change(within(form).getByLabelText(/Surat pernyataan pengunduran diri/), { target: { files: [pdf()] } });
    fireEvent.click(within(form).getByRole("button", { name: "Ajukan pengunduran diri" }));
    expect(within(form).getByRole("alert").textContent).toBe("Centang pernyataan di atas tombol untuk mengajukan.");
    expect(calls).toEqual([]);
    fireEvent.click(within(form).getByRole("checkbox", { name: "Saya kapten Tim Hujan dan mengajukan pengunduran diri seluruh tim." }));
    fireEvent.click(within(form).getByRole("button", { name: "Ajukan pengunduran diri" }));
    await waitFor(() => expect(calls.map(([name]) => name)).toEqual(["leagueWithdrawals:request", "leagueWithdrawals:confirm"]));
    expect(calls[0][1]).toMatchObject({ kind: "team" });
  });

  describe("a captain's request to remove a member (#672, D28)", () => {
    const bima = () => within(panel()).getAllByRole("listitem").find((item) => item.textContent?.includes("Bima Sakti"))!;

    it("opens a form naming the member, asks for the reason and the statement, and sends both with the member", async () => {
      const { container } = show(captainTeam(), current({ captain: true }));
      expect(panel().textContent).toContain("Timmu sudah terdaftar, jadi mengeluarkan anggota perlu alasan dan surat pernyataan yang dikonfirmasi panitia.");
      fireEvent.click(within(bima()).getByRole("button", { name: "Keluarkan" }));
      const form = within(panel()).getByRole("form", { name: "Keluarkan Bima Sakti" });
      expect(document.activeElement?.textContent).toBe("Keluarkan Bima Sakti");
      expect(within(bima()).queryByRole("button", { name: "Keluarkan" })).toBeNull();
      expect(form.textContent).toContain("Kalau dikonfirmasi, Bima Sakti keluar dari Tim Hujan, dokumen pendaftarannya ikut terhapus, dan kode undangan diganti. Sampai saat itu ia tetap anggota tim.");
      expect(form.textContent).not.toContain("tidak dikembalikan");
      // No template from Program & Development yet: the hint says what the statement holds instead.
      expect(within(form).queryByRole("link")).toBeNull();
      expect(form.textContent).toContain("Tulis nama anggota yang dikeluarkan, alasannya, dan tanda tanganmu sebagai kapten, lalu simpan sebagai PDF.");
      await accessible(container);

      const reason = within(form).getByLabelText(/Alasan mengeluarkan Bima Sakti/);
      fireEvent.click(within(form).getByRole("button", { name: "Ajukan ke panitia" }));
      expect(within(form).getByRole("alert").textContent).toBe("Tulis alasan mengeluarkan anggota ini.");
      expect(reason.getAttribute("aria-invalid")).toBe("true");
      expect(document.activeElement).toBe(reason);
      fireEvent.change(reason, { target: { value: "Tidak pernah ikut mengerjakan karya." } });
      fireEvent.click(within(form).getByRole("button", { name: "Ajukan ke panitia" }));
      expect(within(form).getByRole("alert").textContent).toBe("Pilih surat pernyataan yang sudah ditandatangani.");
      expect(reason.getAttribute("aria-invalid")).toBe("false");
      expect(within(form).getByLabelText(/Surat pernyataan pengeluaran anggota/).getAttribute("aria-invalid")).toBe("true");
      expect(calls).toEqual([]);

      fireEvent.change(within(form).getByLabelText(/Surat pernyataan pengeluaran anggota/), { target: { files: [pdf()] } });
      fireEvent.click(within(form).getByRole("button", { name: "Ajukan ke panitia" }));
      await waitFor(() => expect(calls).toEqual([
        ["leagueWithdrawals:request", { kind: "removal", name: "pernyataan.pdf", type: "application/pdf", size: 204_800, memberId: "m2", reason: "Tidak pernah ikut mengerjakan karya." }],
        ["leagueWithdrawals:confirm", { withdrawalId: "w1" }],
      ]));
      await waitFor(() => expect(within(panel()).queryByRole("form")).toBeNull());
    });

    it("closes with Batal and gives focus back to that member's Keluarkan", async () => {
      show(captainTeam(), current({ captain: true }));
      fireEvent.click(within(bima()).getByRole("button", { name: "Keluarkan" }));
      fireEvent.click(within(panel()).getByRole("button", { name: "Batal" }));
      expect(within(panel()).queryByRole("form")).toBeNull();
      await waitFor(() => expect(document.activeElement).toBe(within(bima()).getByRole("button", { name: "Keluarkan" })));
    });

    it("marks a member with a waiting request, shows it with the reason, and lets the captain take it back", async () => {
      const { container } = show(captainTeam(), current({ captain: true, removals: [removal()] }));
      expect(within(bima()).getByText("Diajukan keluar")).toBeTruthy();
      expect(within(bima()).queryByRole("button", { name: "Keluarkan" })).toBeNull();
      expect(panel().textContent).toContain("Pengeluaran Bima Sakti diajukan Minggu, 20 Desember 2026, 10.00 WIB. Sampai panitia mengonfirmasi, Bima Sakti tetap anggota tim.");
      expect(panel().textContent).toContain("Alasanmu: Tidak pernah ikut mengerjakan karya.");
      expect(within(panel()).getByRole("button", { name: "Unduh surat pengeluaran Bima Sakti" })).toBeTruthy();
      await accessible(container);
      fireEvent.click(within(panel()).getByRole("button", { name: "Batalkan pengajuan mengeluarkan Bima Sakti" }));
      expect(calls).toEqual([]);
      fireEvent.click(within(panel()).getByRole("button", { name: "Ya, batalkan" }));
      await waitFor(() => expect(calls).toEqual([["leagueWithdrawals:cancel", { withdrawalId: "r1" }]]));
    });

    it("shows the committee's refusal with its reason and offers Keluarkan again, and nothing about a member who has left", () => {
      show(captainTeam(), current({ captain: true, removals: [
        removal({ state: "refused", reason: "Surat belum ditandatangani." }),
        removal({ _id: "r2", state: "refused", reason: "Sudah keluar.", member: "Citra Dewi", memberId: null }),
      ] }));
      expect(within(panel()).getByRole("status").textContent).toBe("Pengajuan mengeluarkan Bima Sakti ditolak panitia. Alasan: Surat belum ditandatangani. Kamu bisa mengajukan lagi.");
      expect(within(bima()).getByRole("button", { name: "Keluarkan" })).toBeTruthy();
      expect(panel().textContent).not.toContain("Citra Dewi");
    });

    it("tells the member a request to remove them waits, without the reason, and keeps their own withdrawal", async () => {
      const { container } = show(team(), current({ removals: [removal({ own: false, file: null, captainReason: null })] }));
      expect(within(panel()).getByRole("status").textContent).toBe("Kapten timmu meminta panitia mengeluarkanmu dari tim. Diajukan Minggu, 20 Desember 2026, 10.00 WIB. Sampai panitia mengonfirmasi, kamu tetap anggota tim ini.");
      expect(panel().textContent).not.toContain("Diajukan keluar");
      expect(within(panel()).queryByRole("button", { name: "Keluarkan" })).toBeNull();
      expect(within(panel()).getByRole("button", { name: "Mengundurkan diri dari tim" })).toBeTruthy();
      await accessible(container);
    });
  });

  describe("the resignation letter template (#656)", () => {
    const memberTemplate = { name: "Template Surat Pernyataan Pengunduran Diri Anggota Tim", href: "https://ipb.link/berkas-tech-league" };
    const teamTemplate = { name: "Template Surat Pernyataan Pengunduran Tim", href: "https://ipb.link/berkas-tech-league" };
    const links = () => within(panel()).queryAllByRole("link").filter((link) => /^Template Surat Pernyataan Pengunduran/.test(link.textContent ?? "")).map((link) => ({ name: link.textContent?.trim(), href: link.getAttribute("href"), target: link.getAttribute("target") }));
    // Registered and not yet paid: "Daftar" pressed, its deadline to pay still ahead.
    const unpaid = { paid: null, lock: { wave: "regular", price: 79000, payBy: Date.now() + 86_400_000, lockedAt: Date.now() } };

    it.each([
      ["a member of a paid team", () => show(team()), memberTemplate],
      ["the captain of a paid team", () => show(captainTeam(), current({ captain: true })), teamTemplate],
      ["a member of a registered team that has not paid yet", () => show(team(unpaid)), memberTemplate],
      ["the captain of a registered team that has not paid yet", () => show(captainTeam(unpaid), current({ captain: true })), teamTemplate],
    ])("shows %s their template before anything is opened, opening in a new tab", async (_who, mount, template) => {
      const { container } = mount();
      expect(links()).toEqual([{ ...template, target: "_blank" }]);
      await accessible(container);
    });

    it("shows none on a team that is not registered, where Keluar dari tim applies", () => {
      show(team({ paid: null }), current({ locked: false }));
      expect(within(panel()).getByRole("button", { name: "Keluar dari tim" })).toBeTruthy();
      expect(links()).toEqual([]);
      cleanup();
      show(captainTeam({ paid: null }), current({ locked: false, captain: true }));
      expect(links()).toEqual([]);
    });

    it("shows none while the request waits or once the team has withdrawn, and again after a refusal", () => {
      show(team(), current({ member: waiting() }));
      expect(links()).toEqual([]);
      cleanup();
      const at = Date.parse("2026-12-21T09:00:00+07:00");
      show(captainTeam({ withdrawnAt: at }), current({ captain: true, withdrawnAt: at }));
      expect(links()).toEqual([]);
      cleanup();
      show(captainTeam(), current({ captain: true, team: waiting({ state: "refused", reason: "Belum bermeterai." }) }));
      expect(links()).toEqual([{ ...teamTemplate, target: "_blank" }]);
    });
  });

  it("tells teammates the captain asked to withdraw the team, and everyone once the committee confirmed it", () => {
    show(team(), current({ team: waiting({ own: false, file: null, by: "Rania Putri" }) }));
    expect(within(panel()).getByRole("status").textContent).toBe("Kapten timmu mengajukan pengunduran diri tim. Menunggu konfirmasi panitia.");
    expect(within(panel()).queryByRole("button", { name: "Batalkan pengajuan" })).toBeNull();
    cleanup();
    const at = Date.parse("2026-12-21T09:00:00+07:00");
    show(team({ withdrawnAt: at }), current({ withdrawnAt: at }));
    expect(within(panel()).getByRole("status").textContent).toContain("Tim Hujan mengundurkan diri. Panitia mengonfirmasinya Senin, 21 Desember 2026, 09.00 WIB.");
    expect(within(panel()).queryByRole("button", { name: /engundurkan diri|Keluar dari tim/ })).toBeNull();
  });
});
