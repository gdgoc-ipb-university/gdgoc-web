import { useEffect, useReducer } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExperienceProvider } from "@/components/experience-provider";
import { MemberProvider } from "@/components/member-provider";
import { DM_FILES_MS, DM_LIST_MS, DM_THREAD_MS, mergeThread, type DmFile, type DmMessage, type DmPage, type DmSticker, type DmThread } from "@/lib/backend/gogo-dms";
import { ViewerContext, type DashboardViewer } from "../viewer";
import { keysFor, type TestViewer } from "../viewer.testing";
import { dmSentence, GogoAudit } from "./audit";
import { GogoDms } from "./dms";
import { GogoFrame } from "./frame";

vi.hoisted(() => {
  vi.stubEnv("NEXT_PUBLIC_BACKEND", "elysia");
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
});
vi.mock("@/lib/auth-client", () => ({ authClient: { useSession: () => ({ data: { user: { id: "me" }, session: { id: "me" } } }) } }));
vi.mock("next/navigation", () => {
  const router = { replace: (url: string) => window.history.replaceState(null, "", url) };
  return {
    usePathname: () => window.location.pathname, useRouter: () => router,
    useSearchParams: () => {
      const [, rerender] = useReducer((count: number) => count + 1, 0);
      useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
      return new URLSearchParams(window.location.search);
    },
  };
});

const now = Date.parse("2026-12-25T10:00:00+07:00"), hour = 3_600_000;
const message = (id: string, text: string, extra: Partial<DmMessage> = {}): DmMessage =>
  ({ id, author: "person", text, attachments: [], sentAt: now - 60_000, editedAt: null, deleted: false, staff: null, state: null, failure: null, replyTo: null, reactions: [], ...extra });
const thread = (messages: DmMessage[], extra: Partial<DmThread> = {}): DmThread =>
  ({ id: "c1", version: 5, name: "Rina", username: "rina.contoh", member: false, takenOverUntil: null, takenOverBy: null, messages, changesOnly: false, before: null, ...extra });
const list: DmPage = { version: 5, lastSeenAt: now - 5_000, canStart: false, list: { total: 2, page: 1, pageSize: 25, pageCount: 1, rows: [
  { id: "c1", name: "Rina", username: "rina.contoh", member: false, lastMessageAt: now - 60_000, takenOverUntil: null, unread: true, last: { author: "person", text: "Halo Gogo", attachments: 0, deleted: false, state: null } },
  { id: "c2", name: "Budi", username: "budi.contoh", member: true, lastMessageAt: now - hour, takenOverUntil: now + hour, unread: false, last: { author: "staff", text: "Siap", attachments: 0, deleted: false, state: "failed" } },
] } };

type Body = { search?: string; username?: string; discordId?: string; since?: number; before?: string; clientId?: string; text?: string; messageId?: string };
type Answers = Record<string, (body: Body) => unknown>;
const calls: { name: string; body: Body }[] = [];
const count = (name: string) => calls.filter((call) => call.name === name).length;
let answers: Answers;
let viewing: object | null;
/** Brings what is watched near the visible part of the thread. */
let approach: () => void;
const refuse = (code: string, status: number) => Response.json({ code, message: `Ditolak: ${code}` }, { status });

function visible(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers({ now, shouldAdvanceTime: true });
  calls.length = 0; viewing = null;
  answers = { dms: ({ since }) => since === list.version ? { ...list, list: null } : list, readDm: () => null, openDm: () => thread([message("m1", "Halo Gogo")]), dmThread: () => null };
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const watched = new Set<() => void>();
  approach = () => act(() => { for (const arrive of [...watched]) arrive(); });
  vi.stubGlobal("IntersectionObserver", class {
    arrive: () => void;
    constructor(callback: IntersectionObserverCallback) { this.arrive = () => callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
    observe() { watched.add(this.arrive); }
    disconnect() { watched.delete(this.arrive); }
  });
  vi.stubGlobal("WebSocket", class { close() {} send() {} });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const [group, name] = new URL(url).pathname.slice(1).split("/");
    if (group === "viewAs") return Response.json(viewing);
    if (name === "overview") return Response.json({ lastSeenAt: now });
    const body = JSON.parse(String(init.body)) as Body;
    calls.push({ name, body });
    const answer = await answers[name](body);
    return answer instanceof Response ? answer : Response.json(answer);
  });
  window.history.replaceState(null, "", "/dashboard/gogo/dm");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
