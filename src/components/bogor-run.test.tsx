import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BogorRun } from "./bogor-run";
import type { Board, Saved, SubmitResult } from "@/lib/bogor-run/online";
import { weekKey, weekLabel } from "@/lib/bogor-run/leaderboard";
import type { FinishedRun, RunnerOptions, Snapshot } from "@/lib/bogor-run/runtime";

const game = vi.hoisted(() => ({
  mount: vi.fn(), action: vi.fn(), duck: vi.fn(), togglePause: vi.fn(), pause: vi.fn(), dispose: vi.fn(), setReduced: vi.fn(), setVisible: vi.fn(),
  toggleAutoplay: vi.fn(), leave: vi.fn(), unlock: vi.fn(), setSound: vi.fn(), adopt: vi.fn(), restore: vi.fn(),
}));
const online = vi.hoisted(() => ({
  prefetchTicket: vi.fn(), takeTicket: vi.fn(), ticketPending: vi.fn(), keepTicketFresh: vi.fn(), signedIn: vi.fn(), submitRun: vi.fn(), leaderboard: vi.fn(),
  signInToSave: vi.fn(), takePendingRun: vi.fn(), isOutdated: vi.fn(),
}));
const stopTickets = vi.hoisted(() => vi.fn());
vi.mock("@/lib/bogor-run/runtime", () => ({ mountRunner: game.mount }));
vi.mock("@/lib/bogor-run/online", () => online);
vi.mock("./experience-provider", () => ({ useExperience: () => ({ animated: true }) }));

let publish: (snapshot: Snapshot) => void;
let hooks: RunnerOptions;
let visibility: IntersectionObserverCallback;
const running: Snapshot = { phase: "running", score: 12, tick: 65 * 120 + 30, best: 20, message: "", autoplay: false, flash: 0, sound: true, finished: false, countdown: 0 };
const over: Snapshot = { ...running, phase: "over", score: 42, tick: 4 * 120, best: 42, message: "Angkot duluan!" };
const finished: FinishedRun = { seed: 7, token: "signed", inputs: [120, 1], endTick: 480, score: 42 };
// The current WIB week, so "minggu ini" stays true on any date; the "minggu lalu" test uses a 2020 key.
const thisWeek = weekKey(Date.now());
const week = (signedIn = false): Board => ({
  key: thisWeek, signedIn,
  entries: [
    { id: "a" as Board["entries"][number]["id"], rank: 1, name: "Cici L.", score: 677, endTick: 125 * 120, you: false },
    { id: "b" as Board["entries"][number]["id"], rank: 2, name: "Bima S.", score: 57, endTick: 14 * 120, you: signedIn },
    { id: "c" as Board["entries"][number]["id"], rank: 2, name: "Rania P.", score: 57, endTick: null, you: false },
  ],
  you: signedIn ? { rank: 2, score: 57, endTick: 14 * 120, hidden: false } : null,
});
const allTime: Board = { key: "all", signedIn: true, entries: [{ id: "d" as Board["entries"][number]["id"], rank: 1, name: "Dimas W.", score: 4210, endTick: 3600 * 120, you: false }], you: { rank: 23, score: 1210, endTick: 95 * 120, hidden: false } };
const saved: Saved = { ok: true, score: 42, week: { key: thisWeek, best: 42, rank: 3, improved: true }, all: { best: 1204, rank: 17, improved: false } };

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
  game.mount.mockImplementation(async (_canvas, callback, _reduced, options) => { publish = callback; hooks = options; return game; });
  game.action.mockReturnValue("start");
  online.prefetchTicket.mockResolvedValue(null);
  online.takeTicket.mockReturnValue(null);
  online.ticketPending.mockReturnValue(false);
  online.keepTicketFresh.mockReturnValue(stopTickets);
  online.signedIn.mockResolvedValue(false);
  online.leaderboard.mockImplementation(async (period: string) => period === "all" ? allTime : week());
  online.submitRun.mockResolvedValue(saved);
  online.signInToSave.mockResolvedValue({ error: "Belum bisa membuka Google login." });
  online.takePendingRun.mockReturnValue(null);
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: IntersectionObserverCallback) { visibility = callback; }
    observe() { queueMicrotask(() => visibility([{ isIntersecting: true, intersectionRatio: 1 } as IntersectionObserverEntry], this as unknown as IntersectionObserver)); }
    disconnect() {}
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

async function ready() {
  const button = screen.getByRole("button", { name: "Ikut main: Bogor Run" });
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  return button;
}
const announcements = () => screen.getAllByRole("status").map((region) => region.textContent).join(" | ");

