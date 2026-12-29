import { readFileSync } from "node:fs";
import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { pageOf } from "@/lib/list-params";
import type { CardSceneOptions } from "@/lib/card-3d/scene";
import { cardFaceRenderer, type CardFaceImage } from "./card-image";
import { MemberCardPage } from "./member-card";

// The 3D card: jsdom has no WebGL, so the page shows the flat pair unless a test turns it on, and then the scene is a fake.
const scene = { setAnimated: vi.fn(), setSide: vi.fn(), setFaces: vi.fn(), dispose: vi.fn() };
const mountCard = vi.fn<(host: HTMLElement, options: CardSceneOptions) => typeof scene>(() => scene);
vi.mock("@/lib/card-3d/scene", () => ({ mountCard: (host: HTMLElement, options: CardSceneOptions) => mountCard(host, options) }));
vi.mock("./card-image", async (original) => ({ ...await original<typeof import("./card-image")>(), cardFaceRenderer: vi.fn() }));
let animated = false;
vi.mock("../experience-provider", () => ({ useExperience: () => ({ animated }) }));

// The card page against a fake backend that serves one card.
const card = {
  status: "valid", ownerId: "u1", number: "2627-0042", token: "abcdefghijklmnopqrst_-", period: "2026/27", issuedAt: 1, revokedAt: null,
  name: "Rania Putri", photo: null, campus: "IPB University", studyProgram: "Ilmu Komputer", memberType: "core", division: "Technical", tagConfirmed: true,
};
let mine: object | null = card;
const ensure = vi.fn(async () => null);
const reissue = vi.fn(async () => null);
// next/font runs at build time; in tests it only has to name the font.
vi.mock("next/font/local", () => ({ default: () => ({ className: "font-vcr", variable: "font-vcr", style: { fontFamily: "'vcr'" } }) }));
// The member's check-ins, newest first; the server's page (#787) is cut from them, the same object for the same arguments.
type CheckIn = { _id: string; title: string; venue: string; startsAt: number; endsAt: number; checkedInAt: number };
let checkIns: CheckIn[] | undefined;
const checkInPages = new Map<string, unknown>();
const asked: { page: number; pageSize: number }[] = [];
function checkInPage(args: (typeof asked)[number]) {
  asked.push(args);
  const key = JSON.stringify(args);
  if (checkIns && !checkInPages.has(key)) checkInPages.set(key, pageOf(checkIns, args.page, args.pageSize));
  return checkIns && checkInPages.get(key);
}
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: (typeof asked)[number]) => ({ "cards:mine": () => mine, "gatherings:mine": () => checkInPage(args) } as Record<string, () => unknown>)[getFunctionName(ref)]?.(),
  useMutation: (ref: FunctionReference<"mutation">) => ({ "cards:ensure": ensure, "cards:reissue": reissue })[getFunctionName(ref)] ?? vi.fn(),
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
beforeEach(() => {
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); mine = card; checkIns = undefined; checkInPages.clear(); asked.length = 0; ensure.mockClear(); reissue.mockClear(); });

