import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { LeagueWorks } from "./league-works";

// What teams handed in, for staff (#180), against a fake Convex.
const at = (iso: string) => Date.parse(iso);
const file = (field: string, name: string) => ({ field, uploadId: `u-${field}`, name, size: 2 * 1024 * 1024, type: "application/pdf", sha256: "ab".repeat(32), uploadedAt: 1 });
const works = {
  links: [{ field: "repositori", url: "https://github.com/tim/proyek" }, { field: "aplikasi", url: "https://tim.example.com" }, { field: "video", url: "https://youtu.be/abc" }],
  files: [file("proposal", "proposal.pdf"), file("poster", "poster.png"), file("orisinalitas", "surat.pdf")],
};
const handed = {
  _id: "t1", name: "Tim Hujan", code: "ABC234", track: "software", trackName: "Software Development", versions: 2, draftChanged: true, at: at("2027-01-05T20:00:00+07:00"),
  draft: { revision: 9, updatedAt: at("2027-01-05T20:00:00+07:00"), ...works },
  final: { version: 2, receipt: "KR23456789AB", submittedAt: at("2027-01-04T21:30:00+07:00"), submittedBy: "Rania Putri", draftRevision: 8, ...works },
};
const drafting = {
  _id: "t2", name: "Tim Pelangi", code: "XYZ789", track: "business", trackName: "Business Plan", versions: 0, draftChanged: false, at: at("2026-12-22T09:00:00+07:00"),
  draft: { revision: 1, updatedAt: at("2026-12-22T09:00:00+07:00"), links: [], files: [file("proposal", "rencana.pdf")] }, final: null,
};
let rows: unknown;
const download = vi.fn<(args: { uploadId: string }) => Promise<string>>(async () => { throw new ConvexError({ code: "NOT_FOUND", message: "Berkas tidak ditemukan." }); });
vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">) => ({ "leagueSubmissions:staffSubmissions": rows } as Record<string, unknown>)[getFunctionName(ref)],
  useAction: () => download,
}));

afterEach(() => { cleanup(); download.mockClear(); });

describe("Tech League works for staff", () => {
  it("lists each team with a draft or a submitted version and when, with its links and files", async () => {
    rows = [handed, drafting];
    const { container } = render(<LeagueWorks />);
    expect(screen.getByText("1 tim sudah mengumpulkan, 1 masih draf. Tautan unduhan berlaku 5 menit, dan setiap unduhan tercatat di riwayat akses.")).toBeTruthy();
    const [first, second] = within(screen.getByRole("list")).getAllByRole("group");
    expect(first.querySelector("summary")!.textContent).toBe("Tim Hujan ABC234 Software DevelopmentTerkumpul, versi 22027-01-04 21:30 WIB");
    expect(second.querySelector("summary")!.textContent).toBe("Tim Pelangi XYZ789 Business PlanDraf2026-12-22 09:00 WIB");
    await userEvent.click(first.querySelector("summary")!);
    expect(first.textContent).toContain("Versi 2 dari 2, dikumpulkan 2027-01-04 21:30 WIB oleh Rania Putri. Nomor tanda terima KR23456789AB.");
    expect(first.textContent).toContain("Draf tim berubah lagi pada 2027-01-05 20:00 WIB dan belum dikumpulkan.");
    expect(within(first).getByRole("link", { name: "https://github.com/tim/proyek" }).getAttribute("href")).toBe("https://github.com/tim/proyek");
    expect(first.textContent).toContain(`proposal.pdf · 2 MB`);
    expect(first.textContent).toContain(`SHA-256 ${"ab".repeat(32)}`);
    await userEvent.click(second.querySelector("summary")!);
    expect(second.textContent).toContain("Belum dikumpulkan. Draf terakhir disimpan 2026-12-22 09:00 WIB.");
    expect(second.textContent).toContain("rencana.pdf");
    expect(second.textContent).toContain("Belum diisi");
    expect((await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it("asks the server for a download address per file, and says when it fails", async () => {
    rows = [handed];
    render(<LeagueWorks />);
    await userEvent.click(screen.getByText("Tim Hujan"));
    await userEvent.click(screen.getByRole("button", { name: "Unduh Poster karya" }));
    expect(download).toHaveBeenCalledWith({ uploadId: "u-poster" });
    expect((await screen.findByRole("alert")).textContent).toBe("Berkas tidak ditemukan.");
  });

  it("says so while no team has saved anything", () => {
    rows = [];
    render(<LeagueWorks />);
    expect(screen.getByRole("heading", { name: "Belum ada karya." })).toBeTruthy();
  });
});
