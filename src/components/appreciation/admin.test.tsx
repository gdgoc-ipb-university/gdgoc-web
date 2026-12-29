import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import userEvent from "@testing-library/user-event";
import { getFunctionName, type FunctionReference } from "convex/server";
import { emptyAppreciation } from "@/lib/appreciation";
import { parseRichDoc } from "@/lib/rich-text";
import { AppreciationReview } from "./admin";

// The reviewer's note in the rich-text editor (#288), against a fake backend. The stub types plain lines into paragraphs.
const noteDoc = JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Contoh foto", marks: [{ type: "link", attrs: { href: "https://example.com/contoh" } }] }] }] });
const base = {
  _id: "r1", _creationTime: 1, ownerId: "u1", ownerName: "Rania Putri", ownerEmail: "rania@example.com", clientId: "client-id-long-enough",
  values: { ...emptyAppreciation, fullName: "Rania Putri", achievement: "Juara 1 UI/UX", eventName: "Kompetisi", level: "Nasional", campus: "IPB University", story: "Cerita." },
  status: "reviewing", revision: 4, updatedAt: 1, submittedAt: 1, handlerName: null,
};
let rows: object[] = [];
const review = vi.fn(async () => null);
type SearchArgs = { status: string; search: string; level: string; campus: string };
const paged = vi.fn((args: { status: string }) => args);
const searched = vi.fn((args: SearchArgs) => ({ results: rows.filter((row) => (row as typeof base).status === args.status), truncated: false }));
vi.mock("@/lib/backend/hooks", () => ({
  usePaginatedQuery: (ref: FunctionReference<"query">, args: { status: string }) => { paged(args); return { results: getFunctionName(ref) === "appreciations:queue" ? rows : [], status: "Exhausted", loadMore: vi.fn() }; },
  useQuery: (ref: FunctionReference<"query">, args: SearchArgs | "skip") => args !== "skip" && getFunctionName(ref) === "appreciations:search" ? searched(args) : undefined,
  useMutation: () => review,
}));
// Next updates `useSearchParams` after pushState and replaceState; the fake does the same with an event.
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));
vi.mock("../dashboard/rich-text-editor", async () => ({ RichTextEditor: (await import("../dashboard/rich-text-editor.stub")).RichTextEditorStub }));
beforeEach(() => {
  window.history.replaceState(null, "", "/dashboard/apresiasi/tinjau");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); review.mockClear(); paged.mockClear(); searched.mockClear(); rows = []; });
const note = () => screen.getByRole("textbox", { name: /Catatan untuk pengirim/ }) as HTMLTextAreaElement;

describe("reviewer notes (#288)", () => {
  it("keeps an older note plain until it is edited, and sends an edited one as a document", async () => {
    rows = [{ ...base, reviewNote: "Sedang dicek.\nTunggu ya." }];
    const { container } = render(<AppreciationReview />);
    expect(container.querySelector(".review-note")?.outerHTML).toBe('<p class="review-note">Sedang dicek.\nTunggu ya.</p>');
    expect(note().value).toBe("Sedang dicek.\nTunggu ya.");
    await userEvent.click(screen.getByRole("button", { name: "Simpan tindak lanjut" }));
    expect(review).toHaveBeenLastCalledWith({ id: "r1", revision: 4, status: "reviewing", note: "Sedang dicek.\nTunggu ya.", noteDoc: undefined, postUrl: "" });
    await userEvent.type(note(), "{Enter}Fotonya sudah cukup.");
    await userEvent.click(screen.getByRole("button", { name: "Simpan tindak lanjut" }));
    const sent = (review.mock.calls[1] as unknown as [{ note: string; noteDoc: string }])[0];
    expect(sent.note).toBe("Sedang dicek.\nTunggu ya.\nFotonya sudah cukup.");
    expect(parseRichDoc(sent.noteDoc)?.content).toHaveLength(3);
  });

  it("asks for a note before a revision request, and renders a rich note with its links", async () => {
    rows = [{ ...base, status: "submitted", reviewNote: "Contoh foto", reviewNoteDoc: noteDoc }];
    const { container } = render(<AppreciationReview />);
    expect(container.querySelector(".review-note")?.className).toBe("rich-text review-note");
    expect(screen.getByRole("link", { name: "Contoh foto" }).getAttribute("href")).toBe("https://example.com/contoh");
    await userEvent.clear(note());
    await userEvent.click(screen.getByRole("button", { name: /Ubah status/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Minta pengirim melengkapi" }));
    expect(note().getAttribute("aria-required")).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: "Simpan tindak lanjut" }));
    expect(review).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(document.activeElement).toBe(note());
  });
});

describe("the queue's tabs, search and level in the URL (#685)", () => {
  const tab = (name: string) => within(screen.getByRole("group", { name: "Status kiriman" })).getByRole("button", { name });

  it("opens on a link's tab, search and level, and searches the server with them", async () => {
    rows = [{ ...base, status: "revision" }];
    window.history.replaceState(null, "", "/dashboard/apresiasi/tinjau?status=revision&q=ipb&level=Nasional");
    const { container } = render(<AppreciationReview />);
    expect(tab("Perlu dilengkapi").getAttribute("aria-pressed")).toBe("true");
    expect((screen.getByRole("searchbox", { name: "Cari prestasi, pengirim atau kampus" }) as HTMLInputElement).value).toBe("ipb");
    expect(searched).toHaveBeenLastCalledWith({ status: "revision", search: "ipb", level: "Nasional", campus: "" });
    expect(screen.getByText("1 kiriman cocok.").getAttribute("role")).toBe("status");
    expect(screen.getByRole("heading", { name: "Juara 1 UI/UX" })).toBeTruthy();
    const audit = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(audit.violations.map(({ id }) => id)).toEqual([]);
  });

  it("keeps a tab and a search in the URL, and pages through a tab without them", async () => {
    render(<AppreciationReview />);
    expect(paged).toHaveBeenLastCalledWith({ status: "submitted" });
    expect(searched).not.toHaveBeenCalled();
    await userEvent.click(tab("Sudah dipost"));
    expect(window.location.search).toBe("?status=published");
    expect(paged).toHaveBeenLastCalledWith({ status: "published" });
    expect(screen.getByRole("heading", { name: "Belum ada kiriman di sini." })).toBeTruthy();
    await userEvent.type(screen.getByRole("searchbox", { name: "Cari prestasi, pengirim atau kampus" }), "juara");
    await waitFor(() => expect(window.location.search).toBe("?q=juara&status=published"));
    expect(searched).toHaveBeenLastCalledWith({ status: "published", search: "juara", level: "", campus: "" });
    window.history.back();
  });

  it("says what found nothing, and clears the search and level in one press", async () => {
    window.history.replaceState(null, "", "/dashboard/apresiasi/tinjau?q=hackathon&level=Regional");
    render(<AppreciationReview />);
    expect(screen.getByRole("heading", { name: "Tidak ada kiriman yang cocok." })).toBeTruthy();
    expect(screen.getByText("0 kiriman cocok.").className).toBe("sr-only");
    expect(screen.getByText(/Tidak ada kiriman terkirim yang cocok dengan “hackathon” di tingkat Regional\./)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Hapus pencarian dan filter" }));
    expect(window.location.search).toBe("");
    expect(paged).toHaveBeenLastCalledWith({ status: "submitted" });
  });
});