describe("member card page", () => {
  it("opens the card on load and shows both sides, with the facts as text and a labelled QR, accessibly", async () => {
    const { container } = render(<MemberCardPage />);
    await waitFor(() => expect(ensure).toHaveBeenCalledTimes(1));
    const card = screen.getByRole("group", { name: "Kartu anggota Rania Putri" });
    const front = within(card).getByRole("figure", { name: "Bagian depan" }), back = within(card).getByRole("figure", { name: "Bagian belakang" });
    for (const text of ["Rania Putri", "2627-0042", "2026/27"]) expect(within(front).getByText(text)).toBeTruthy();
    // The role bar holds the role line only, even for a confirmed tag.
    expect(front.querySelector(".cr80-role")?.textContent).toBe("Core Team · Technical");
    expect(within(card).queryByText(/Terverifikasi/i)).toBeNull();
    for (const text of ["IPB University · Ilmu Komputer", "2627-0042", "1 Juli 2026 – 1 Juli 2027"]) expect(within(back).getByText(text)).toBeTruthy();
    expect(within(back).getByRole("img", { name: /QR kartu anggota Rania Putri/ })).toBeTruthy();
    expect(within(front).queryByRole("img", { name: /QR/ })).toBeNull();
    // No photo: the pixel initial stands in.
    expect(front.querySelector(".account-avatar")?.textContent).toBe("R");
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
  });

  it("keeps the QR plain black on white on an opaque plate that the landmark strip stays clear of", () => {
    render(<MemberCardPage />);
    const back = screen.getByRole("figure", { name: "Bagian belakang" });
    const qr = within(back).getByRole("img", { name: /QR kartu anggota/ });
    expect(qr.getAttribute("class")).toBe("member-card-qr");
    expect(qr.getAttribute("style")).toBeNull();
    expect([...qr.querySelectorAll("rect, path")].map((shape) => shape.getAttribute("fill"))).toEqual(["#fff", "#000"]);
    // The strip comes after the plate's column, never inside it or around it.
    const plate = qr.parentElement as HTMLElement, town = back.querySelector(".cr80-town") as HTMLElement;
    expect(plate.className).toBe("cr80-plate");
    expect(plate.compareDocumentPosition(town) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(plate.contains(town) || town.contains(plate)).toBe(false);
    const css = readFileSync("src/components/member-card.css", "utf8");
    const rules = css.match(/[^{}]*(member-card-qr|cr80-plate)[^{}]*\{[^}]*\}/g) ?? [];
    expect(rules.length).toBeGreaterThan(1);
    for (const rule of rules) expect(rule).not.toMatch(/gradient|url\(|opacity|filter|mix-blend/);
    expect(rules.some((rule) => /^\s*\.member-card-qr \{[^}]*background: #fff;/.test(rule))).toBe(true);
    expect(rules.some((rule) => /(^|\*\/)\s*\.cr80-plate \{[^}]*background: #fff;/.test(rule))).toBe(true);
    // The column, plate included, sits above the strip; the back's strip starts below the column's 856 px.
    expect(css).toMatch(/\.cr80-column \{ position: absolute; inset: 0; z-index: 1;/);
  });

  it("sets a long name in nameFit's lines within the clear area, as the saved image draws it", () => {
    mine = { ...card, name: "Dewi Kartika Sari" };
    render(<MemberCardPage />);
    const front = screen.getByRole("figure", { name: "Bagian depan" });
    const name = within(front).getByRole("heading", { name: "Dewi Kartika Sari" });
    expect([...name.querySelectorAll(".cr80-name-line")].map((line) => line.textContent)).toEqual(["Dewi Kartika", "Sari"]);
    expect([name.style.getPropertyValue("--size"), name.style.getPropertyValue("--width")]).toEqual(["54", "440"]);
    // The browser never rewraps it: each line is one unbroken block, and the box is the 440 px clear area.
    const css = readFileSync("src/components/member-card.css", "utf8");
    expect(css).toMatch(/\.cr80-name-line \{ display: block; white-space: nowrap; \}/);
    expect(css).toMatch(/\.cr80-name \{ width: calc\(var\(--width, 440\) \* var\(--u\)\)/);
  });

  it("shows the back full screen for the door, with the name, number and chapter year", async () => {
    render(<MemberCardPage />);
    await userEvent.click(screen.getByRole("button", { name: "Tampilkan QR" }));
    const dialog = screen.getByRole("dialog", { name: "QR kartu anggota" });
    expect(within(dialog).getByRole("img", { name: "QR kartu anggota Rania Putri" }).parentElement?.className).toBe("member-qr-plate");
    for (const text of ["Rania Putri", "2627-0042", "2026/27"]) expect(within(dialog).getByText(text)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Tutup" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("replaces the QR only after a confirmation", async () => {
    render(<MemberCardPage />);
    await userEvent.click(screen.getByRole("button", { name: "Ganti QR" }));
    const dialog = screen.getByRole("alertdialog", { name: "Ganti QR kartu?" });
    expect(reissue).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Ganti QR" }));
    expect(reissue).toHaveBeenCalledTimes(1);
    expect((await screen.findByRole("status")).textContent).toContain("QR baru sudah aktif");
  });

  it("shows a blocked card without its QR or actions", () => {
    mine = { ...card, status: "revoked", revokedAt: 2 };
    render(<MemberCardPage />);
    expect(within(screen.getByRole("figure", { name: "Bagian belakang" })).getByText("Kartu diblokir")).toBeTruthy();
    expect(screen.queryByRole("img", { name: /QR/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tampilkan QR" })).toBeNull();
    expect(screen.getByRole("link", { name: "Instagram @gdgoc.ipb" }).closest("[aria-hidden], .sr-only, .cr80")).toBeNull();
  });

  it("waits for the card while it is being issued", () => {
    mine = null;
    render(<MemberCardPage />);
    expect(screen.getByRole("status").textContent).toContain("Menyiapkan kartu");
  });

  it("shows the check-ins a page at a time, every one reachable, and says when there are none (#787)", async () => {
    const day = Date.parse("2026-11-02T16:00:00+07:00");
    checkIns = Array.from({ length: 12 }, (_, index) => ({ _id: `c${index}`, title: `Kumpul ${12 - index}`, venue: "Sekre", startsAt: day - index * 86_400_000, endsAt: day - index * 86_400_000 + 7_200_000, checkedInAt: day - index * 86_400_000 + 600_000 }));
    window.history.replaceState(null, "", "/dashboard/kartu?size=10&page=4");
    const { unmount } = render(<MemberCardPage />);
    const history = () => screen.getByRole("region", { name: "Riwayat kehadiran" });
    const titles = () => [...history().querySelectorAll(":scope > ul > li strong")].map((title) => title.textContent);
    expect(asked[0]).toEqual({ page: 4, pageSize: 10 });
    await waitFor(() => expect(window.location.search).toBe("?page=2&size=10"));
    expect(titles()).toEqual(["Kumpul 2", "Kumpul 1"]);
    expect(within(history()).getByText(/^Menampilkan/).textContent).toBe("Menampilkan 11–12 dari 12 kehadiran");
    await userEvent.click(within(history()).getByRole("button", { name: "Halaman sebelumnya" }));
    expect(window.location.search).toBe("?size=10");
    expect(titles()).toHaveLength(10);
    unmount();

    checkIns = [];
    checkInPages.clear();
    render(<MemberCardPage />);
    expect(within(history()).getByText(/akan tercatat di sini setelah kartumu dipindai/)).toBeTruthy();
    expect(within(history()).queryByRole("navigation")).toBeNull();
  });
});

describe("member card in 3D (#980)", () => {
  const draw = vi.fn<(card: CardFaceImage) => Promise<{ front: HTMLCanvasElement; back: HTMLCanvasElement }>>();
  const sides = () => ({ front: document.createElement("canvas"), back: document.createElement("canvas") });
  const pair = () => screen.getByRole("group", { name: "Kartu anggota Rania Putri" }).parentElement!;
  /** Renders the page and waits until the scene has its faces; `ready` is its first frame. */
  async function open(ready = true) {
    const view = render(<MemberCardPage />);
    await waitFor(() => expect(draw).toHaveBeenCalled());
    const options = mountCard.mock.lastCall![1];
    if (ready) act(() => options.onReady());
    return { ...view, options };
  }
  beforeEach(() => {
    vi.stubGlobal("WebGL2RenderingContext", class {});
    mountCard.mockReset().mockReturnValue(scene);
    draw.mockReset().mockImplementation(async () => sides());
    vi.mocked(cardFaceRenderer).mockReset().mockResolvedValue(draw);
    for (const call of Object.values(scene)) call.mockClear();
  });
  afterEach(() => { vi.unstubAllGlobals(); animated = false; });

  it("keeps the facts and the labelled QR as text behind the drawing, and flips from the keyboard", async () => {
    await open();
    expect(pair().className).toBe("sr-only");
    expect(within(pair()).getByRole("img", { name: /QR kartu anggota Rania Putri/ })).toBeTruthy();
    expect(pair().querySelector("a, button, [tabindex]")).toBeNull();
    screen.getByRole("button", { name: "Lihat belakang" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(scene.setSide).toHaveBeenLastCalledWith("back");
    await userEvent.keyboard(" ");
    expect(scene.setSide).toHaveBeenLastCalledWith("front");
    expect(screen.getByRole("button", { name: "Lihat belakang" })).toBeTruthy();
  });

  it("follows the motion setting while the page is open", async () => {
    const { options, rerender } = await open();
    expect(options.animated).toBe(false);
    animated = true;
    rerender(<MemberCardPage />);
    expect(scene.setAnimated).toHaveBeenLastCalledWith(true);
    animated = false;
    rerender(<MemberCardPage />);
    expect(scene.setAnimated).toHaveBeenLastCalledWith(false);
    expect(mountCard).toHaveBeenCalledTimes(1);
  });

  it("never gives a blocked card's link to the drawing, and keeps its notice and link in view", async () => {
    mine = { ...card, status: "revoked", revokedAt: 2 };
    await open();
    expect(draw.mock.calls.map(([face]) => face.url)).toEqual([null]);
    expect(JSON.stringify(draw.mock.calls)).not.toContain(card.token);
    expect(screen.queryByRole("img", { name: /QR/ })).toBeNull();
    expect(pair().querySelector("a")).toBeNull();
    expect(screen.getByRole("link", { name: "Instagram @gdgoc.ipb" }).closest("[aria-hidden], .sr-only")).toBeNull();
  });

  it("draws a replaced QR, and drops the old one when it finishes late", async () => {
    let finishOld: (faces: { front: HTMLCanvasElement; back: HTMLCanvasElement }) => void = () => {};
    const old = sides(), next = sides();
    draw.mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; })).mockResolvedValueOnce(next);
    const { rerender } = await open(false);
    mine = { ...card, token: "ZYXWVUTSRQPONMLKJIHG_-" };
    rerender(<MemberCardPage />);
    await waitFor(() => expect(scene.setFaces).toHaveBeenCalledWith(next));
    expect(draw.mock.lastCall![0].url).toMatch(/ZYXWVUTSRQPONMLKJIHG_-$/);
    await act(async () => finishOld(old));
    expect(scene.setFaces.mock.calls).toEqual([[next]]);
    // The same facts in a new object from the server draw nothing.
    mine = { ...mine };
    rerender(<MemberCardPage />);
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["WebGL does not start", () => mountCard.mockImplementation(() => { throw new Error("no context"); })],
    ["the faces cannot be drawn", () => draw.mockRejectedValue(new Error("art"))],
  ])("shows the flat pair when %s", async (_, fail) => {
    fail();
    render(<MemberCardPage />);
    await waitFor(() => expect(pair().className).toBe("card-stage-flat"));
    expect(screen.queryByRole("button", { name: /Lihat (belakang|depan)/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Tampilkan QR" })).toBeTruthy();
  });

  it("shows the flat pair while the context is lost", async () => {
    const { options } = await open();
    act(() => options.onFailure());
    expect(pair().className).toBe("card-stage-flat");
    act(() => options.onReady());
    expect(pair().className).toBe("sr-only");
  });
});
