import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { LeagueDocumentsQueue } from "./league-documents";

// The review of Tech League registration documents (#520), against a fake Convex.
const at = (iso: string) => Date.parse(iso);
const team = { name: "Tim Hujan", code: "ABC234", trackName: "Software Development", paid: true };
const row = (id: string, kind: string, review: string, extra: object = {}) => ({ _id: id, kind, review, reason: null, uploadedAt: at("2026-12-09T08:00:00+07:00"), name: `${kind}.jpg`, size: 734_003, type: "image/jpeg", member: "Bima Sakti", team, reviewedAt: null, reviewedBy: null, ...extra });
let rows: unknown;
let reviewer = true;
const decide = vi.fn<(args: object) => Promise<null>>(async () => null);
vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : ({ "leagueDocuments:queue": rows } as Record<string, unknown>)[getFunctionName(ref)],
  useMutation: () => decide,
  useAction: () => vi.fn(),
}));
// The page's lists load once (#471); here they read the same fake as `useQuery`, and `reloaded` records each reload.
const { reloaded } = vi.hoisted(() => ({ reloaded: vi.fn() }));
vi.mock("./loaded-query", async (importOriginal) => {
  const { useQuery } = await import("convex/react");
  return { ...await importOriginal<typeof import("./loaded-query")>(), useLoadedQuery: useQuery, useReloadLoaded: () => reloaded };
});
vi.mock("./viewer", () => ({ useDashboardViewer: () => ({ leagueDocumentReviewer: reviewer }) }));

afterEach(() => { cleanup(); reloaded.mockClear(); decide.mockClear(); reviewer = true; });

describe("Tech League documents for reviewers", () => {
  it("lists the waiting documents with whose they are, and accepts one or asks for it again with a reason", async () => {
    rows = [row("d1", "pelajar", "waiting"), row("d2", "twibbon", "waiting", { team: { ...team, paid: false } }), row("d3", "instagram", "accepted", { reviewedBy: "Aldio Lisafron", reviewedAt: at("2026-12-09T10:00:00+07:00") })];
    const { container } = render(<LeagueDocumentsQueue />);
    const user = userEvent.setup();
    expect(screen.getByRole("button", { name: "Menunggu pemeriksaan (2)" }).getAttribute("aria-pressed")).toBe("true");
    const [first, second] = screen.getAllByRole("listitem");
    expect(first.textContent).toContain("Bukti pelajar atau mahasiswa aktif · Bima Sakti");
    expect(first.textContent).toContain("Tim Hujan ABC234 · Software Development · lunas · diunggah 2026-12-09 08:00 WIB");
    expect(second.textContent).toContain("belum bayar");
    await user.click(within(first).getByRole("button", { name: /^Terima/ }));
    expect(decide).toHaveBeenLastCalledWith({ documentId: "d1", decision: "accepted" });
    await waitFor(() => expect(reloaded).toHaveBeenCalledTimes(1));
    // "Minta ulang" needs a reason before anything is sent.
    await user.click(within(second).getByRole("button", { name: /^Minta ulang/ }));
    await user.click(within(second).getByRole("button", { name: "Kirim permintaan" }));
    expect(within(second).getByRole("alert").textContent).toBe("Tulis alasan supaya tim tahu apa yang perlu diperbaiki.");
    expect(decide).toHaveBeenCalledTimes(1);
    await user.type(within(second).getByLabelText("Alasan minta ulang"), "Tangkapan layarnya terpotong.");
    await user.click(within(second).getByRole("button", { name: "Kirim permintaan" }));
    expect(decide).toHaveBeenLastCalledWith({ documentId: "d2", decision: "again", reason: "Tangkapan layarnya terpotong." });
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map(({ id }) => id)).toEqual([]);
    // An accepted document says who accepted it, and can still be asked again.
    await user.click(screen.getByRole("button", { name: "Diterima (1)" }));
    const accepted = screen.getByRole("listitem");
    expect(accepted.textContent).toContain("Diterima oleh Aldio Lisafron, 2026-12-09 10:00 WIB.");
    expect(within(accepted).queryByRole("button", { name: /^Terima/ })).toBeNull();
    expect(within(accepted).getByRole("button", { name: /^Minta ulang/ })).toBeTruthy();
  });

  it("is closed to anyone who is not a reviewer, without asking the server", () => {
    reviewer = false;
    rows = [row("d1", "pelajar", "waiting")];
    render(<LeagueDocumentsQueue />);
    expect(screen.getByText("Khusus pemeriksa dokumen Tech League.")).toBeTruthy();
    expect(screen.queryByRole("listitem")).toBeNull();
  });
});