afterEach(() => { cleanup(); visible("visible"); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const viewerOf = (role: TestViewer, extra: Parameters<typeof keysFor>[1] = []) => ({ role: role === "owner" ? "owner" : "member", permissions: keysFor(role, extra) }) as DashboardViewer;
const moderator = viewerOf("member", ["gogo.manage", "gogo.teachers.manage", "gogo.dms"]);
const show = (viewer = moderator) => render(<MemberProvider><ViewerContext.Provider value={viewer}><GogoFrame><GogoDms /></GogoFrame></ViewerContext.Provider></MemberProvider>);
const openChat = () => window.history.replaceState(null, "", "/dashboard/gogo/dm?chat=c1");
const user = () => userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
const accessible = async (container: HTMLElement) => {
  vi.useRealTimers();
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

describe("who sees the DM tab (#929)", () => {
  it("shows it to holders of gogo.dms, not to Admin", async () => {
    show();
    expect(await screen.findByRole("link", { name: "DM" })).toBeTruthy();
    await screen.findByRole("list", { name: "Percakapan" });
    cleanup(); calls.length = 0;
    show(viewerOf("admin"));
    expect(await screen.findByText(/“Baca dan balas DM Gogo”/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "DM" })).toBeNull();
    expect(calls).toEqual([]);
  });

  it("asks for nothing while viewing the site as someone", async () => {
    viewing = { mode: "user", kind: "member", name: "Moderator Satu", startedAt: now, expiresAt: now + hour, reason: "Uji" };
    show();
    expect(await screen.findByText("DM Gogo tidak bisa dibuka saat melihat sebagai orang lain.")).toBeTruthy();
    expect(count("openDm")).toBe(0);
  });
});

describe("the list", () => {
  it("shows whose the last message is, who is held by staff, and what failed", async () => {
    const { container } = show();
    const rows = within(await screen.findByRole("list", { name: "Percakapan" })).getAllByRole("listitem");
    expect(rows[0].textContent).toContain("Halo Gogo");
    expect(rows[0].textContent).toContain("Belum dibaca");
    expect(rows[0].textContent).not.toContain("Dipegang");
    expect(rows[1].textContent).not.toContain("Belum dibaca");
    expect(rows[1].textContent).toMatch(/Pengurus: Siap.*Dipegang pengurus.*Balasan gagal terkirim/);
    expect(within(rows[0]).getByRole("link").getAttribute("href")).toBe("/dashboard/gogo/dm?chat=c1");
    await accessible(container);
  });

  it("polls every 30 seconds with the version it has", async () => {
    show();
    await screen.findByRole("list", { name: "Percakapan" });
    await pass(DM_LIST_MS);
    expect(calls.filter(({ name }) => name === "dms").map(({ body }) => body.since)).toEqual([undefined, 5]);
  });
});

describe("states of the list", () => {
  it("says what will appear when there is nothing yet", async () => {
    answers.dms = () => ({ ...list, list: { ...list.list, total: 0, rows: [] } });
    show();
    expect(await screen.findByRole("heading", { name: "Belum ada DM." })).toBeTruthy();
  });

  it("says when Gogo is offline, though nothing else changed, and stops once it calls again", async () => {
    show();
    await screen.findByRole("list", { name: "Percakapan" });
    expect(screen.queryByText("Gogo tidak tersambung")).toBeNull();
    await pass(4 * 60_000);
    expect(await screen.findByText("Gogo tidak tersambung")).toBeTruthy();
    answers.dms = () => ({ ...list, lastSeenAt: Date.now(), list: null });
    await pass(DM_LIST_MS);
    await waitFor(() => expect(screen.queryByText("Gogo tidak tersambung")).toBeNull());
  });

  it("shows why it can't load, and keeps a loaded list when a later poll fails", async () => {
    show();
    await screen.findByRole("list", { name: "Percakapan" });
    answers.dms = () => { throw new TypeError("offline"); };
    await pass(DM_LIST_MS);
    expect(await screen.findByText(/Daftar terbaru belum bisa dimuat/)).toBeTruthy();
    expect(screen.getByRole("list", { name: "Percakapan" })).toBeTruthy();
    cleanup();
    show();
    expect(await screen.findByRole("heading", { name: "DM Gogo tidak bisa dimuat." })).toBeTruthy();
  });
});

describe("moving between the list and a conversation", () => {
  it("takes the focus into the conversation and back to its row, reads it, and keeps an unsent draft", async () => {
    show();
    const row = await screen.findByRole("link", { name: /Rina/ });
    act(() => window.history.pushState(null, "", row.getAttribute("href")));
    const box = await screen.findByRole("textbox", { name: "Balas sebagai Gogo" });
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Percakapan dengan Rina" }));
    expect(screen.queryByText("Belum dibaca")).toBeNull();
    await user().type(box, "Sebentar ya");
    act(() => window.history.pushState(null, "", "/dashboard/gogo/dm"));
    expect(document.activeElement).toBe(screen.getByRole("link", { name: /Rina/ }));
    act(() => window.history.pushState(null, "", "/dashboard/gogo/dm?chat=c1"));
    expect((await screen.findByRole("textbox", { name: "Balas sebagai Gogo" }) as HTMLTextAreaElement).value).toBe("Sebentar ya");
  });

  it("tells the server what it showed: a person's new message, not Gogo's", async () => {
    openChat();
    show();
    await screen.findByText("Halo Gogo", { selector: ".dash-dm-text" });
    answers.dmThread = ({ since }) => since === 5 ? thread([message("m2", "Hai", { author: "gogo" })], { version: 6, changesOnly: true }) : null;
    await pass(DM_THREAD_MS);
    expect(count("readDm")).toBe(0);
    answers.dmThread = ({ since }) => since === 6 ? thread([message("m3", "Masih ada?", { sentAt: now })], { version: 7, changesOnly: true }) : null;
    await pass(DM_THREAD_MS);
    expect(calls.filter(({ name }) => name === "readDm").map(({ body }) => body)).toEqual([{ id: "c1", readAt: now }]);
  });
});

describe("a conversation", () => {
  it("opens on record first, then polls for changes and puts them in place", async () => {
    openChat();
    show();
    await screen.findByText("Halo Gogo", { selector: ".dash-dm-text" });
    expect([count("openDm"), count("dmThread")]).toEqual([1, 0]);
    answers.dmThread = ({ since }) => since === 5
      ? thread([message("m1", "Halo Gogo, diubah", { editedAt: now }), message("m2", "Ada apa?", { author: "gogo", sentAt: now })], { version: 6, changesOnly: true }) : null;
    await pass(DM_THREAD_MS);
    const log = screen.getByRole("log", { name: "Pesan dengan Rina" });
    await waitFor(() => expect(within(log).getAllByRole("listitem")).toHaveLength(2));
    expect(log.textContent).toMatch(/Halo Gogo, diubah.*Gogo, otomatis.*Ada apa\?/);
    await pass(DM_THREAD_MS);
    expect(calls.filter(({ name }) => name === "dmThread").map(({ body }) => body.since)).toEqual([5, 6]);
    expect(count("openDm")).toBe(1);
  });

  it("stops polling while the tab is hidden, and asks at once when it is shown", async () => {
    openChat();
    show();
    await screen.findByText("Halo Gogo", { selector: ".dash-dm-text" });
    act(() => visible("hidden"));
    const before = calls.length;
    await pass(10 * DM_LIST_MS);
    expect(calls).toHaveLength(before);
    act(() => visible("visible"));
    await pass(50);
    expect(calls.slice(before).map(({ name }) => name).sort()).toEqual(["dmThread", "dms"]);
  });

  it("opens again when the day's open is gone, and keeps the messages when a poll fails", async () => {
    openChat();
    show();
    await screen.findByText("Halo Gogo", { selector: ".dash-dm-text" });
    answers.dmThread = () => refuse("DM_NOT_OPENED", 409);
    await pass(DM_THREAD_MS);
    expect(count("openDm")).toBe(2);
    answers.dmThread = () => refuse("INTERNAL", 500);
    await pass(DM_THREAD_MS);
    expect(await screen.findByText(/Pesan terbaru belum bisa dimuat/)).toBeTruthy();
    expect(screen.getByText("Halo Gogo", { selector: ".dash-dm-text" })).toBeTruthy();
  });

  it("shows text as text, a deleted message, and an attachment by name until it is near", async () => {
    openChat();
    answers.openDm = () => thread([
      message("m1", "<img src=x onerror=alert(1)> **tebal**", { attachments: [{ name: "tugas.pdf", type: "application/pdf" }] }), message("m2", "", { deleted: true }),
    ]);
    const { container } = show();
    expect(await screen.findByText("<img src=x onerror=alert(1)> **tebal**")).toBeTruthy();
    expect(container.querySelector(".dash-dm-thread img")).toBeNull();
    expect(screen.getByText("tugas.pdf").closest("a")).toBeNull();
    expect(count("dmAttachments")).toBe(0);
    expect(screen.getByText("Pesan ini dihapus di Discord.")).toBeTruthy();
  });

  it("puts older messages above, and a poll keeps them", async () => {
    openChat();
    answers.openDm = () => thread([message("m2", "Baru")], { before: "cursor" });
    show();
    await screen.findByText("Baru");
    answers.dmThread = ({ before }) => before ? thread([message("m1", "Lama", { sentAt: now - hour })]) : thread([message("m3", "Terbaru", { sentAt: now })], { version: 6, changesOnly: true });
    await user().click(screen.getByRole("button", { name: "Muat pesan sebelumnya" }));
    await screen.findByText("Lama");
    await pass(DM_THREAD_MS);
    await screen.findByText("Terbaru");
    expect(screen.getAllByText(/^(Lama|Baru|Terbaru)$/).map((node) => node.textContent)).toEqual(["Lama", "Baru", "Terbaru"]);
    expect(screen.queryByRole("button", { name: "Muat pesan sebelumnya" })).toBeNull();
  });
});

describe("the message a reply answers (#939)", () => {
  const kept = (id: string, author: "person" | "gogo" | "staff", text: string, staff: string | null = null) => ({ state: "kept" as const, id, author, staff, text, file: null });
  const bubble = (text: string) => screen.getByText(text, { selector: ".dash-dm-text" }).closest(".dash-dm-bubble") as HTMLElement;

  it("is quoted above the text for the person's, Gogo's and staff's messages, and leads to the original", async () => {
    openChat();
    answers.openDm = () => thread([
      message("m1", "Halo kak"), message("m2", "Hai Rina", { author: "gogo", replyTo: kept("m1", "person", "Halo kak") }),
      message("m3", "Dari pengurus", { author: "staff", staff: "Moderator Satu", state: "sent" }),
      message("m4", "Soal ini", { replyTo: kept("m2", "gogo", "Hai Rina") }), message("m5", "Makasih", { replyTo: kept("m3", "staff", "Dari pengurus", "Moderator Satu") }),
      message("m6", "Yang file", { replyTo: { ...kept("m1", "person", ""), file: { name: "layar.png", type: "image/png" } } }),
    ]);
    const { container } = show();
    await screen.findByText("Soal ini");
    expect(["Hai Rina", "Soal ini", "Makasih", "Yang file"].map((text) => within(bubble(text)).getByRole("button").textContent)).toEqual([
      "Membalas Rina: Halo kak", "Membalas Gogo: Hai Rina", "Membalas Moderator Satu: Dari pengurus", "Membalas Rina: Lampiran: layar.png",
    ]);
    expect(within(bubble("Halo kak")).queryByRole("button")).toBeNull();
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockReturnValue(300);
    const quote = within(bubble("Soal ini")).getByRole("button");
    act(() => quote.focus());
    await user().keyboard("{Enter}");
    const original = bubble("Hai Rina").closest("li")!;
    expect(screen.getByRole("log").scrollTop).toBe(300);
    expect(document.activeElement).toBe(original);
    expect(original.dataset.marked).toBe("true");
    await pass(2_000);
    expect(original.dataset.marked).toBeUndefined();
    await accessible(container);
  });

  it("isn't a button when the original is missing or on an older page, and follows its changes with a poll", async () => {
    openChat();
    answers.openDm = () => thread([message("m2", "Yang mana?", { replyTo: { state: "missing" } }), message("m3", "Ini lho", { replyTo: kept("m0", "gogo", "Pesan lama") })], { before: "cursor" });
    show();
    await screen.findByText("Yang mana?");
    expect(bubble("Yang mana?").textContent).toBe("Membalas pesan yang tidak tersimpan di siniYang mana?");
    expect(within(bubble("Ini lho")).queryByRole("button")).toBeNull();
    answers.dmThread = ({ since }) => since === 5 ? thread([
      message("m2", "Yang mana?", { replyTo: kept("m1", "person", "Datang telat") }), message("m3", "Ini lho", { replyTo: { state: "deleted", id: "m0", author: "gogo", staff: null } }),
      // A change on an older page stays there.
      message("m00", "Halaman lama", { sentAt: now - hour }),
    ], { version: 6, changesOnly: true }) : null;
    await pass(DM_THREAD_MS);
    await waitFor(() => expect(bubble("Yang mana?").textContent).toBe("Membalas Rina: Datang telatYang mana?"));
    expect(bubble("Ini lho").textContent).toBe("Membalas Gogo: Pesan ini sudah dihapus di DiscordIni lho");
    expect(screen.queryByText("Pesan lama")).toBeNull();
    expect(screen.queryByText("Halaman lama")).toBeNull();
    answers.dmThread = () => thread([message("m0", "Pesan lama", { author: "gogo", sentAt: now - hour })]);
    await user().click(screen.getByRole("button", { name: "Muat pesan sebelumnya" }));
    await screen.findByText("Pesan lama");
    expect(within(bubble("Ini lho")).getByRole("button")).toBeTruthy();
  });
});

describe("attachments, live from Discord (#938)", () => {
  const cdn = "https://cdn.discordapp.com/attachments/1/2/";
  const file = (name: string, type: string | null, extra: Partial<DmFile> = {}): DmFile => ({ kind: "file", id: name, name, type, size: 1_572_864, width: null, height: null, url: `${cdn}${name}?ex=1`, ...extra });
  const png = file("layar.png", "image/png", { width: 1080, height: 720 });
  const withFiles = (attachments: DmMessage["attachments"], extra: Partial<DmMessage> = {}) => { answers.openDm = () => thread([message("m1", "Lihat ini", { attachments, ...extra })]); };
  const stored = ({ name, type }: DmFile) => ({ name, type });
  const image = () => screen.findByRole("img", { name: "Gambar layar.png" });
  async function shown(files: (DmFile | DmSticker)[], attachments = files.map((each) => each.kind === "sticker" ? { name: each.name, type: "sticker" } : stored(each))) {
    openChat();
    withFiles(attachments);
    answers.dmAttachments = () => files;
    const view = show();
    await screen.findByText("Lihat ini");
    approach();
    return view;
  }

  it("shows a picture in the bubble with its room reserved, opening in full in a new tab, once it is near", async () => {
    openChat();
    withFiles([stored(png)]);
    answers.dmAttachments = () => [png];
    const { container } = show();
    await screen.findByText("Lihat ini");
    expect(count("dmAttachments")).toBe(0);
    approach();
    const picture = await image(), link = picture.closest("a")!;
    expect(calls.find(({ name }) => name === "dmAttachments")!.body).toEqual({ id: "c1", messageId: "m1" });
    expect([picture.getAttribute("src"), picture.getAttribute("referrerpolicy")]).toEqual([png.url, "no-referrer"]);
    expect([link.href, link.target, link.rel, link.getAttribute("referrerpolicy")]).toEqual([png.url, "_blank", "noopener noreferrer", "no-referrer"]);
    expect((picture.parentElement as HTMLElement).style.width).toBe("320px");
    expect(Number((picture.parentElement as HTMLElement).style.aspectRatio.split("/")[0])).toBeCloseTo(1.5);
    await accessible(container);
  });

  it.each([["a PDF", "application/pdf"], ["an SVG", "image/svg+xml"], ["a web page", "text/html"], ["an unknown type", null]])("gives %s a link and never shows it inline", async (_, type) => {
    const { container } = await shown([file("berkas", type)]);
    const link = await screen.findByRole("link", { name: "Buka berkas di tab baru" }) as HTMLAnchorElement;
    expect([link.href, link.target, link.rel, link.getAttribute("referrerpolicy")]).toEqual([`${cdn}berkas?ex=1`, "_blank", "noopener noreferrer", "no-referrer"]);
    expect(link.closest("p")!.textContent).toContain("1,5 MB");
    expect(container.querySelector(".dash-dm-thread :is(img, iframe, object, embed)")).toBeNull();
  });

  describe("stickers (#944)", () => {
    const sticker = (name: string, address: string | null): DmSticker => ({ kind: "sticker", id: name, name, url: address, still: address && "https://media.discordapp.net/stickers/1.webp?size=320" });
    const moving = (animated: boolean) => window.localStorage.setItem("gdgoc:motion", animated ? "on" : "off");
    const inMotion = () => render(<ExperienceProvider><MemberProvider><ViewerContext.Provider value={moderator}><GogoFrame><GogoDms /></GogoFrame></ViewerContext.Provider></MemberProvider></ExperienceProvider>);
    beforeEach(() => { vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); });
    afterEach(() => { window.localStorage.clear(); });

    it.each([["PNG and APNG", "https://cdn.discordapp.com/stickers/1.png"], ["GIF", "https://media.discordapp.net/stickers/1.gif"]])("are a picture named after the sticker, %s, still with motion off", async (_, address) => {
      openChat();
      withFiles([{ name: "Hore", type: "sticker" }]);
      answers.dmAttachments = () => [sticker("Hore", address)];
      for (const [animated, expected] of [[true, address], [false, "https://media.discordapp.net/stickers/1.webp?size=320"]] as const) {
        moving(animated);
        const { container } = inMotion();
        await screen.findByText("Lihat ini");
        approach();
        const picture = await screen.findByRole("img", { name: "Stiker Hore" });
        expect([picture.getAttribute("src"), picture.getAttribute("referrerpolicy"), picture.closest("a")]).toEqual([expected, "no-referrer", null]);
        fireEvent.load(picture);
        // Its see-through parts don't show the name behind it.
        expect(picture.parentElement!.textContent).toBe("");
        if (!animated) await accessible(container);
        cleanup();
      }
    });

    it("keep a clear name for a Lottie one, beside a file with the same name", async () => {
      const { container } = await shown([{ ...png, name: "Wumpus" }, sticker("Wumpus", null)]);
      await screen.findByRole("img", { name: "Gambar Wumpus" });
      expect(screen.getByText("stiker animasi, Discord tidak menyediakan gambarnya").parentElement!.textContent).toMatch(/^Wumpus/);
      expect(container.querySelectorAll(".dash-dm-files img")).toHaveLength(1);
    });

    it("say when one doesn't load after a second try, with a way to try again, or to see it move if the still one is missing", async () => {
      await shown([sticker("Hore", "https://media.discordapp.net/stickers/1.gif")]);
      const picture = () => screen.findByRole("img", { name: "Stiker Hore" });
      fireEvent.error(await picture());
      await waitFor(() => expect(count("dmAttachments")).toBe(2));
      fireEvent.error(await picture());
      expect((await screen.findByText("Gambarnya tidak bisa dimuat.")).closest("p")!.textContent).toMatch(/^Horestiker/);
      expect(screen.getByRole("button", { name: "Coba lagi memuat Hore" })).toBeTruthy();
      await user().click(screen.getByRole("button", { name: "Tampilkan yang bergerak" }));
      expect((await picture()).getAttribute("src")).toBe("https://media.discordapp.net/stickers/1.gif");
    });

    it("keep the name when Discord doesn't answer", async () => {
      openChat();
      withFiles([{ name: "Hore", type: "sticker" }]);
      answers.dmAttachments = () => refuse("DISCORD_BUSY", 503);
      show();
      await screen.findByText("Lihat ini");
      approach();
      expect((await screen.findByText("stiker")).parentElement!.textContent).toBe("Horestiker");
      expect(screen.getByRole("button", { name: "Coba lagi memuat lampiran" })).toBeTruthy();
    });
  });

  it("asks once, whatever polls and writes come after, until an hour has passed", async () => {
    await shown([png]);
    await image();
    answers.dmThread = ({ since }) => since === 5 ? thread([message("m2", "Baru", { sentAt: now })], { version: 6, changesOnly: true, takenOverUntil: now + hour }) : null;
    await pass(3 * DM_THREAD_MS);
    answers.handBackDm = () => null;
    await user().click(await screen.findByRole("button", { name: "Kembalikan ke Gogo" }));
    act(() => { visible("hidden"); visible("visible"); });
    await pass(DM_THREAD_MS);
    expect(count("handBackDm")).toBe(1);
    expect(count("dmAttachments")).toBe(1);
    fireEvent.load(await image());
    const fresh = { ...png, url: `${png.url}&baru` };
    answers.dmAttachments = () => [fresh];
    await pass(DM_FILES_MS);
    act(() => { visible("hidden"); visible("visible"); });
    // A fresh address for the link, and the picture on screen isn't loaded again.
    await waitFor(async () => expect((await image()).closest("a")!.href).toBe(fresh.url));
    expect((await image()).getAttribute("src")).toBe(png.url);
  });

  it("gets a new address once when a picture doesn't load, then says so with a way to try again", async () => {
    await shown([png]);
    const fresh = { ...png, url: `${png.url}&baru` };
    answers.dmAttachments = () => [fresh];
    fireEvent.error(await image());
    await waitFor(async () => expect((await image()).getAttribute("src")).toBe(fresh.url));
    expect(count("dmAttachments")).toBe(2);
    fireEvent.error(await image());
    expect(await screen.findByText("Gambarnya tidak bisa dimuat.")).toBeTruthy();
    expect(screen.queryByRole("img", { name: "Gambar layar.png" })).toBeNull();
    await pass(3 * DM_THREAD_MS);
    expect(count("dmAttachments")).toBe(2);
    await user().click(screen.getByRole("button", { name: "Coba lagi memuat layar.png" }));
    fireEvent.load(await image());
    expect(count("dmAttachments")).toBe(3);
    expect(screen.queryByText("Gambarnya tidak bisa dimuat.")).toBeNull();
  });

  it("keeps the name and says why when Discord doesn't answer, and tries again on request", async () => {
    openChat();
    withFiles([stored(png)]);
    answers.dmAttachments = () => Response.json({ code: "DISCORD_BUSY", message: "Discord sedang sibuk atau tidak bisa dihubungi." }, { status: 503 });
    const { container } = show();
    await screen.findByText("Lihat ini");
    approach();
    expect(await screen.findByText(/Discord sedang sibuk/)).toBeTruthy();
    expect(screen.getByText("layar.png")).toBeTruthy();
    answers.dmAttachments = () => [png];
    await user().click(screen.getByRole("button", { name: "Coba lagi memuat lampiran" }));
    expect(await image()).toBeTruthy();
    await accessible(container);
  });

  it("says which file Discord no longer has, also of two with one name", async () => {
    await shown([png], [stored(png), stored(png)]);
    await image();
    expect(screen.getAllByRole("img", { name: "Gambar layar.png" })).toHaveLength(1);
    expect(screen.getByText("File ini sudah tidak ada di Discord.")).toBeTruthy();
  });
});

describe("starting a chat (#947)", () => {
  const rina = { discordId: "223456789012345678", name: "Rina", username: "rina.contoh", avatar: "https://cdn.discordapp.com/embed/avatars/1.png", member: null, conversation: null as string | null };
  const body = (name: string) => calls.filter((call) => call.name === name).map((call) => call.body);
  beforeEach(() => { answers.dms = () => ({ ...list, canStart: true }); answers.dmRecipient = () => rina; });
  async function begin() {
    const view = show();
    await user().click(await screen.findByRole("button", { name: "Pesan baru" }));
    return { ...view, dialog: within(await screen.findByRole("dialog", { name: "Pesan baru" })) };
  }
  async function typed(username = "@rina.contoh") {
    const { dialog } = await begin();
    await user().type(dialog.getByRole("textbox", { name: "Atau username Discord" }), username);
    await user().click(dialog.getByRole("button", { name: "Cari" }));
    return dialog;
  }

  it("isn't offered while the bot running can't send the notice first", async () => {
    answers.dms = () => list;
    show();
    await screen.findByRole("list", { name: "Percakapan" });
    expect(screen.queryByRole("button", { name: "Pesan baru" })).toBeNull();
  });

  it("shows who a username is, then sends one message under one id, retried after a lost answer, and opens the chat", async () => {
    let tries = 0;
    answers.startDm = () => { if (++tries === 1) throw new TypeError("offline"); return { id: "c1", queued: true }; };
    const dialog = await typed();
    expect((await dialog.findByText("@rina.contoh")).closest("p")!.textContent).toBe("Rina@rina.contohDiscord tidak terhubung ke akun di situs ini");
    expect(body("dmRecipient")).toEqual([{ username: "@rina.contoh" }]);
    const send = dialog.getByRole("button", { name: "Kirim sebagai Gogo" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect(dialog.getByText(/Gogo lebih dulu memberi tahu orang ini/)).toBeTruthy();
    await user().type(dialog.getByRole("textbox", { name: "Pesan pertama" }), "Halo Rina ");
    await accessible(document.body);
    vi.useFakeTimers({ now, shouldAdvanceTime: true });
    await user().click(send);
    expect((await dialog.findByRole("alert")).textContent).toContain("Periksa koneksi");
    await user().click(send);
    await waitFor(() => expect(window.location.search).toBe("?chat=c1"));
    expect(screen.queryByRole("dialog")).toBeNull();
    const [first, second] = body("startDm");
    expect(first).toEqual({ discordId: rina.discordId, text: "Halo Rina", clientId: expect.any(String) });
    expect(second).toEqual(first);
  });

  it("finds members from three characters on, and says why one may be missing", async () => {
    answers.dmRecipients = ({ search }) => search === "rania" ? [{ discordId: rina.discordId, name: "Rania Member", username: "rina.contoh" }] : [];
    const { dialog } = await begin();
    const box = dialog.getByRole("combobox", { name: "Cari anggota" });
    await user().type(box, "xy");
    expect(count("dmRecipients")).toBe(0);
    await user().type(box, "z");
    expect((await screen.findAllByText(/Anggota yang belum menautkan Discord tidak muncul di sini/)).length).toBeGreaterThan(0);
    await user().clear(box);
    await user().type(box, "rania");
    await user().click(await screen.findByRole("option", { name: /Rania Member/ }));
    expect(await dialog.findByRole("textbox", { name: "Pesan pertama" })).toBeTruthy();
    expect(body("dmRecipient")).toEqual([{ discordId: rina.discordId }]);
  });

  it.each(["DM_NOT_IN_SERVER", "DM_IS_BOT", "DISCORD_BUSY"])("stays with the pick and says why on %s", async (reason) => {
    answers.dmRecipient = () => refuse(reason, 404);
    const dialog = await typed();
    expect((await dialog.findByRole("alert")).textContent).toBe(`Ditolak: ${reason}`);
    expect((dialog.getByRole("textbox", { name: "Atau username Discord" }) as HTMLInputElement).value).toBe("@rina.contoh");
  });

  it("opens the conversation that is there rather than start another", async () => {
    answers.dmRecipient = () => ({ ...rina, conversation: "c1" });
    const dialog = await typed();
    expect(await dialog.findByText("Percakapan dengan Rina sudah ada.")).toBeTruthy();
    await user().click(dialog.getByRole("button", { name: "Buka percakapan" }));
    expect(await screen.findByRole("textbox", { name: "Balas sebagai Gogo" })).toBeTruthy();
    expect(count("startDm")).toBe(0);
  });

  it("keeps what was written as a draft when a colleague started the chat a moment ago", async () => {
    answers.startDm = () => ({ id: "c1", queued: false });
    const dialog = await typed();
    await user().type(await dialog.findByRole("textbox", { name: "Pesan pertama" }), "Halo Rina");
    await user().click(dialog.getByRole("button", { name: "Kirim sebagai Gogo" }));
    expect(await dialog.findByText(/Pesanmu belum dikirim/)).toBeTruthy();
    await user().click(dialog.getByRole("button", { name: "Buka percakapan" }));
    expect((await screen.findByRole("textbox", { name: "Balas sebagai Gogo" }) as HTMLTextAreaElement).value).toBe("Halo Rina");
  });

  it("doesn't take what was written for one person along to another", async () => {
    const dialog = await typed();
    await user().type(await dialog.findByRole("textbox", { name: "Pesan pertama" }), "Khusus Rina");
    await user().click(dialog.getByRole("button", { name: "Ganti orang" }));
    answers.dmRecipient = () => ({ ...rina, discordId: "323456789012345678", name: "Budi", username: "budi.contoh" });
    await user().type(dialog.getByRole("textbox", { name: "Atau username Discord" }), "budi.contoh");
    await user().click(dialog.getByRole("button", { name: "Cari" }));
    expect((await dialog.findByRole("textbox", { name: "Pesan pertama" }) as HTMLTextAreaElement).value).toBe("");
  });

  it("says when the day's limit is reached, and keeps the text", async () => {
    answers.startDm = () => refuse("DM_START_LIMIT", 429);
    const dialog = await typed();
    await user().type(await dialog.findByRole("textbox", { name: "Pesan pertama" }), "Halo");
    await user().click(dialog.getByRole("button", { name: "Kirim sebagai Gogo" }));
    expect((await dialog.findByRole("alert")).textContent).toBe("Ditolak: DM_START_LIMIT");
    expect((dialog.getByRole("textbox", { name: "Pesan pertama" }) as HTMLTextAreaElement).value).toBe("Halo");
  });
});

describe("reactions (#945)", () => {
  const like = { id: null, name: "👍", animated: false }, party = { id: "523456789012345678", name: "pesta", animated: true };
  const chips = () => within(screen.getByRole("list", { name: "Reaksi" })).getAllByRole("listitem").map(({ textContent }) => textContent);

  it("say who gave each, with a custom emoji from Discord or else its name, and follow the poll", async () => {
    openChat();
    answers.openDm = () => thread([message("m1", "Oke?", { reactions: [{ ...like, by: ["person", "gogo"] }, { ...party, by: ["gogo"] }, { ...party, id: "623456789012345678", name: "", by: ["person"] }] }), message("m2", "Tanpa reaksi")]);
    const { container } = show();
    await screen.findByText("Oke?");
    expect(chips()).toEqual(["👍 Rina dan Gogo", " Gogo", " Rina"]);
    const custom = screen.getByRole("img", { name: ":pesta:" });
    expect([custom.getAttribute("src"), custom.getAttribute("referrerpolicy")]).toEqual(["https://cdn.discordapp.com/emojis/523456789012345678.webp?size=48", "no-referrer"]);
    fireEvent.error(custom);
    fireEvent.error(screen.getByRole("img", { name: ":emoji:" }));
    expect(chips()).toEqual(["👍 Rina dan Gogo", ":pesta: Gogo", ":emoji: Rina"]);
    answers.dmThread = ({ since }) => since === 5 ? thread([message("m1", "Oke?", { reactions: [{ ...like, by: ["gogo"] }] })], { version: 6, changesOnly: true }) : null;
    await pass(DM_THREAD_MS);
    await waitFor(() => expect(chips()).toEqual(["👍 Gogo"]));
    await accessible(container);
  });

  it("aren't on a deleted message", async () => {
    openChat();
    answers.openDm = () => thread([message("m1", "", { deleted: true, reactions: [{ ...like, by: ["person"] }] })]);
    show();
    await screen.findByText("Pesan ini dihapus di Discord.");
    expect(screen.queryByRole("list", { name: "Reaksi" })).toBeNull();
  });
});

describe("a reply", () => {
  it("goes with one client id until the server has it, and shows waiting, then why it failed", async () => {
    openChat();
    let tries = 0;
    answers.replyDm = () => { if (++tries === 1) throw new TypeError("offline"); return { id: "r1" }; };
    show();
    const box = await screen.findByRole("textbox", { name: "Balas sebagai Gogo" });
    await user().type(box, "Halo Rina");
    await user().click(screen.getByRole("button", { name: "Kirim" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Periksa koneksi");
    expect((box as HTMLTextAreaElement).value).toBe("Halo Rina");
    const reply = message("r1", "Halo Rina", { author: "staff", staff: "Moderator Satu", state: "waiting", sentAt: now });
    answers.dmThread = () => thread([reply], { version: 6, changesOnly: true, takenOverUntil: now + 12 * hour, takenOverBy: "Moderator Satu" });
    await user().click(screen.getByRole("button", { name: "Kirim" }));
    expect(await screen.findByText("Menunggu dikirim Gogo")).toBeTruthy();
    expect(screen.getByText("Moderator Satu, sebagai Gogo")).toBeTruthy();
    expect((box as HTMLTextAreaElement).value).toBe("");
    const sent = calls.filter(({ name }) => name === "replyDm").map(({ body }) => body);
    expect(sent[0].clientId).toBeTruthy();
    expect(sent[1]).toEqual(sent[0]);
    answers.dmThread = () => thread([{ ...reply, state: "failed", failure: "closed" }], { version: 7, changesOnly: true, takenOverUntil: now + 12 * hour });
    await pass(DM_THREAD_MS);
    expect(await screen.findByText(/Tidak terkirim: DM orang ini tertutup/)).toBeTruthy();
    // Sending again is a new reply.
    await user().click(screen.getByRole("button", { name: "Kirim lagi" }));
    const again = calls.filter(({ name }) => name === "replyDm").at(-1)!.body;
    expect(again.text).toBe("Halo Rina");
    expect(again.clientId).not.toBe(sent[0].clientId);
  });

  it("goes with Ctrl+Enter", async () => {
    openChat();
    answers.replyDm = () => ({ id: "r1" });
    show();
    await user().type(await screen.findByRole("textbox", { name: "Balas sebagai Gogo" }), "Halo{Enter}Rina{Control>}{Enter}{/Control}");
    await waitFor(() => expect(calls.find(({ name }) => name === "replyDm")?.body.text).toBe("Halo\nRina"));
  });

  it("can't be longer than Discord takes", async () => {
    openChat();
    show();
    const box = await screen.findByRole("textbox", { name: "Balas sebagai Gogo" });
    await user().click(box);
    await user().paste("x".repeat(2_001));
    expect(screen.getByText("2.001 dari 2.000 karakter")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Kirim" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("a takeover", () => {
  it("says who holds the conversation and until when, and hands it back", async () => {
    openChat();
    answers.openDm = () => thread([message("m1", "Halo")], { takenOverUntil: now + hour, takenOverBy: "Moderator Satu" });
    answers.handBackDm = () => null;
    const { container } = show();
    expect((await screen.findByText("Dipegang pengurus.")).closest("p")!.textContent).toMatch(/Gogo tidak menjawab sendiri di sini sampai 25 Des 2026.*11\.00 WIB.*Moderator Satu/);
    answers.dmThread = () => thread([], { version: 6, changesOnly: true });
    await user().click(screen.getByRole("button", { name: "Kembalikan ke Gogo" }));
    expect(await screen.findByText("Gogo menjawab sendiri.")).toBeTruthy();
    expect(count("handBackDm")).toBe(1);
    await accessible(container);
  });

  it("ends on its own at its time, without a change from the server", async () => {
    openChat();
    answers.openDm = () => thread([message("m1", "Halo")], { takenOverUntil: now + hour });
    show();
    await screen.findByText("Dipegang pengurus.");
    await pass(hour + 60_000);
    expect(await screen.findByText("Gogo menjawab sendiri.")).toBeTruthy();
  });
});

it("offers deleting a conversation only to those who may delete accounts", async () => {
  openChat();
  answers.removeDm = () => null;
  show();
  await screen.findByRole("textbox", { name: "Balas sebagai Gogo" });
  expect(screen.queryByRole("button", { name: "Hapus percakapan dari situs" })).toBeNull();
  cleanup();
  show(viewerOf("owner"));
  await user().click(await screen.findByRole("button", { name: "Hapus percakapan dari situs" }));
  await user().click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Hapus" }));
  await waitFor(() => expect(window.location.search).toBe(""));
  expect(count("removeDm")).toBe(1);
});

describe("Riwayat's DM area", () => {
  it("lists who did what, without any text, and only for those who may read DMs", async () => {
    const person = { discordId: "223456789012345678", name: "Rina" };
    expect((["opened", "started", "replied", "takenOver", "handedBack", "deleted"] as const).map((action) => dmSentence({ action, person }))).toEqual([
      "membuka DM dengan Rina", "memulai DM dengan Rina sebagai Gogo", "membalas DM Rina sebagai Gogo", "mengambil alih DM dengan Rina dari Gogo", "mengembalikan DM dengan Rina ke Gogo", "menghapus DM dengan Rina dari situs",
    ]);
    answers.dmAudit = () => ({ page: [{ id: "a1", at: now, action: "opened", actor: "Moderator Satu", person: { ...person, name: null } }], isDone: true, continueCursor: "" });
    answers.auditLog = () => ({ page: [], isDone: true, continueCursor: "" });
    window.history.replaceState(null, "", "/dashboard/gogo/riwayat?area=dms");
    const audit = (viewer: DashboardViewer) => render(<MemberProvider><ViewerContext.Provider value={viewer}><GogoAudit /></ViewerContext.Provider></MemberProvider>);
    audit(moderator);
    expect((await screen.findByText("Moderator Satu")).parentElement!.textContent).toBe("Moderator Satu membuka DM dengan ID Discord 223456789012345678");
    cleanup(); calls.length = 0;
    audit(viewerOf("admin"));
    await screen.findByText("Belum ada perubahan.");
    expect(count("dmAudit")).toBe(0);
  });
});

it("starts over from a page that isn't only changes", () => {
  const next = thread([message("m9", "Terbaru")], { version: 9, before: "c" });
  expect(mergeThread(thread([message("m1", "Lama")]), next)).toBe(next);
});
