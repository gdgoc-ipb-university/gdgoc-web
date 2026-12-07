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
const earlier = { version: 1, receipt: "KRAAAAAAAAAA", submittedAt: at("2027-01-02T10:00:00+07:00"), submittedBy: "Rania Putri", draftRevision: 0, links: works.links, files: [file("proposal", "proposal-lama.pdf"), ...works.files.slice(1)] };
const handed = {
  _id: "t1", name: "Tim Hujan", code: "ABC234", track: "software", trackName: "Software Development", at: at("2027-01-04T21:30:00+07:00"),
  final: { version: 2, receipt: "KR23456789AB", submittedAt: at("2027-01-04T21:30:00+07:00"), submittedBy: "Rania Putri", draftRevision: 0, ...works }, history: [earlier],
};
const once = {
  _id: "t2", name: "Tim Pelangi", code: "XYZ789", track: "software", trackName: "Software Development", at: at("2026-12-22T09:00:00+07:00"),
  final: { ...earlier, receipt: "KRCCCCCCCCCC", submittedAt: at("2026-12-22T09:00:00+07:00"), submittedBy: "Dimas Pratama" }, history: [],
};
let rows: unknown;
const download = vi.fn<(args: { uploadId: string }) => Promise<string>>(async () => { throw new ConvexError({ code: "NOT_FOUND", message: "Berkas tidak ditemukan." }); });
vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">) => ({ "leagueSubmissions:staffSubmissions": rows } as Record<string, unknown>)[getFunctionName(ref)],
  useAction: () => download,
}));
// The page's lists load once (#471); here they read the same fake as `useQuery`, and `reloaded` records each reload.
const { reloaded } = vi.hoisted(() => ({ reloaded: vi.fn() }));
vi.mock("./loaded-query", async (importOriginal) => {
  const { useQuery } = await import("convex/react");
  return { ...await importOriginal<typeof import("./loaded-query")>(), useLoadedQuery: useQuery, useReloadLoaded: () => reloaded };
});

afterEach(() => { cleanup(); reloaded.mockClear(); download.mockClear(); });

describe("Tech League works for staff", () => {
  it("lists each team's current submission and when, and keeps the earlier saves behind Riwayat", async () => {
    rows = [handed, once];
    const { container } = render(<LeagueWorks />);
    expect(screen.getByText(/^2 tim sudah mengumpulkan\./)).toBeTruthy();
    const [first, second, ...rest] = [...container.querySelectorAll<HTMLElement>(".dash-league-works > li")];
    expect(rest).toEqual([]);
    expect(first.querySelector("summary")!.textContent).toBe("Tim Hujan ABC234 Software DevelopmentTerkumpul, diubah 1 kali4 Jan 2027, 21.30 WIB");
    expect(second.querySelector("summary")!.textContent).toBe("Tim Pelangi XYZ789 Software DevelopmentTerkumpul22 Des 2026, 09.00 WIB");
    await userEvent.click(first.querySelector("summary")!);
    expect(first.textContent).toContain("Terakhir diubah 4 Jan 2027, 21.30 WIB oleh Rania Putri. Nomor tanda terima KR23456789AB. Diubah 1 kali sejak pertama dikumpulkan.");
    expect(within(first).getAllByRole("link", { name: "https://github.com/tim/proyek" })[0].getAttribute("href")).toBe("https://github.com/tim/proyek");
    expect(first.textContent).toContain(`proposal.pdf · 2 MB`);
    expect(first.textContent).toContain(`SHA-256 ${"ab".repeat(32)}`);
    expect(first.textContent).not.toMatch(/[Vv]ersi|[Dd]raf/);
    // The history is closed until staff open it.
    const history = first.querySelector("details details") as HTMLDetailsElement;
    expect(history.open).toBe(false);
    expect(history.querySelector("summary")!.textContent).toBe("Riwayat (1 simpanan sebelumnya)");
    await userEvent.click(history.querySelector("summary")!);
    expect(history.textContent).toContain("2 Jan 2027, 10.00 WIB oleh Rania Putri. Nomor tanda terima KRAAAAAAAAAA.");
    expect(history.textContent).toContain("proposal-lama.pdf");
    await userEvent.click(second.querySelector("summary")!);
    expect(second.textContent).toContain("Dikumpulkan 22 Des 2026, 09.00 WIB oleh Dimas Pratama. Nomor tanda terima KRCCCCCCCCCC. Belum pernah diubah.");
    expect(second.querySelector("details details")).toBeNull();
    expect((await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it("asks the server for a download address per file, and says when it fails", async () => {
    rows = [handed];
    render(<LeagueWorks />);
    await userEvent.click(screen.getByText("Tim Hujan"));
    await userEvent.click(screen.getAllByRole("button", { name: "Unduh Poster karya" })[0]);
    expect(download).toHaveBeenCalledWith({ uploadId: "u-poster" });
    expect((await screen.findByRole("alert")).textContent).toBe("Berkas tidak ditemukan.");
  });

  it("says so while no team has saved anything", () => {
    rows = [];
    render(<LeagueWorks />);
    expect(screen.getByRole("heading", { name: "Belum ada karya." })).toBeTruthy();
  });
});
