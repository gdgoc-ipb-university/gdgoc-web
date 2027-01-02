import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect, useReducer } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { pageSlice } from "@/lib/member-table";
import { TechSupportQueue } from "./tech-support-queue";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { keysFor } from "./viewer.testing";

// The handlers' queue against a fake backend, on Thursday 5 Nov 2026 at 10.00 WIB.
const at = (value: string) => Date.parse(`${value}+07:00`);
const now = at("2026-11-05T10:00:00");
const member = { name: "Rania Putri", email: "rania@example.com", campus: "IPB University", memberType: "member", division: null };
const base = { competitionUrl: "https://example.com", deadline: "2026-11-20", participation: "solo", teamName: null, helpKinds: ["Ideasi"], progress: "Prototipe.", whatsapp: "+6281234567890", discord: "rania.dev", mentorName: null, note: null, updatedAt: 0, matchedAt: null, closedAt: null, handledBy: null, ownerId: "u1", member };
const requests = [
  // Friday 30 Oct 09.00: Fri, Mon, Tue and Wed have passed, so it is past the 3 working days.
  // Its progress was written in the editor (#288).
  { ...base, _id: "late", competition: "Gemastik", status: "new", submittedAt: at("2026-10-30T09:00:00"), progress: "Prototipe di https://example.com/demo",
    progressDoc: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Prototipe di " }, { type: "text", text: "https://example.com/demo", marks: [{ type: "link", attrs: { href: "https://example.com/demo" } }] }] }] }) },
  // Tuesday 3 Nov 10.00: two working days.
  // Sent before #251, with no contact.
  { ...base, _id: "fresh", competition: "Hology", status: "new", whatsapp: null, discord: null, submittedAt: at("2026-11-03T10:00:00"), member: { ...member, name: "Bima Sakti" } },
  // Matched a week ago in one working day: never overdue.
  { ...base, _id: "matched", competition: "Compfest", status: "matched", mentorName: "Dika Aprilio Wibowo", participation: "team", teamName: "Tim Dino", submittedAt: at("2026-10-26T09:00:00"), matchedAt: at("2026-10-27T09:00:00") },
  { ...base, _id: "closed", competition: "Arkavidia", status: "closed", submittedAt: at("2026-10-01T09:00:00") },
];
const kpis = { facilitated: 1, teams: 1, byStatus: { new: 2, matched: 1, inProgress: 0, closed: 1 } };

// A fake queue that pages as the server does; the same arguments give the same object, as the query cache does.
const results = new Map<string, unknown>();
function queue(args: Record<string, unknown>) {
  const key = JSON.stringify(args);
  if (!results.has(key)) {
    const term = String(args.search).toLowerCase();
    const found = requests.filter((row) => !term || `${row.competition}\n${row.member.name}`.toLowerCase().includes(term));
    const counts: Record<string, number> = { open: 0, all: found.length, new: 0, matched: 0, inProgress: 0, closed: 0 };
    for (const row of found) { counts[row.status] += 1; if (row.status !== "closed") counts.open += 1; }
    const matching = found.filter((row) => args.status === "all" || (args.status === "open" ? row.status !== "closed" : row.status === args.status));
    const slice = pageSlice(matching.length, Number(args.page), Number(args.pageSize));
    results.set(key, {
      rows: matching.slice(slice.start, slice.end), counts, total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount,
      kpis, waiting: requests.filter((row) => row.status === "new").map((row) => row.submittedAt),
    });
  }
  return results.get(key);
}
const mutations: Record<string, ReturnType<typeof vi.fn>> = { "techSupport:handle": vi.fn(async () => null) };
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: Record<string, unknown> | "skip") => args === "skip" ? undefined : getFunctionName(ref) === "techSupport:queue" ? queue(args) : undefined,
  useMutation: (ref: FunctionReference<"mutation">) => mutations[getFunctionName(ref)] ?? vi.fn(async () => null),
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

const viewer: DashboardViewer = { id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: "member", active: true, onboarded: true, permissions: keysFor("member", ["techSupport.handle"]), roles: [], memberType: "core", division: "Community & External", tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false };
const show = (extra: Partial<DashboardViewer> = {}) => render(<ViewerContext.Provider value={{ ...viewer, ...extra }}><TechSupportQueue /></ViewerContext.Provider>);
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