describe("footer game controls", () => {
  it("starts explicitly and scopes jump, duck and pause keys to the game, without repeated-key jumps", async () => {
    render(<><BogorRun/><button>Di luar game</button></>);
    const user = userEvent.setup(); const stage = await ready();
    expect(game.action).not.toHaveBeenCalled();
    await user.click(stage); expect(game.action).toHaveBeenCalledOnce();
    expect(online.keepTicketFresh).toHaveBeenCalledOnce(); // a ticket stays ready for every run and restart
    online.ticketPending.mockReturnValue(true);
    expect(hooks.ticketPending?.()).toBe(true); // a run started without one waits a moment for it
    act(() => publish(running));
    game.action.mockReturnValue("jump");
    await user.keyboard(" "); expect(game.action).toHaveBeenCalledTimes(2);
    await user.keyboard("{ArrowUp}"); expect(game.action).toHaveBeenCalledTimes(3);
    fireEvent.keyDown(stage, { key: " ", repeat: true }); expect(game.action).toHaveBeenCalledTimes(3);
    await user.keyboard("{ArrowDown>}");
    expect(game.duck).toHaveBeenLastCalledWith(true);
    fireEvent.keyDown(stage, { key: "ArrowDown", repeat: true }); expect(game.duck).toHaveBeenCalledOnce();
    await user.keyboard("{/ArrowDown}");
    expect(game.duck).toHaveBeenLastCalledWith(false);
    await user.keyboard("p"); expect(game.togglePause).toHaveBeenCalledOnce();
    expect(game.unlock).toHaveBeenCalled();
    // W and S play like the arrows, in either case, and key repeat is ignored for them too.
    await user.keyboard("w"); expect(game.action).toHaveBeenCalledTimes(4);
    await user.keyboard("W"); expect(game.action).toHaveBeenCalledTimes(5);
    fireEvent.keyDown(stage, { key: "w", repeat: true }); expect(game.action).toHaveBeenCalledTimes(5);
    await user.keyboard("{s>}");
    expect(game.duck).toHaveBeenLastCalledWith(true);
    fireEvent.keyDown(stage, { key: "s", repeat: true }); expect(game.duck).toHaveBeenCalledTimes(3);
    await user.keyboard("{/s}");
    expect(game.duck).toHaveBeenLastCalledWith(false);
    expect(game.duck).toHaveBeenCalledTimes(4);
    expect(screen.getByRole("group", { name: "Skor dan waktu permainan" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Di luar game" }));
    expect(game.pause).toHaveBeenCalledOnce();
    expect(game.duck).toHaveBeenLastCalledWith(false); // a crouch never outlives focus
    await user.keyboard(" "); expect(game.action).toHaveBeenCalledTimes(5);
  });

  it("sends the pause and jump keys to a stopped game when focus was lost to the page, and leaves the page's keys alone otherwise", async () => {
    render(<><BogorRun/><button>Di luar game</button></>); const stage = await ready();
    const arena = screen.getByRole("region", { name: /^Bogor Run/ });
    const box = vi.spyOn(arena, "getBoundingClientRect").mockReturnValue({ top: 88, bottom: 728, height: 640 } as DOMRect);
    const press = (key: string, target: Element = document.body, init: KeyboardEventInit = {}) => fireEvent.keyDown(target, { key, ...init });
    // The invitation is showing: the page keeps its keys, so Space still scrolls.
    expect(press(" ")).toBe(true);
    expect(game.action).not.toHaveBeenCalled();
    // A run paused by a click outside the game: focus is on the page, and P or Space brings the run back.
    act(() => publish({ ...running, phase: "paused" }));
    (document.activeElement as HTMLElement | null)?.blur();
    game.action.mockReturnValue("resume");
    expect(press("p")).toBe(false);
    expect(game.togglePause).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(stage); // the game has the keys again
    stage.blur();
    expect(press(" ")).toBe(false); // and the page does not scroll
    expect(press("ArrowUp")).toBe(false);
    expect(press("w")).toBe(false);
    expect(game.action).toHaveBeenCalledTimes(3);
    expect(press(" ", document.body, { repeat: true })).toBe(false);
    expect(game.action).toHaveBeenCalledTimes(3); // a held key does not act twice
    // Keys with their own target, modified keys and other keys are left alone.
    expect(press(" ", screen.getByRole("button", { name: "Di luar game" }))).toBe(true);
    expect(press(" ", document.body, { ctrlKey: true })).toBe(true);
    expect(press("ArrowDown")).toBe(true);
    expect(game.action).toHaveBeenCalledTimes(3);
    // The game scrolled mostly out of view: Space belongs to the page again.
    box.mockReturnValue({ top: -500, bottom: 140, height: 640 } as DOMRect);
    expect(press(" ")).toBe(true);
    expect(game.action).toHaveBeenCalledTimes(3);
    box.mockReturnValue({ top: 88, bottom: 728, height: 640 } as DOMRect);
    // After a crash Space restarts; Esc has nothing to resume.
    act(() => publish(over));
    game.action.mockReturnValue("start");
    expect(press("Escape")).toBe(false);
    expect(game.togglePause).toHaveBeenCalledOnce();
    expect(press(" ")).toBe(false);
    expect(game.action).toHaveBeenCalledTimes(4);
    // Back at the invitation the listener is gone.
    act(() => publish({ ...running, phase: "idle" }));
    expect(press(" ")).toBe(true);
    expect(game.action).toHaveBeenCalledTimes(4);
  });

  it("shows keyboard players the keys on their first run, and speaks the controls for the input in use", async () => {
    render(<BogorRun/>); const user = userEvent.setup(); const stage = await ready();
    await user.click(stage);
    act(() => publish(running));
    const keys = screen.getByText(/atau klik untuk lompat/).closest("[data-kind]")!;
    expect(keys.getAttribute("data-kind")).toBe("keys");
    expect(keys.getAttribute("aria-hidden")).toBe("true"); // the status line says it for screen readers
    expect(keys.textContent).toContain("W");
    expect(keys.textContent).toContain("S");
    expect(announcements()).toContain("Spasi, panah atas atau W untuk lompat, tahan panah bawah atau S untuk menunduk. P untuk jeda.");
    // On a touch screen the hint and the spoken controls name the taps and the pad instead.
    cleanup();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(pointer: coarse)", addEventListener() {}, removeEventListener() {} }));
    render(<BogorRun/>); await user.click(await ready());
    act(() => publish(running));
    expect(document.querySelector("[data-kind]")!.getAttribute("data-kind")).toBe("touch");
    expect(announcements()).toContain("Ketuk di mana saja untuk lompat, tahan tombol Menunduk untuk menunduk.");
    expect(announcements()).not.toContain("Spasi");
    expect(screen.getByRole("button", { name: "Suara dan getar permainan" })).toBeTruthy(); // the speaker button also switches the crash buzz
  });

  it("jumps on a press anywhere in the arena and ducks while the pad is held", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(pointer: coarse)", addEventListener() {}, removeEventListener() {} }));
    render(<BogorRun/>); await ready();
    expect(screen.queryByRole("button", { name: "Tahan untuk menunduk" })).toBeNull(); // the pad belongs to the play view
    act(() => publish(running));
    const arena = screen.getByRole("button", { name: "Arena Bogor Run: ketuk di mana saja untuk lompat" });
    const pad = screen.getByRole("button", { name: "Tahan untuk menunduk" });
    vi.spyOn(arena, "getBoundingClientRect").mockReturnValue({ top: 100, height: 400 } as DOMRect);
    game.action.mockReturnValue("jump");
    // High or low, where a thumb rests: every press on the scene is a jump, taken on the press.
    for (const [pointerId, clientY] of [[1, 150], [2, 450], [3, 495]]) {
      fireEvent.pointerDown(arena, { pointerId, pointerType: "touch", clientY });
      fireEvent.pointerUp(arena, { pointerId, pointerType: "touch", clientY });
      fireEvent.click(arena); // the press already jumped; its click is not a second action
    }
    expect(game.action).toHaveBeenCalledTimes(3);
    expect(game.duck).not.toHaveBeenCalled();
    fireEvent.pointerDown(arena, { pointerId: 4, pointerType: "mouse", button: 2, clientY: 150 });
    expect(game.action).toHaveBeenCalledTimes(3); // only the main mouse button plays
    fireEvent.pointerDown(pad, { pointerId: 5, pointerType: "touch" });
    expect(game.duck).toHaveBeenLastCalledWith(true);
    expect(fireEvent.mouseDown(pad)).toBe(false); // focus stays on the game button, whose blur would end the crouch
    expect(fireEvent.contextMenu(pad)).toBe(false); // a long hold never opens the browser's menu
    fireEvent.pointerCancel(pad, { pointerId: 5, pointerType: "touch" });
    expect(game.duck).toHaveBeenLastCalledWith(false);
    expect(game.action).toHaveBeenCalledTimes(3);
    expect(game.unlock).toHaveBeenCalled();
    // Stopped games act on the click only, so a swipe to scroll never restarts them, and the pad does nothing.
    act(() => publish(over));
    game.action.mockReturnValue("start");
    fireEvent.pointerDown(arena, { pointerId: 6, pointerType: "touch", clientY: 450 });
    fireEvent.pointerDown(pad, { pointerId: 7, pointerType: "touch" });
    expect(game.action).toHaveBeenCalledTimes(3);
    expect(game.duck).toHaveBeenCalledTimes(2);
    await new Promise((resolve) => setTimeout(resolve, 520));
    fireEvent.click(arena);
    expect(game.action).toHaveBeenCalledTimes(4);
    act(() => publish(running));
    const hint = await waitFor(() => { const card = document.querySelector("[data-kind='touch']"); expect(card).not.toBeNull(); return card!; });
    expect(hint.textContent).toContain("Ketuk di mana saja untuk lompat");
    expect(hint.textContent).toContain("Tahan tombol Menunduk untuk menunduk");
  });

  it("keeps score changes out of live announcements, flashes milestones, and exposes pause/retry controls", async () => {
    render(<BogorRun/>); await ready();
    act(() => publish(running));
    const announcement = announcements();
    act(() => publish({ ...running, score: 13 }));
    expect(announcements()).toBe(announcement);
    act(() => publish({ ...running, score: 503, flash: 500 }));
    expect(screen.getByText("500").hasAttribute("data-flash")).toBe(true);
    act(() => publish({ ...running, phase: "paused" }));
    await userEvent.click(screen.getByRole("button", { name: "Lanjutkan permainan" }));
    expect(game.togglePause).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Lanjut main: Bogor Run" }));
    act(() => publish(over));
    expect(announcements()).toContain("Skor 42. Waktu 4 detik. Rekor 42.");
    await userEvent.click(screen.getByRole("button", { name: "Main lagi: Bogor Run" }));
    expect(game.action).toHaveBeenCalledOnce();
  });

  it("runs a game-time stopwatch beside SKOR and REKOR that holds while paused and ends on the game-over panel", async () => {
    render(<BogorRun/>); await ready();
    const hud = () => screen.getByLabelText("Skor dan waktu permainan");
    act(() => publish({ ...running, tick: 0 }));
    expect(hud().textContent).toBe("SKOR 012REKOR 020WAKTU 00:00");
    act(() => publish(running)); // 65.25 s of ticks
    const clock = within(hud()).getByText("01:05");
    expect(clock.getAttribute("datetime")).toBe("PT1M5S");
    act(() => publish({ ...running, phase: "paused" })); // a pause (or a kept run after a reload) carries its tick
    expect(within(hud()).getByText("01:05")).toBeTruthy();
    expect(announcements()).not.toContain("01:05"); // the ticking clock is never announced
    act(() => publish({ ...running, tick: 3599 * 120 + 119 }));
    expect(within(hud()).getByText("59:59")).toBeTruthy();
    act(() => publish({ ...over, tick: 432_000, finished: true, message: "Selesai! 1 jam penuh" }));
    expect(within(hud()).getByText("60:00")).toBeTruthy();
    expect(announcements()).toContain("Waktu 60 menit.");
    act(() => publish(over));
    expect(screen.getAllByText("Kamu dapat 42 poin dalam 00:04.").length).toBeGreaterThan(0); // on the stage and in the panel
  });

  it("shows the resume count over the scene and says once that the run is about to go on", async () => {
    render(<BogorRun/>); await ready();
    act(() => publish({ ...running, phase: "paused" }));
    expect(screen.getByRole("region", { name: "Papan skor" })).toBeTruthy();
    act(() => publish({ ...running, countdown: 3 }));
    expect(screen.queryByRole("region", { name: "Papan skor" })).toBeNull(); // the board steps aside, so the course is in view
    expect(screen.getByText("3").closest("[aria-hidden='true']")).toBeTruthy();
    expect(announcements()).toContain("Bersiap, permainan lanjut dalam hitungan tiga.");
    act(() => publish({ ...running, countdown: 1 }));
    expect(screen.getByText("1")).toBeTruthy();
    expect(announcements()).toContain("Bersiap, permainan lanjut dalam hitungan tiga."); // one message for the whole count
    act(() => publish(running));
    expect(screen.queryByText("1")).toBeNull();
    expect(announcements()).toContain("Sekarang giliranmu.");
  });

  it("toggles sound with a pressed-state button while playing", async () => {
    render(<BogorRun/>); await ready();
    expect(screen.queryByRole("button", { name: "Suara permainan" })).toBeNull(); // the silent demo needs no mute
    act(() => publish(running));
    const mute = screen.getByRole("button", { name: "Suara permainan" });
    expect(mute.getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(mute);
    expect(game.setSound).toHaveBeenCalledWith(false);
    act(() => publish({ ...running, sound: false }));
    expect(mute.getAttribute("aria-pressed")).toBe("false");
  });

  it("pauses outside the viewport and disposes on unmount", async () => {
    const { unmount } = render(<BogorRun/>); await ready();
    act(() => visibility([{ isIntersecting: false, intersectionRatio: 0 } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(game.setVisible).toHaveBeenLastCalledWith(false);
    await waitFor(() => expect(online.keepTicketFresh).toHaveBeenCalledOnce());
    unmount(); expect(game.dispose).toHaveBeenCalledOnce();
    expect(stopTickets).toHaveBeenCalledOnce(); // no ticket renewals once the game is gone
  });

  it("keeps game keys working after the mute and board buttons are clicked mid-run", async () => {
    const user = userEvent.setup();
    render(<BogorRun/>); const stage = await ready();
    await user.click(stage);
    act(() => publish(running));
    game.action.mockReturnValue("jump");
    await user.click(screen.getByRole("button", { name: "Suara permainan" }));
    expect(game.setSound).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(stage); // Space now jumps instead of toggling the sound back on
    await user.keyboard(" "); expect(game.action).toHaveBeenCalledTimes(2);
    expect(game.setSound).toHaveBeenCalledOnce();
    // Arrow keys reach the game from any game control, and never scroll the page.
    screen.getByRole("button", { name: "Kembali ke komunitas" }).focus();
    expect(fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" })).toBe(false);
    expect(game.action).toHaveBeenCalledTimes(3);
    await user.click(screen.getByRole("button", { name: "Papan skor" }));
    expect(game.pause).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(stage);
    act(() => publish({ ...running, phase: "paused" }));
    await user.keyboard("p"); expect(game.togglePause).toHaveBeenCalledOnce();
  });

  it("resumes with P or Esc from inside the board and hands focus back to the game", async () => {
    const user = userEvent.setup();
    render(<BogorRun/>); const stage = await ready();
    act(() => publish({ ...running, phase: "paused" }));
    const [weekTab] = within(screen.getByRole("region", { name: "Papan skor" })).getAllByRole("tab");
    weekTab.focus();
    await user.keyboard(" "); // Space and arrows keep working the tabs
    expect(game.action).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(game.togglePause).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(stage);
    act(() => publish({ ...running, phase: "paused" }));
    weekTab.focus();
    await user.keyboard("P");
    expect(game.togglePause).toHaveBeenCalledTimes(2);
    // Browser shortcuts such as Ctrl+P (print) are left alone.
    expect(fireEvent.keyDown(stage, { key: "p", ctrlKey: true })).toBe(true);
    expect(game.togglePause).toHaveBeenCalledTimes(2);
  });

  it("keeps focus in the game when the scenery is pressed mid-run, so the run does not pause", async () => {
    render(<BogorRun invitation={<p>Gabung member</p>}/>); await ready();
    expect(fireEvent.mouseDown(screen.getByText("Gabung member"))).toBe(true); // idle copy stays selectable
    act(() => publish(running));
    const arena = screen.getByRole("region", { name: /^Bogor Run/ });
    expect(fireEvent.mouseDown(screen.getByLabelText("Skor dan waktu permainan"))).toBe(false);
    expect(fireEvent.mouseDown(arena)).toBe(false);
    expect(fireEvent.mouseDown(screen.getByRole("button", { name: "Kembali ke komunitas" }))).toBe(true);
  });

  it("stands the dino only when the last finger leaves the duck pad, and lets another finger jump meanwhile", async () => {
    render(<BogorRun/>); await ready();
    act(() => publish(running));
    const pad = screen.getByRole("button", { name: "Tahan untuk menunduk" });
    game.action.mockReturnValue("jump");
    fireEvent.pointerDown(pad, { pointerId: 1, pointerType: "touch" });
    fireEvent.pointerDown(pad, { pointerId: 2, pointerType: "touch" });
    fireEvent.pointerUp(pad, { pointerId: 2, pointerType: "touch" });
    expect(game.duck.mock.calls).toEqual([[true], [true]]); // the first thumb still holds the crouch
    fireEvent.pointerDown(screen.getByRole("button", { name: /^Arena Bogor Run/ }), { pointerId: 3, pointerType: "touch" });
    expect(game.action).toHaveBeenCalledOnce(); // the other thumb's jump reaches the game; it decides what a crouch allows
    expect(game.duck).toHaveBeenCalledTimes(2);
    fireEvent.lostPointerCapture(pad, { pointerId: 2, pointerType: "touch" });
    fireEvent.pointerUp(pad, { pointerId: 1, pointerType: "touch" });
    expect(game.duck).toHaveBeenLastCalledWith(false);
    expect(game.duck).toHaveBeenCalledTimes(3);
  });

  it("lets visitors pause autoplay and return from a personal run to the invitation", async () => {
    render(<BogorRun invitation={<a href="#join">Gabung member</a>}/>); await ready();
    act(() => publish({ ...running, phase: "idle", autoplay: true }));
    await userEvent.click(screen.getByRole("button", { name: "Jeda permainan otomatis" }));
    expect(game.toggleAutoplay).toHaveBeenCalledOnce();
    expect(screen.queryByRole("region", { name: "Papan skor" })).toBeNull();
    act(() => publish(running));
    const invitation = screen.getByText("Gabung member").parentElement!;
    expect(invitation.hasAttribute("inert")).toBe(true);
    expect(invitation.getAttribute("aria-hidden")).toBe("true");
    expect(document.documentElement.dataset.bogorRun).toBe("playing"); // the page's signal that the play view is up
    // Mid-run the link pauses and keeps the run; only from the pause (or a crash) does it leave.
    await userEvent.click(screen.getByRole("button", { name: "Kembali ke komunitas" }));
    expect(game.pause).toHaveBeenCalledOnce();
    expect(game.leave).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Lompat: Bogor Run" })); // Space resumes, never leaves
    act(() => publish({ ...running, phase: "paused" }));
    await userEvent.click(screen.getByRole("button", { name: "Kembali ke komunitas" }));
    expect(game.leave).toHaveBeenCalledOnce();
    act(() => publish({ ...running, phase: "idle", autoplay: true }));
    expect(document.documentElement.dataset.bogorRun).toBeUndefined();
    expect(invitation.hasAttribute("inert")).toBe(false);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("link", { name: "Gabung member" })));
  });

  it("uses the Rising Star skin unlocked on /rai for the poster and the runner", async () => {
    localStorage.setItem("gdgoc:bogor-run:skin:v1", "rising-star");
    const { container } = render(<BogorRun/>);
    await ready();
    expect(hooks?.skin).toBe("rising-star");
    await waitFor(() => expect(container.querySelector("[data-skin]")?.getAttribute("data-skin")).toBe("rising-star"));
    cleanup(); localStorage.clear();
    render(<BogorRun/>);
    await ready();
    expect(hooks?.skin).toBe("classic");
  });

  it("offers a recoverable asset-load failure", async () => {
    game.mount.mockRejectedValueOnce(new Error("offline"));
    render(<BogorRun/>);
    await userEvent.click(await screen.findByRole("button", { name: "Muat ulang game" }));
    await ready(); expect(game.mount).toHaveBeenCalledTimes(2);
  });
});

describe("leaderboard panel", () => {
  it("opens on pause with weekly and all-time tabs, and closes from its toggle", async () => {
    const user = userEvent.setup();
    render(<BogorRun/>); await ready();
    act(() => publish(running));
    const toggle = screen.getByRole("button", { name: "Papan skor" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await user.click(toggle);
    expect(game.pause).toHaveBeenCalledOnce();
    act(() => publish({ ...running, phase: "paused" }));
    const panel = screen.getByRole("region", { name: "Papan skor" });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const list = await within(panel).findByRole("tabpanel");
    await within(list).findByText("Cici L.");
    expect(within(list).getAllByText("02")).toHaveLength(2); // ties share a rank
    // Each best shows its saved run time, and older bests saved without one show a dash.
    const rows = within(list).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      "01Cici L.02:05waktu 2 menit 5 detik677", "02Bima S.00:14waktu 14 detik57", "02Rania P.–waktu tidak tercatat57",
    ]);
    expect(within(rows[0]).getByText("02:05").closest("time")?.getAttribute("datetime")).toBe("PT2M5S");
    expect(online.leaderboard).toHaveBeenCalledWith("week");
    expect(within(panel).getByText(weekLabel(thisWeek))).toBeTruthy();
    expect(within(panel).getByRole("link", { name: /Lihat 100 besar/ }).getAttribute("href")).toBe("/dashboard/papan-skor");

    const [weekTab, allTab] = within(panel).getAllByRole("tab");
    expect(weekTab.getAttribute("aria-selected")).toBe("true");
    weekTab.focus();
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(allTab);
    expect(allTab.getAttribute("aria-selected")).toBe("true");
    expect(online.leaderboard).toHaveBeenLastCalledWith("all");
    await within(panel).findByText("Dimas W.");
    expect(within(panel).getByText("peringkat #23")).toBeTruthy(); // your rank outside the top 10
    expect(within(panel).getByText("60:00")).toBeTruthy(); // a best that lasted the full hour
    expect(within(panel).getByText("peringkat #23").parentElement?.textContent).toBe("Kamu peringkat #2301:35waktu 1 menit 35 detik1210");

    await user.click(toggle);
    expect(panel.hidden).toBe(true);
    act(() => publish(over));
    expect(panel.hidden).toBe(false); // a new stop reopens it
  });

  it("saves a signed-in player's run and announces the rank politely", async () => {
    online.signedIn.mockResolvedValue(true);
    let resolve!: (value: Saved) => void;
    online.submitRun.mockReturnValue(new Promise((done) => { resolve = done; }));
    render(<BogorRun/>); await ready();
    act(() => publish(running));
    act(() => { hooks.finish?.(finished); publish(over); });
    expect(await screen.findByText("Menyimpan skor…")).toBeTruthy();
    expect(online.submitRun).toHaveBeenCalledWith(finished);
    await act(async () => resolve(saved));
    expect(screen.getByText("Tersimpan · peringkat #3 minggu ini")).toBeTruthy();
    expect(announcements()).toContain("Tersimpan · peringkat #3 minggu ini.");
    await waitFor(() => expect(online.leaderboard).toHaveBeenCalledWith("all"));
  });

  it("offers guests the Google sign-in that carries the run, and explains unranked runs", async () => {
    render(<BogorRun/>); await ready();
    act(() => publish(running));
    act(() => { hooks.finish?.(finished); publish(over); });
    const signIn = await screen.findByRole("button", { name: /Masuk untuk simpan skor/ });
    expect(online.submitRun).not.toHaveBeenCalled();
    await userEvent.click(signIn);
    expect(online.signInToSave).toHaveBeenCalledWith(finished, expect.any(Number));
    expect(await screen.findAllByText("Belum bisa membuka Google login.")).toHaveLength(2); // on the card and announced

    game.action.mockReturnValue("start");
    act(() => publish(running));
    act(() => { hooks.finish?.({ ...finished, token: null, unranked: "ticket" }); publish(over); });
    expect(await screen.findAllByText(/tiket skornya belum sampai dari server/)).toHaveLength(2); // the real reason, shown and announced
    expect(screen.queryByRole("button", { name: /Masuk untuk simpan skor/ })).toBeNull();
    act(() => publish(running));
    act(() => { hooks.finish?.({ ...finished, token: null, unranked: "log" }); publish(over); });
    expect(await screen.findAllByText(/ditekan lebih dari 10\.000 kali/)).toHaveLength(2);
    expect(screen.queryByText(/server skor belum tersambung/)).toBeNull();
    online.isOutdated.mockReturnValue(true); // the server runs a newer engine: no ticket until this tab reloads
    act(() => publish(running));
    act(() => { hooks.finish?.({ ...finished, token: null, unranked: "ticket" }); publish(over); });
    expect(await screen.findAllByText(/game sudah diperbarui\. Muat ulang halaman/)).toHaveLength(2);
  });

  it("celebrates a run that lasted the full hour and saves it like any other", async () => {
    online.signedIn.mockResolvedValue(true);
    render(<BogorRun/>); await ready();
    act(() => publish(running));
    const hour: FinishedRun = { ...finished, endTick: 432_000, score: 137_403 };
    act(() => { hooks.finish?.(hour); publish({ ...over, message: "Selesai! 1 jam penuh", score: 137_403, best: 137_403, finished: true }); });
    expect(screen.getAllByText("Selesai! 1 jam penuh").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Kamu bertahan satu jam penuh: 137403 poin/).length).toBeGreaterThan(0);
    await waitFor(() => expect(online.submitRun).toHaveBeenCalledWith(hour));
    expect(await screen.findByText("Tersimpan · peringkat #3 minggu ini")).toBeTruthy();
    expect(announcements()).toContain("Selesai! 1 jam penuh Skor 137403.");
  });

  it("says a run saved to the week it began in when that week has just ended", async () => {
    online.signedIn.mockResolvedValue(true);
    online.submitRun.mockResolvedValue({ ...saved, week: { ...saved.week, key: "2020-01-06" } });
    render(<BogorRun/>); await ready();
    act(() => { hooks.finish?.(finished); publish(over); });
    expect(await screen.findByText("Tersimpan · peringkat #3 minggu lalu")).toBeTruthy();
  });

  it("shows server rejections and lets a dropped connection retry", async () => {
    online.signedIn.mockResolvedValue(true);
    online.submitRun.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ ok: false, code: "INVALID", message: "Skor ini tidak bisa diverifikasi." });
    render(<BogorRun/>); await ready();
    act(() => { hooks.finish?.(finished); publish(over); });
    await userEvent.click(await screen.findByRole("button", { name: "Coba simpan lagi" }));
    expect(await screen.findAllByText("Skor ini tidak bisa diverifikasi.")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Coba simpan lagi" })).toBeNull();
  });

  it("submits the pending run after Google sends the player back, and tidies the URL", async () => {
    window.history.replaceState(null, "", "/?world=kampus&skor=simpan#join");
    const pending = { ...finished, endedAt: Date.now() - 60_000 };
    online.takePendingRun.mockReturnValue(pending);
    online.signedIn.mockResolvedValue(true);
    game.restore.mockImplementation(() => { publish(over); return true; });
    render(<BogorRun/>);
    expect(window.location.search).toBe("?world=kampus");
    expect(window.location.hash).toBe("#join");
    await waitFor(() => expect(game.restore).toHaveBeenCalledWith(pending));
    expect(await screen.findByText("Tersimpan · peringkat #3 minggu ini")).toBeTruthy();
    expect(online.submitRun).toHaveBeenCalledWith(pending);
  });

  it("explains an expired pending run in a notice card that can be closed", async () => {
    window.history.replaceState(null, "", "/?skor=simpan#join");
    const scrolled = vi.fn();
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { callback(0); return 1; });
    Element.prototype.scrollIntoView = scrolled;
    render(<BogorRun invitation={<p>Gabung member</p>}/>); await ready();
    expect(await screen.findAllByText(/sudah lewat 30 menit/)).toHaveLength(2); // on screen and announced
    expect(game.restore).not.toHaveBeenCalled();
    // Lined up on return, and again once the notice lands, so scroll anchoring cannot push it under the header.
    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(2));
    expect(scrolled.mock.contexts.every((element) => element === scrolled.mock.contexts[0])).toBe(true);
    delete (Element.prototype as Partial<Element>).scrollIntoView;
    const notice = screen.getAllByText(/sudah lewat 30 menit/).find((node) => node.tagName === "P")!;
    // It sits above the invitation at reading size, not in the small print beside the controls.
    expect(notice.compareDocumentPosition(screen.getByText("Gabung member")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Ikut main/ }).closest("div")?.parentElement?.textContent).not.toContain("30 menit");
    await userEvent.click(screen.getByRole("button", { name: "Tutup pesan" }));
    expect(screen.queryByText(/sudah lewat 30 menit/)).toBeNull();
  });

  it("offers the run again when the player came back from Google without signing in", async () => {
    const pending = { ...finished, endedAt: Date.now() - 60_000 };
    online.takePendingRun.mockReturnValue(pending);
    game.restore.mockImplementation(() => { publish(over); return true; });
    render(<BogorRun/>);
    await waitFor(() => expect(game.restore).toHaveBeenCalledWith(pending));
    expect(await screen.findByRole("button", { name: /Masuk untuk simpan skor/ })).toBeTruthy();
    expect(screen.getAllByText("Skor tadi belum tersimpan. Masuk untuk menyimpannya.")).toHaveLength(2);
    expect(online.submitRun).not.toHaveBeenCalled();
  });

  it("re-enables the Google button when the page comes back from the back/forward cache", async () => {
    online.signInToSave.mockReturnValue(new Promise(() => { /* the page left for Google */ }));
    render(<BogorRun/>); await ready();
    act(() => { hooks.finish?.(finished); publish(over); });
    await userEvent.click(await screen.findByRole("button", { name: /Masuk untuk simpan skor/ }));
    expect(screen.getByRole("button", { name: /Membuka Google/ })).toHaveProperty("disabled", true);
    act(() => { window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true })); });
    expect(screen.getByRole("button", { name: /Masuk untuk simpan skor/ })).toHaveProperty("disabled", false);
  });

  it("has named controls and accessible region semantics, including the open board", async () => {
    const { container } = render(<main><BogorRun/></main>); await ready();
    const rules = { runOnly: { type: "tag" as const, values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } };
    expect((await axe.run(container, rules)).violations.map(({ id }) => id)).toEqual([]);
    act(() => publish(running));
    act(() => { hooks.finish?.(finished); publish(over); });
    await screen.findByRole("button", { name: /Masuk untuk simpan skor/ });
    await screen.findByText("Cici L.");
    expect((await axe.run(container, rules)).violations.map(({ id }) => id)).toEqual([]);
  });
});

describe("background saves (#365)", () => {
  const deferred = <T,>() => {
    let resolve!: (value: T) => void, reject!: (reason: unknown) => void;
    const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
    return { promise, resolve, reject };
  };
  const card = () => screen.getByRole("region", { name: "Papan skor" });
  const earlier = () => screen.queryByRole("list", { name: "Skor putaran sebelumnya" });
  /** Main lagi: the runtime starts a new run at once. */
  function restart() {
    fireEvent.click(screen.getByRole("button", { name: /: Bogor Run$/ }));
    act(() => publish(running));
  }
  const second: FinishedRun = { ...finished, seed: 8, token: "signed-2", score: 57 };
  const savedSecond: Saved = { ...saved, score: 57, week: { ...saved.week, best: 57, rank: 1 } };

  beforeEach(() => { online.signedIn.mockResolvedValue(true); });

  it("still sends a run when the player restarts while the online code loads", async () => {
    render(<BogorRun/>); await ready();
    act(() => publish(running));
    act(() => { hooks.finish?.(finished); publish(over); });
    restart(); // before loadOnline() has resolved
    await waitFor(() => expect(online.submitRun).toHaveBeenCalledWith(finished));
    await waitFor(() => expect(online.leaderboard).toHaveBeenCalledWith("all")); // the board data is refreshed quietly
    expect(earlier()).toBeNull();
    act(() => publish({ ...running, phase: "paused" }));
    expect(within(card()).queryByText(/Tersimpan/)).toBeNull(); // the old run's result never lands on the new run's card
  });

  it("still sends a run when the player restarts during the session check", async () => {
    const session = deferred<boolean>();
    online.signedIn.mockReturnValueOnce(session.promise);
    render(<BogorRun/>); await ready();
    act(() => publish(running));
    act(() => { hooks.finish?.(finished); publish(over); });
    await waitFor(() => expect(online.signedIn).toHaveBeenCalled());
    restart();
    await act(async () => session.resolve(true));
    await waitFor(() => expect(online.submitRun).toHaveBeenCalledWith(finished));
    expect(announcements()).not.toContain("Tersimpan");
  });

  it("lets a sent run finish when the player restarts before the server answers", async () => {
    const sent = deferred<Saved>();
    online.submitRun.mockReturnValueOnce(sent.promise);
    render(<BogorRun/>); await ready();
    act(() => publish(running));
    act(() => { hooks.finish?.(finished); publish(over); });
    expect(await screen.findByText("Menyimpan skor…")).toBeTruthy();
    restart();
    online.leaderboard.mockClear();
    await act(async () => sent.resolve(saved));
    await waitFor(() => expect(online.leaderboard).toHaveBeenCalledWith("week"));
    expect(online.leaderboard).toHaveBeenCalledWith("all");
    act(() => publish({ ...running, phase: "paused" }));
    expect(within(card()).queryByText(/Menyimpan skor|Tersimpan/)).toBeNull();
    expect(earlier()).toBeNull(); // a late success needs no notice
  });

  it("keeps a save that fails after a restart for the next pause, and retries it there", async () => {
    const sent = deferred<Saved>();
    online.submitRun.mockReturnValueOnce(sent.promise);
    render(<BogorRun/>); await ready();
    act(() => publish(running));
    act(() => { hooks.finish?.(finished); publish(over); });
    await waitFor(() => expect(online.submitRun).toHaveBeenCalledOnce());
    restart();
    await act(async () => sent.reject(new Error("offline")));
    expect(earlier()).toBeNull(); // nothing interrupts the run
    expect(announcements()).not.toContain("putaran sebelumnya");
    act(() => publish({ ...running, phase: "paused" }));
    const list = earlier()!;
    expect(list.textContent).toContain("Putaran sebelumnya · skor 42");
    expect(within(list).getByText("Skor belum tersimpan karena koneksi terputus.")).toBeTruthy();
    expect(announcements()).toContain("Skor 42 putaran sebelumnya: Skor belum tersimpan karena koneksi terputus.");
    const retried = deferred<Saved>();
    online.submitRun.mockReturnValueOnce(retried.promise);
    await userEvent.click(within(list).getByRole("button", { name: "Coba simpan lagi skor 42" }));
    expect(online.submitRun).toHaveBeenLastCalledWith(finished);
    expect(within(list).getByText("Menyimpan skor…")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /: Bogor Run$/ })); // P and Esc still resume
    await act(async () => retried.resolve(saved));
    expect(within(list).getByText("Tersimpan · peringkat #3 minggu ini")).toBeTruthy();
    await userEvent.click(within(list).getByRole("button", { name: "Tutup pesan skor 42" }));
    expect(earlier()).toBeNull();
  });

  it("moves a failed save the player could retry from the card into the panel on restart, until its window closes", async () => {
    online.submitRun.mockResolvedValueOnce({ ok: false, code: "TOO_EARLY", message: "Skor ini terkirim lebih cepat dari lama permainannya, jadi tidak disimpan." });
    render(<BogorRun/>); await ready();
    act(() => publish(running));
    act(() => { hooks.finish?.(finished); publish(over); });
    expect(await within(card()).findByRole("button", { name: "Coba simpan lagi" })).toBeTruthy();
    restart();
    act(() => publish({ ...over, score: 3 }));
    expect(within(earlier()!).getByText(/lebih cepat dari lama permainannya/)).toBeTruthy();
    // Past the server's 12-hour window a retry is refused here, without a call that could only come back EXPIRED.
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 12 * 3_600_000 + 1);
    await userEvent.click(within(earlier()!).getByRole("button", { name: "Coba simpan lagi skor 42" }));
    vi.mocked(Date.now).mockRestore();
    expect(online.submitRun).toHaveBeenCalledOnce();
    expect(within(earlier()!).getByText("Permainan ini sudah terlalu lama untuk disimpan. Main lagi, yuk!")).toBeTruthy();
    expect(within(earlier()!).queryByRole("button", { name: /Coba simpan lagi/ })).toBeNull();
  });

  it("finishes two overlapping saves on their own, and the card only ever shows its own run", async () => {
    const first = deferred<SubmitResult>(), next = deferred<SubmitResult>();
    online.submitRun.mockReturnValueOnce(first.promise).mockReturnValueOnce(next.promise);
    render(<BogorRun/>); await ready();
    act(() => publish(running));
    act(() => { hooks.finish?.(finished); publish(over); });
    await waitFor(() => expect(online.submitRun).toHaveBeenCalledOnce());
    restart();
    act(() => { hooks.finish?.(second); publish({ ...over, score: 57 }); });
    await waitFor(() => expect(online.submitRun).toHaveBeenCalledTimes(2));
    expect(online.submitRun).toHaveBeenLastCalledWith(second);
    expect(within(card()).getByText("Menyimpan skor…")).toBeTruthy();
    // The first run's answer arrives first: it is not the card's.
    await act(async () => first.resolve({ ok: false, code: "TOO_EARLY", message: "Skor ini terkirim lebih cepat dari lama permainannya, jadi tidak disimpan." }));
    const status = card().querySelector("[data-kind='saving']");
    expect(status?.textContent).toBe("Menyimpan skor…");
    expect(earlier()!.textContent).toContain("Putaran sebelumnya · skor 42");
    await act(async () => next.resolve(savedSecond));
    expect(within(card()).getByText("Tersimpan · peringkat #1 minggu ini")).toBeTruthy();
    expect(within(earlier()!).getByRole("button", { name: "Coba simpan lagi skor 42" })).toBeTruthy();
    expect(announcements()).toContain("Tersimpan · peringkat #1 minggu ini. Skor 42 putaran sebelumnya: Skor ini terkirim lebih cepat");
  });

  it("keeps nothing for a guest who restarts: there is no save to lose", async () => {
    online.signedIn.mockResolvedValue(false);
    render(<BogorRun/>); await ready();
    act(() => publish(running));
    act(() => { hooks.finish?.(finished); publish(over); });
    restart();
    await waitFor(() => expect(online.signedIn).toHaveBeenCalled());
    act(() => publish(over));
    expect(screen.queryByRole("button", { name: /Masuk untuk simpan skor/ })).toBeNull();
    expect(earlier()).toBeNull();
    expect(online.submitRun).not.toHaveBeenCalled();
  });
});