beforeEach(() => {
  vi.useFakeTimers({ now, toFake: ["Date"] });
  window.history.replaceState(null, "", "/dashboard/tech-support/antrean");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
afterEach(() => { vi.useRealTimers(); cleanup(); vi.restoreAllMocks(); results.clear(); mutations["techSupport:handle"].mockClear(); });
const competitions = () => within(screen.getByRole("region", { name: "Antrean permintaan" })).getAllByRole("row").slice(1)
  .map((row) => row.textContent?.match(/Gemastik|Hology|Compfest|Arkavidia/)?.[0]);

describe("Tech Support queue", () => {
  it("counts and marks new requests past three working days", async () => {
    const { container } = show();
    const stats = container.querySelector("dl.dash-stats")!;
    expect(stats.textContent).toContain("Baru, lewat target1 dari 2");

    const table = screen.getByRole("region", { name: "Antrean permintaan" });
    const rows = within(table).getAllByRole("row").slice(1);
    // Closed requests are hidden until "Semua" is chosen.
    expect(competitions()).toEqual(["Gemastik", "Hology", "Compfest"]);
    const [late, fresh, matched] = rows;
    expect(late.getAttribute("data-overdue")).toBe("true");
    expect(late.textContent).toContain("Lewat target · 4 hari kerja dari 3");
    expect(fresh.getAttribute("data-overdue")).toBeNull();
    expect(fresh.textContent).toContain("2 hari kerja dari 3");
    expect(matched.getAttribute("data-overdue")).toBeNull();
    expect(matched.textContent).toContain("Dicocokkan dalam 1 hari kerja");
    expect(matched.textContent).toContain("Mentor: Dika Aprilio Wibowo");
    await accessible(container);
  });

  it("shows each tab's count, keeps the tab and search in the URL, and offers a way back from a search that finds nothing (#685)", async () => {
    vi.useRealTimers();
    window.history.replaceState(null, "", "/dashboard/tech-support/antrean?status=closed");
    show();
    const tabs = screen.getByRole("group", { name: "Status permintaan" });
    expect(within(tabs).getAllByRole("button").map((tab) => tab.textContent)).toEqual(["Belum selesai 3", "Semua 4", "Baru 2", "Mentor ditemukan 1", "Berjalan 0", "Selesai 1"]);
    expect(competitions()).toEqual(["Arkavidia"]);
    await userEvent.click(within(tabs).getByRole("button", { name: /Berjalan/ }));
    expect(window.location.search).toBe("?status=inProgress");
    expect(screen.getByText("Tidak ada pendampingan yang berjalan.")).toBeTruthy();
    await userEvent.click(within(tabs).getByRole("button", { name: /Semua/ }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Cari kompetisi, tim, pemohon atau mentor" }), "bima");
    await waitFor(() => expect(window.location.search).toBe("?q=bima&status=all"));
    expect(competitions()).toEqual(["Hology"]);
    await userEvent.clear(screen.getByRole("searchbox", { name: "Cari kompetisi, tim, pemohon atau mentor" }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Cari kompetisi, tim, pemohon atau mentor" }), "zaki");
    expect(await screen.findByText("Tidak ada permintaan yang cocok.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Hapus pencarian dan filter" }));
    expect(window.location.search).toBe("");
    expect(competitions()).toEqual(["Gemastik", "Hology", "Compfest"]);
  });

  it("brings a page past the end back to the last one, in the URL too (#685)", async () => {
    vi.useRealTimers();
    window.history.replaceState(null, "", "/dashboard/tech-support/antrean?status=all&page=3");
    show();
    expect(competitions()).toEqual(["Gemastik", "Hology", "Compfest", "Arkavidia"]);
    expect(screen.getByText(/^Menampilkan/).textContent).toBe("Menampilkan 1–4 dari 4 permintaan");
    expect(window.location.search).toBe("?status=all");
  });

  it("links the WhatsApp number to a chat, shows the Discord username, and a dash for older requests", async () => {
    show();
    const [late, fresh] = within(screen.getByRole("region", { name: "Antrean permintaan" })).getAllByRole("row").slice(1);
    const chat = within(late).getByRole("link", { name: "Chat WhatsApp Rania Putri, +62 812-3456-7890" });
    expect(chat.getAttribute("href")).toBe("https://wa.me/6281234567890");
    expect(late.textContent).toContain("Discord: rania.dev");
    expect(within(fresh).queryByRole("link", { name: /WhatsApp/ })).toBeNull();
    // The competition is the row's header, so the contact is the second cell.
    expect(within(fresh).getAllByRole("cell")[1].textContent).toBe("—");

    vi.useRealTimers();
    await userEvent.click(screen.getByRole("button", { name: "Kelola permintaan Rania Putri untuk Gemastik" }));
    const dialog = screen.getByRole("dialog", { name: "Kelola permintaan" });
    expect(within(dialog).getByRole("link", { name: "+62 812-3456-7890" }).getAttribute("href")).toBe("https://wa.me/6281234567890");
    expect(within(dialog).getByRole("button", { name: "Salin username Discord" })).toBeTruthy();
  });

  it("records a mentor when matching, and needs one before it saves", async () => {
    vi.useRealTimers();
    show();
    await userEvent.click(screen.getByRole("button", { name: "Kelola permintaan Rania Putri untuk Gemastik" }));
    const dialog = screen.getByRole("dialog", { name: "Kelola permintaan" });
    await userEvent.click(within(dialog).getByRole("button", { name: /Status/ }));
    // Only the moves allowed from new are offered.
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Baru (sekarang)", "Mentor ditemukan", "Selesai"]);
    await userEvent.click(screen.getByRole("option", { name: "Mentor ditemukan" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));
    expect(within(dialog).getByText("Tulis nama mentornya.")).toBeTruthy();
    expect(mutations["techSupport:handle"]).not.toHaveBeenCalled();
    await userEvent.type(within(dialog).getByRole("textbox", { name: /^Mentor/ }), "Maghfira Aulia Ramadhanti");
    await userEvent.type(within(dialog).getByLabelText("Catatan pengelola"), "Dihubungi lewat WhatsApp.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));
    expect(mutations["techSupport:handle"]).toHaveBeenCalledWith({ id: "late", status: "matched", mentorName: "Maghfira Aulia Ramadhanti", note: "Dihubungi lewat WhatsApp." });
  });

  it("scrolls the request inside the dialog while the buttons stay in view", async () => {
    vi.useRealTimers();
    show();
    await userEvent.click(screen.getByRole("button", { name: "Kelola permintaan Rania Putri untuk Gemastik" }));
    const dialog = screen.getByRole("dialog", { name: "Kelola permintaan" });
    // The form must be the dialog's flex column, or the content never overflows and the modal just clips it.
    const form = dialog.querySelector("form")!;
    expect(form.classList.contains("dash-dialog-form")).toBe(true);
    expect(form.querySelector(":scope > .dash-dialog-content")?.hasAttribute("data-lenis-prevent")).toBe(true);
    expect(form.querySelector(":scope > .dash-dialog-footer")).toBeTruthy();
  });

  it("is closed to members who do not handle the queue", () => {
    show({ permissions: [] });
    expect(screen.getByText("Belum ada akses ke halaman ini.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Antrean permintaan" })).toBeNull();
  });

  it("shows rich progress with clickable links, and older progress as plain text (#288)", async () => {
    show({ role: "member" });
    const detail = async (name: string) => {
      await userEvent.click(screen.getByRole("button", { name }));
      const dialog = screen.getByRole("dialog", { name: "Kelola permintaan" });
      return [...dialog.querySelectorAll(".dash-support-detail dt")].find((term) => term.textContent === "Progres")!.nextElementSibling!;
    };
    const rich = await detail("Kelola permintaan Rania Putri untuk Gemastik");
    expect(within(rich as HTMLElement).getByRole("link", { name: "https://example.com/demo" }).getAttribute("href")).toBe("https://example.com/demo");
    await userEvent.keyboard("{Escape}");
    const plain = await detail("Kelola permintaan Bima Sakti untuk Hology");
    expect(plain.outerHTML).toBe("<dd>Prototipe.</dd>");
  });
});
