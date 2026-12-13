"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from "react";
import { useExperience } from "./experience-provider";
import { elysia } from "@/lib/backend/config";
import { Arrow } from "./icons";
import { PixelIcon } from "./pixel-icons";
import { formatRunTime, isoRunTime, spokenRunTime, weekKey, weekLabel } from "@/lib/bogor-run/leaderboard";
import type { Board, Period, Saved } from "@/lib/bogor-run/online";
import type { FinishedRun, Runner, Snapshot } from "@/lib/bogor-run/runtime";
import { readSkin, type DinoSkin } from "@/lib/bogor-run/skin";
import styles from "./bogor-run.module.css";

type Online = typeof import("@/lib/bogor-run/online");
type Save =
  | { kind: "idle" | "saving" }
  | { kind: "unranked"; reason: "ticket" | "log" | "outdated" }
  | { kind: "saved"; result: Saved }
  | { kind: "guest"; run: FinishedRun; endedAt: number; error?: string; leaving?: boolean }
  | { kind: "error"; message: string; retry?: { run: FinishedRun; endedAt: number } };
/** How a save ended: saved, a guest (no session), or an error that a retry may or may not fix. */
type Outcome = { kind: "saved"; result: Saved } | { kind: "guest" } | { kind: "error"; message: string; retry: boolean };
/** An earlier run's save that failed after the player had moved on, kept until it is saved or closed. */
type Missed = { key: number; run: FinishedRun; endedAt: number } & ({ kind: "saving" } | { kind: "saved"; result: Saved } | { kind: "error"; message: string; retry: boolean });
type Boards = Partial<Record<Period, { state: "loading" | "ready" | "error"; board?: Board }>>;

// For whoever opens the console on the landing page: the dino points at the /rai easter egg.
const CONSOLE_DINO = [
  "            ▄██████▄",
  "            ██▄█████",
  "            ████████",
  "            ████▄▄▄",
  "  █      ▄██████",
  "  ██▄  ▄████████▀█",
  "   ▀████████████",
  "     ▀███████▀",
  "       █▀  █▄",
  "psst… ada dino biru yang sembunyi di /rai",
].join("\n");
let hinted = false;

const initial: Snapshot = { phase: "idle", score: 0, tick: 0, best: 0, message: "", autoplay: false, flash: 0, sound: true, finished: false, countdown: 0 };
const number = (value: number) => String(value).padStart(3, "0");
const PERIODS: readonly { id: Period; label: string }[] = [{ id: "week", label: "Minggu ini" }, { id: "all", label: "Sepanjang masa" }];
const BOARD_TTL = 30_000;
const HINT_MS = 3600;
// Game keys, lower-cased: W and S sit beside the arrows for players whose left hand rests there.
const JUMP_KEYS = new Set([" ", "arrowup", "w"]);
const DUCK_KEYS = new Set(["arrowdown", "s"]);
const PAUSE_KEYS = new Set(["escape", "p"]);
const OFFLINE = "Server skor belum bisa dihubungi. Periksa koneksi, lalu coba lagi.";
const DROPPED = "Skor belum tersimpan karena koneksi terputus.";
// SUBMIT_WINDOW and the EXPIRED message in convex/bogorRun.ts: a run's token is refused this long after the run ends,
// so a retry after it is answered here, even offline.
const SUBMIT_WINDOW = 12 * 3_600_000;
const EXPIRED = "Permainan ini sudah terlalu lama untuk disimpan. Main lagi, yuk!";
// Why a run carried no ticket (FinishedRun.unranked). 10.000 is LIMITS.maxInputNumbers / 2; the engine stays out of this bundle.
const UNRANKED = {
  ticket: "Putaran ini tidak masuk papan skor: tiket skornya belum sampai dari server saat kamu mulai. Main lagi untuk ikut peringkat.",
  log: "Putaran ini tidak masuk papan skor: tombolnya ditekan lebih dari 10.000 kali, lebih dari yang bisa diperiksa server. Main lagi untuk ikut peringkat.",
  outdated: "Putaran ini tidak masuk papan skor karena game sudah diperbarui. Muat ulang halaman untuk ikut peringkat.",
} as const;

// Convex and Better Auth stay out of the landing bundle: this chunk loads only once the game is on screen.
let online: Online | null = null;
let onlineLoad: Promise<Online | null> | null = null;
const loadOnline = () => onlineLoad ??= import("@/lib/bogor-run/online")
  .then((module) => (online = module))
  .catch(() => { onlineLoad = null; return null; });

/**
 * Takes a finished run all the way: loads the online chunk, checks the session, submits. Nothing outside can stop it,
 * so a restart never loses a score (#365). `sending` is called just before the run goes to the server.
 */
async function sendRun(run: FinishedRun, sending: () => void): Promise<Outcome> {
  const api = await loadOnline();
  const signedIn = api ? await api.signedIn().catch(() => null) : null;
  if (!api || signedIn === null) return { kind: "error", message: OFFLINE, retry: true };
  if (!signedIn) return { kind: "guest" };
  sending();
  const result = await api.submitRun(run).catch(() => null);
  if (!result) return { kind: "error", message: DROPPED, retry: true };
  if (result.ok) return { kind: "saved", result };
  if (result.code === "UNAUTHENTICATED") return { kind: "guest" };
  return { kind: "error", message: result.message, retry: result.code === "TOO_EARLY" };
}

const rankOf = (rank: number | null) => rank === null ? "1000+" : `#${rank}`;
/** A best's saved run time, or a dash for bests saved before times were kept (#232). */
function RunTime({ endTick }: { endTick: number | null }) {
  return <span className={styles.time}>
    {endTick == null ? <><span aria-hidden="true">–</span><span className={styles.srOnly}>waktu tidak tercatat</span></>
      : <time dateTime={isoRunTime(endTick)}><span aria-hidden="true">{formatRunTime(endTick)}</span><span className={styles.srOnly}>waktu {spokenRunTime(endTick)}</span></time>}
  </span>;
}
/** The server files a run under the week its ticket was issued in, so a run begun late on Sunday lands on last week. */
function savedText({ week }: Saved, now = Date.now()) {
  const when = week.key < weekKey(now) ? "minggu lalu" : "minggu ini";
  if (week.rank === null) return `Tersimpan · rekor ${when} ${week.best}`;
  return week.improved ? `Tersimpan · peringkat ${rankOf(week.rank)} ${when}` : `Tersimpan · rekor ${when} tetap ${week.best} (${rankOf(week.rank)})`;
}
const missedText = (entry: Missed) => entry.kind === "saving" ? "Menyimpan skor…" : entry.kind === "saved" ? savedText(entry.result) : entry.message;

export function BogorRun({ invitation, children }: { invitation?: ReactNode; children?: ReactNode }) {
  const { animated } = useExperience();
  const id = useId();
  const arena = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const wasPlaying = useRef(false);
  const action = useRef<HTMLButtonElement>(null);
  const controller = useRef<Runner | null>(null);
  const reduced = useRef(!animated);
  const returning = useRef<"simpan" | "gagal" | null>(null);
  const lastPhase = useRef<Snapshot["phase"]>("idle");
  const saves = useRef(0); // numbers every save and every missed save
  const onCard = useRef(0); // the save the game-over card reports; 0 once a new run starts
  const boardAt = useRef<Record<Period, number>>({ week: 0, all: 0 });
  const pressed = useRef({ active: false, at: -Infinity }); // a press the tap area already acted on, so its click is skipped
  const duckPointers = useRef(new Set<number>()); // every finger on the duck pad; the dino stands when the last one lifts
  const stopTickets = useRef<() => void>(undefined);
  const lastWidth = useRef(0);
  const hintShown = useRef(false);
  const hintTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [snapshot, setSnapshot] = useState(initial);
  const [load, setLoad] = useState<"waiting" | "ready" | "error">("waiting");
  const [skin, setSkin] = useState<DinoSkin>("classic");
  const [attempt, setAttempt] = useState(0);
  const [save, setSave] = useState<Save>({ kind: "idle" });
  const [missed, setMissed] = useState<Missed[]>([]);
  const [boards, setBoards] = useState<Boards>({});
  const [period, setPeriod] = useState<Period>("week");
  const [closed, setClosed] = useState(false);
  const [closedFor, setClosedFor] = useState(snapshot.phase);
  const [hint, setHint] = useState<false | "touch" | "keys">(false); // the first run's hint, for the input in use
  const [touch, setTouch] = useState(false); // a touch screen is the main input: the spoken controls name the taps, not the keys
  const [notice, setNotice] = useState("");
  const { phase, score, tick, best, message, autoplay, flash, sound, finished, countdown } = snapshot;
  const playing = phase !== "idle";
  // The board opens on every pause and game over; closing it only lasts until the phase changes.
  if (closedFor !== phase) { setClosedFor(phase); setClosed(false); }
  const panelOpen = (phase === "paused" || phase === "over") && !closed;
  const shown = boards[period];
  const refreshBoard = useEffectEvent(() => fetchBoard(period, true));
  const live = elysia && panelOpen && shown?.board?.signedIn;
  useEffect(() => {
    if (live) return online?.watchBoard(() => refreshBoard());
  }, [live]);

  function fetchBoard(which: Period, force = false) {
    if (!force && Date.now() - boardAt.current[which] < BOARD_TTL) return;
    boardAt.current[which] = Date.now();
    setBoards((all) => ({ ...all, [which]: { ...all[which], state: all[which]?.board ? "ready" : "loading" } }));
    void loadOnline()
      .then((api) => api ? api.leaderboard(which) : Promise.reject(new Error("offline")))
      .then((board) => setBoards((all) => ({ ...all, [which]: { state: "ready", board } })))
      .catch(() => {
        boardAt.current[which] = 0;
        setBoards((all) => ({ ...all, [which]: { ...all[which], state: all[which]?.board ? "ready" : "error" } }));
      });
  }

  function miss(entry: Missed) { setMissed((all) => [...all.filter(({ key }) => key !== entry.key), entry]); }

  /**
   * Saves a crashed run for a signed-in player, or offers the Google sign-in to a guest, on the game-over card. The save
   * runs to the end even when the player restarts first: a late success refreshes the board quietly, and a late failure
   * waits in the board panel for the next pause or crash. A guest who restarts has nothing to keep.
   */
  function submit(run: FinishedRun, endedAt: number) {
    const id = ++saves.current;
    onCard.current = id;
    if (!run.token) { setSave({ kind: "unranked", reason: run.unranked === "log" ? "log" : online?.isOutdated() ? "outdated" : "ticket" }); return; }
    setSave({ kind: "idle" });
    const shown = () => onCard.current === id;
    void sendRun(run, () => { if (shown()) setSave({ kind: "saving" }); }).then((outcome) => {
      if (outcome.kind === "saved") { fetchBoard("week", true); fetchBoard("all", true); }
      if (!shown()) { if (outcome.kind === "error") miss({ key: id, run, endedAt, ...outcome }); return; }
      if (outcome.kind === "saved") setSave(outcome);
      else if (outcome.kind === "guest") setSave({ kind: "guest", run, endedAt });
      else setSave({ kind: "error", message: outcome.message, retry: outcome.retry ? { run, endedAt } : undefined });
    });
  }

  /** Tries an earlier run's save again from the board panel; the run keeps its own place there until it is closed. */
  function retryMissed({ key, run, endedAt }: Missed) {
    if (Date.now() - endedAt > SUBMIT_WINDOW) { miss({ key, run, endedAt, kind: "error", message: EXPIRED, retry: false }); return; }
    miss({ key, run, endedAt, kind: "saving" });
    void sendRun(run, () => {}).then((outcome) => {
      if (outcome.kind === "saved") { fetchBoard("week", true); fetchBoard("all", true); }
      // Signed out since that run: the sign-in round trip would leave this run behind, so it stays unsaved.
      miss({ key, run, endedAt, ...(outcome.kind === "guest" ? { kind: "error", message: "Sesi login sudah berakhir, jadi skor ini tidak bisa disimpan lagi.", retry: false } : outcome) });
    });
  }

  async function signIn() {
    if (save.kind !== "guest" || save.leaving) return;
    const { run, endedAt } = save;
    setSave({ kind: "guest", run, endedAt, leaving: true });
    const api = await loadOnline();
    const { error } = api ? await api.signInToSave(run, endedAt) : { error: OFFLINE };
    setSave({ kind: "guest", run, endedAt, error });
  }

  const onSnapshot = useEffectEvent((value: Snapshot) => {
    setSnapshot(value);
    if (value.phase === lastPhase.current) return;
    lastPhase.current = value.phase;
    if (value.phase === "paused" || value.phase === "over") fetchBoard(period);
  });

  const onFinish = useEffectEvent((run: FinishedRun) => { void submit(run, Date.now()); });

  const onReady = useEffectEvent((gone: () => boolean) => {
    void loadOnline().then((api) => {
      if (!api || gone()) return;
      stopTickets.current?.();
      stopTickets.current = api.keepTicketFresh();
      const kind = returning.current;
      returning.current = null;
      // Back from Google (or back from its page without signing in): show the run that was left behind, then save it.
      const pending = api.takePendingRun();
      if (!pending || !controller.current?.restore(pending)) {
        if (kind) setNotice(kind === "gagal" ? "Login Google belum berhasil. Main lagi, lalu coba simpan skornya." : "Skor tadi sudah lewat 30 menit, jadi tidak bisa disimpan. Main lagi, yuk!");
        return;
      }
      if (kind === "simpan") void submit(pending, pending.endedAt);
      else setSave({ kind: "guest", run: pending, endedAt: pending.endedAt, error: kind ? "Login Google belum berhasil. Coba lagi?" : "Skor tadi belum tersimpan. Masuk untuk menyimpannya." });
    });
  });

  // The skin is a per-browser preference, so it is read after hydration; the server renders the classic poster.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setSkin(readSkin()));
    if (!hinted && process.env.NODE_ENV !== "test") {
      hinted = true;
      console.log(`%c${CONSOLE_DINO}`, "color:#1a73e8;font:12px/1.2 ui-monospace,monospace");
    }
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    reduced.current = !animated;
    controller.current?.setReduced(!animated);
  }, [animated]);

  // Google sends a guest back to /?skor=simpan#join (or ?skor=gagal): tidy the URL and bring the game into view.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const kind = params.get("skor");
    if (kind !== "simpan" && kind !== "gagal") return;
    returning.current = kind;
    params.delete("skor");
    const query = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${query ? `?${query}` : ""}#join`);
    const frame = requestAnimationFrame(() => arena.current?.scrollIntoView?.({ behavior: "instant", block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, []);

  // A return notice lands above the invitation once the game has loaded, and scroll anchoring would push it up under
  // the header: line the arena up again so the notice is what the player sees first.
  useEffect(() => {
    if (!notice) return;
    const frame = requestAnimationFrame(() => arena.current?.scrollIntoView?.({ behavior: "instant", block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [notice]);

  useEffect(() => {
    const element = arena.current;
    const screen = canvas.current;
    if (!element || !screen) return;
    let disposed = false;
    let loading = false;
    let visible = false;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.15;
      controller.current?.setVisible(visible);
      if (!visible || loading) return;
      loading = true;
      void import("@/lib/bogor-run/runtime")
        .then(({ mountRunner }) => {
          if (disposed) return;
          return mountRunner(screen, (value) => { if (!disposed) onSnapshot(value); }, reduced.current, {
            ticket: () => online?.takeTicket() ?? null,
            ticketPending: () => online?.ticketPending() ?? false,
            finish: (run) => { if (!disposed) onFinish(run); },
            skin: readSkin(),
          });
        })
        .then((runner) => {
          if (!runner) return;
          if (disposed) { runner.dispose(); return; }
          controller.current = runner;
          runner.setReduced(reduced.current);
          runner.setVisible(visible);
          setLoad("ready");
          onReady(() => disposed);
        })
        .catch(() => { if (!disposed) setLoad("error"); });
    }, { threshold: [0, 0.15] });
    observer.observe(element);
    return () => {
      disposed = true;
      observer.disconnect();
      controller.current?.dispose();
      controller.current = null;
      stopTickets.current?.();
      stopTickets.current = undefined;
    };
  }, [attempt]);

  // A page restored from the back/forward cache after leaving for Google never hears back from signInToSave.
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => {
      if (event.persisted) setSave((current) => current.kind === "guest" && current.leaving ? { ...current, leaving: false } : current);
    };
    window.addEventListener("pageshow", shown);
    return () => window.removeEventListener("pageshow", shown);
  }, []);

  useEffect(() => {
    if (!playing && !wasPlaying.current) return;
    wasPlaying.current = playing;
    // Wait for the arena to take its playing size (it fits the screen under the header) before lining it up.
    const frame = requestAnimationFrame(() => {
      if (!playing) copy.current?.querySelector<HTMLAnchorElement>("a")?.focus({ preventScroll: true });
      arena.current?.scrollIntoView?.({ behavior: "instant", block: "start" });
    });
    if (!playing) return () => cancelAnimationFrame(frame);
    // Turning a phone mid-run resizes the arena (and pauses): line it up again. Height-only resizes are the mobile
    // toolbar showing or hiding, often while the player scrolls away, so they are left alone.
    lastWidth.current = window.innerWidth;
    let settle = 0;
    const resized = () => {
      if (window.innerWidth === lastWidth.current) return;
      lastWidth.current = window.innerWidth;
      cancelAnimationFrame(settle);
      settle = requestAnimationFrame(() => arena.current?.scrollIntoView?.({ behavior: "instant", block: "start" }));
    };
    window.addEventListener("resize", resized);
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(settle); window.removeEventListener("resize", resized); };
  }, [playing]);

  // For the rest of the page (the landing's on-screen display bar hides on it): the play view is up.
  useEffect(() => {
    if (!playing) return;
    const root = document.documentElement;
    root.dataset.bogorRun = "playing";
    return () => { delete root.dataset.bogorRun; };
  }, [playing]);

  useEffect(() => () => clearTimeout(hintTimer.current), []);

  /**
   * Keys with nowhere to go. A click outside the game pauses it and leaves focus on the page, where P did nothing and
   * Space scrolled. While a run is paused or over, at least half the arena is on screen and nothing else has focus,
   * the pause and jump keys go to the game: they resume or restart it and hand it the focus. Anything focused keeps
   * its own keys, and so does the page whenever the invitation is showing or the game is mostly scrolled away.
   */
  const onPageKey = useEffectEvent((event: KeyboardEvent) => {
    const runner = controller.current, element = arena.current;
    if (!runner || !element || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target !== document.body && event.target !== document.documentElement) return;
    const key = event.key.toLowerCase();
    if (!PAUSE_KEYS.has(key) && !JUMP_KEYS.has(key)) return;
    const box = element.getBoundingClientRect();
    if (Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0) < box.height / 2) return;
    event.preventDefault();
    if (event.repeat) return;
    focusGame();
    if (!PAUSE_KEYS.has(key)) takeAction();
    else if (phase === "paused") { runner.unlock(); runner.togglePause(); }
  });
  useEffect(() => {
    if (phase !== "paused" && phase !== "over") return;
    const listener = (event: KeyboardEvent) => onPageKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [phase]);

  const label = phase === "running" ? "Lompat" : phase === "paused" ? "Lanjut main" : phase === "over" ? "Main lagi" : "Ikut main";
  const announcement = phase === "over"
    ? `${message} Skor ${score}. Waktu ${spokenRunTime(tick)}. Rekor ${best}. Main lagi kalau mau.`
    : phase === "paused" ? "Permainan dijeda. Pilih Lanjut main untuk meneruskan."
    : phase === "running" && countdown ? "Bersiap, permainan lanjut dalam hitungan tiga."
    : phase === "running" && touch ? "Sekarang giliranmu. Ketuk di mana saja untuk lompat, tahan tombol Menunduk untuk menunduk."
    : phase === "running" ? "Sekarang giliranmu. Spasi, panah atas atau W untuk lompat, tahan panah bawah atau S untuk menunduk. P untuk jeda."
    : "";
  const cardAnnouncement = phase !== "over" ? ""
    : save.kind === "saving" ? "Menyimpan skor."
    : save.kind === "saved" ? `${savedText(save.result)}.`
    : save.kind === "guest" ? save.error ?? "Skor belum tersimpan. Masuk dengan akun Google untuk menyimpannya."
    : save.kind === "error" ? save.message
    : save.kind === "unranked" ? UNRANKED[save.reason] : "";
  // Earlier runs' saves are news only when the board opens, never mid-run.
  const missedAnnouncement = phase === "paused" || phase === "over" ? missed.map((entry) => `Skor ${entry.run.score} putaran sebelumnya: ${missedText(entry)}`).join(" ") : "";
  const saveAnnouncement = phase === "idle" ? notice : [cardAnnouncement, missedAnnouncement].filter(Boolean).join(" ");
  const summary = phase !== "over" ? "Lanjut kapan pun kamu siap." : finished ? `Kamu bertahan satu jam penuh: ${score} poin.` : `Kamu dapat ${score} poin dalam ${formatRunTime(tick)}.`;

  function focusGame() { action.current?.focus({ preventScroll: true }); }

  function takeAction() {
    const runner = controller.current;
    if (!runner) return;
    runner.unlock();
    if (runner.action() !== "start") return;
    // A fresh run: the card is the new run's, and a save still under way finishes on its own. A failed save the player
    // could still retry waits in the board panel. The runtime waits a moment for a ticket if none is ready.
    onCard.current = 0;
    if (save.kind === "error" && save.retry) miss({ key: ++saves.current, ...save.retry, kind: "error", message: save.message, retry: true });
    duckPointers.current.clear();
    setSave({ kind: "idle" }); setNotice("");
    const coarse = Boolean(window.matchMedia?.("(pointer: coarse)").matches);
    setTouch(coarse);
    if (!hintShown.current) {
      hintShown.current = true;
      setHint(coarse ? "touch" : "keys");
      hintTimer.current = setTimeout(() => setHint(false), HINT_MS);
    }
  }

  function releaseDuck(pointer: number) {
    if (duckPointers.current.delete(pointer) && !duckPointers.current.size) controller.current?.duck(false);
  }

  /**
   * Game keys work from anywhere in the arena, so a click on mute or a tab into the board never strands them. P and Esc
   * pause and resume from any control; jump and duck keys belong to the game button, and during a run to every game
   * control outside the board, whose tabs, list and links keep their own keys. Space keeps activating other buttons.
   */
  function onKey(event: React.KeyboardEvent<HTMLElement>) {
    const runner = controller.current;
    if (!runner || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    const target = event.target as HTMLElement;
    if (PAUSE_KEYS.has(key)) {
      if (phase !== "running" && phase !== "paused") return;
      event.preventDefault();
      if (event.repeat) return;
      runner.togglePause();
      if (phase === "paused") focusGame();
      return;
    }
    const game = target === action.current || (phase === "running" && !panel.current?.contains(target) && key !== " ");
    if (!game) return;
    if (JUMP_KEYS.has(key)) {
      event.preventDefault();
      if (!event.repeat) takeAction();
    } else if (DUCK_KEYS.has(key) && phase === "running") {
      event.preventDefault();
      runner.unlock();
      if (!event.repeat) runner.duck(true);
    }
  }

  function choosePeriod(next: Period) { setPeriod(next); fetchBoard(next); }

  const entries = shown?.board?.entries ?? [];
  const you = shown?.board?.you;
  const youListed = entries.some((entry) => entry.you);

  return (
    <div className={styles.world} data-playing={playing} data-panel={panelOpen}>
      <section
        ref={arena}
        className={styles.arena}
        aria-label="Bogor Run, Dino keliling Bogor"
        data-phase={phase}
        data-autoplay={autoplay}
        onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) controller.current?.pause(); }}
        onKeyDown={onKey}
        onKeyUp={(event) => { if (DUCK_KEYS.has(event.key.toLowerCase())) controller.current?.duck(false); }}
        onMouseDown={(event) => {
          // A press on the scenery, the score or between the controls keeps focus in the game; its blur would pause the run.
          if (playing && !(event.target as Element).closest("button, a, [tabindex]")) event.preventDefault();
        }}
      >
        <div className={styles.scenery} aria-hidden="true" />
        <div className={styles.mist} aria-hidden="true" />
        {notice && !playing && <div className={`section-width ${styles.noticeRow}`}>
          <div className={styles.notice}>
            <p>{notice}</p>
            <button type="button" aria-label="Tutup pesan" onClick={() => { setNotice(""); focusGame(); }}>
              <PixelIcon name="close" size={24} />
            </button>
          </div>
        </div>}
        <div ref={copy} className={`section-width ${styles.invitation}`} inert={playing} aria-hidden={playing || undefined}>
          {invitation}
        </div>
        <div className={styles.poster} data-ready={load === "ready"} data-skin={skin} aria-hidden="true" />
        <canvas ref={canvas} className={styles.canvas} width="1600" height="640" aria-hidden="true" />

        {playing && <div className={`section-width ${styles.topbar}`}>
          <div className={styles.gameTitle}>
            <p className={styles.eyebrow}><span aria-hidden="true" />BOGOR RUN <span className={styles.edition}>/ 01</span></p>
            <h3>Dino keliling Bogor.</h3>
          </div>
          {/* Mid-run the link only pauses, so a stray press never throws a run away; from a pause or a crash it leaves. */}
          <button type="button" className={styles.back} onClick={() => { if (phase !== "running") controller.current?.leave(); else { controller.current?.pause(); focusGame(); } }}><PixelIcon name="arrow-left" size={24} />Kembali ke komunitas</button>
        </div>}

        {playing && <>
          <div className={styles.hud} role="group" aria-label="Skor dan waktu permainan">
            <span>SKOR <b data-flash={flash ? "" : undefined}>{number(flash || score)}</b></span><span>REKOR <b>{number(best)}</b></span>
            <span>WAKTU <b><time dateTime={isoRunTime(tick)}>{formatRunTime(tick)}</time></b></span>
          </div>
          <button
            type="button"
            tabIndex={-1}
            className={styles.tapArea}
            aria-label="Arena Bogor Run: ketuk di mana saja untuk lompat"
            aria-describedby="bogor-run-controls"
            onPointerDown={(event) => {
              // While running, a press anywhere jumps, on the press for timing; otherwise wait for the click so a scroll
              // swipe never restarts.
              if (phase !== "running" || (event.pointerType === "mouse" && event.button !== 0)) return;
              pressed.current = { active: true, at: event.timeStamp };
              takeAction();
            }}
            onPointerUp={(event) => {
              if (pressed.current.active) pressed.current = { active: false, at: event.timeStamp };
              controller.current?.unlock();
            }}
            onMouseDown={(event) => event.preventDefault()} // keeps focus on the game button
            onContextMenu={(event) => event.preventDefault()}
            onClick={(event) => {
              if (event.timeStamp - pressed.current.at > 500) takeAction();
              focusGame();
            }}
          />
          {hint && phase === "running" && !countdown && <div className={styles.hint} data-kind={hint} aria-hidden="true">
            {hint === "touch"
              ? <p><span><PixelIcon name="arrow-up" size={12} /> Ketuk di mana saja untuk lompat</span><span><PixelIcon name="arrow-down" size={12} /> Tahan tombol Menunduk untuk menunduk</span></p>
              : <p><span><kbd>Spasi</kbd> <kbd>↑</kbd> <kbd>W</kbd> atau klik untuk lompat</span><span>Tahan <kbd>↓</kbd> <kbd>S</kbd> untuk menunduk</span><span><kbd>P</kbd> untuk jeda</span></p>}
          </div>}
          {/* A resumed run waits out a short count with the course in view; the runtime holds its tick meanwhile. */}
          {phase === "running" && countdown > 0 && <div className={styles.count} aria-hidden="true"><b>{countdown}</b></div>}
          {(phase === "paused" || phase === "over") && <div className={styles.result} aria-hidden="true"><p>{phase === "over" ? message : "Tarik napas dulu."}</p><span>{phase === "over" ? `${summary} Satu putaran lagi?` : summary}</span></div>}
        </>}

        <div className={`section-width ${styles.controls}`}>
          <div className={styles.actions}>
            {/* Touch screens only (CSS), while a run is on: the dino ducks for as long as a finger holds the pad. */}
            {playing && <button
              type="button"
              tabIndex={-1}
              className={styles.duckPad}
              aria-label="Tahan untuk menunduk"
              onPointerDown={(event) => {
                if (phase !== "running" || (event.pointerType === "mouse" && event.button !== 0)) return;
                duckPointers.current.add(event.pointerId);
                controller.current?.unlock();
                controller.current?.duck(true);
                // Keeps pointerup coming here even if the finger slides off, so the crouch always ends.
                try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* the pointer is already gone */ }
              }}
              onPointerUp={(event) => releaseDuck(event.pointerId)}
              onPointerCancel={(event) => releaseDuck(event.pointerId)}
              onLostPointerCapture={(event) => releaseDuck(event.pointerId)}
              onMouseDown={(event) => event.preventDefault()} // keeps focus (and the crouch) on the game button
              onContextMenu={(event) => event.preventDefault()}
            >
              <PixelIcon name="arrow-down" size={24} />Menunduk
            </button>}
            <button
              ref={action}
              type="button"
              className={styles.action}
              disabled={load !== "ready"}
              aria-label={`${label}: Bogor Run`}
              aria-describedby="bogor-run-controls"
              onClick={takeAction}
              onBlur={() => controller.current?.duck(false)}
            >
              {load === "ready" ? label : load === "error" ? "Game belum termuat" : "Menyiapkan Dino…"}<Arrow />
            </button>
            <button
              type="button"
              className={styles.pause}
              disabled={load !== "ready" || (playing && phase === "over") || (!playing && !animated)}
              aria-label={playing ? (phase === "paused" ? "Lanjutkan permainan" : "Jeda permainan") : (autoplay ? "Jeda permainan otomatis" : "Lanjutkan permainan otomatis")}
              onClick={() => {
                if (playing) { controller.current?.togglePause(); focusGame(); }
                else controller.current?.toggleAutoplay();
              }}
            >
              <PixelIcon name={(playing ? phase === "paused" : !autoplay) ? "play" : "pause"} size={24} />
            </button>
            {playing && <>
              <button type="button" className={styles.pause} aria-label={touch ? "Suara dan getar permainan" : "Suara permainan"} aria-pressed={sound} onClick={() => { controller.current?.setSound(!sound); focusGame(); }}>
                <PixelIcon name={sound ? "volume-3" : "volume-x"} size={24} />
              </button>
              <button
                type="button"
                className={styles.pause}
                aria-label="Papan skor"
                aria-expanded={panelOpen}
                aria-controls={`${id}-board`}
                onClick={() => {
                  if (phase === "running") controller.current?.pause();
                  else { setClosed(panelOpen); if (!panelOpen) fetchBoard(period); }
                  focusGame(); // the game keys stay live, and P or Esc resumes
                }}
              >
                <PixelIcon name="trophy" size={24} />
              </button>
            </>}
          </div>
          <p id="bogor-run-controls" className={styles.instructions}>
            {playing
              ? <span><kbd>SPASI</kbd> / <kbd>↑</kbd> / <kbd>W</kbd> lompat, tahan <kbd>↓</kbd> / <kbd>S</kbd> untuk menunduk.</span>
              : <span><kbd>SPASI</kbd> / <kbd>↑</kbd> atau tap untuk lompat.</span>}
            <span>{playing ? <>Awas angkot, talas, genangan & elang jawa. <kbd>P</kbd> jeda.</> : autoplay ? "Dino main sendiri. Mau ikut?" : "Ambil alih, lalu kejar rekor sendiri."}</span>
          </p>
          {load === "error" && <button type="button" className={styles.retry} onClick={() => { setLoad("waiting"); setAttempt((value) => value + 1); }}>Muat ulang game</button>}
        </div>

        {playing && <section ref={panel} id={`${id}-board`} className={styles.panel} hidden={!panelOpen} aria-labelledby={`${id}-board-title`}>
          <div className={styles.summary}>
            <div className={styles.panelResult} aria-hidden="true">
              <p>{phase === "over" ? message : "Tarik napas dulu."}</p>
              <span>{summary}</span>
            </div>
            {phase === "over" && save.kind !== "idle" && <div className={styles.status} data-kind={save.kind}>
              {save.kind === "saving" && <p><span className={styles.dot} aria-hidden="true" />Menyimpan skor…</p>}
              {save.kind === "saved" && <p><span className={styles.dot} aria-hidden="true" />{savedText(save.result)}</p>}
              {save.kind === "unranked" && <p>{UNRANKED[save.reason]}</p>}
              {save.kind === "error" && <>
                <p>{save.message}</p>
                {save.retry && <button type="button" className={styles.link} onClick={() => save.retry && void submit(save.retry.run, save.retry.endedAt)}>Coba simpan lagi</button>}
              </>}
              {save.kind === "guest" && <>
                <button type="button" className={styles.signIn} disabled={save.leaving} onClick={() => void signIn()}>
                  {save.leaving ? "Membuka Google…" : "Masuk untuk simpan skor"}<Arrow external />
                </button>
                <p className={styles.note}>{save.error ?? `Skor ${save.run.score} ikut tersimpan setelah login Google.`}</p>
              </>}
            </div>}
            {missed.length > 0 && <ul className={styles.missed} aria-label="Skor putaran sebelumnya">
              {missed.map((entry) => <li key={entry.key} className={styles.status} data-kind={entry.kind}>
                <div className={styles.missedHead}>
                  <span>Putaran sebelumnya · skor {entry.run.score}</span>
                  {entry.kind !== "saving" && <button type="button" aria-label={`Tutup pesan skor ${entry.run.score}`} onClick={() => {
                    setMissed((all) => all.filter(({ key }) => key !== entry.key));
                    focusGame();
                  }}><PixelIcon name="close" size={24} /></button>}
                </div>
                <p>{entry.kind !== "error" && <span className={styles.dot} aria-hidden="true" />}{missedText(entry)}</p>
                {entry.kind === "error" && entry.retry && <button type="button" className={styles.link} aria-label={`Coba simpan lagi skor ${entry.run.score}`} onClick={() => {
                  retryMissed(entry);
                  focusGame(); // the button gives way to "Menyimpan skor…", and P or Esc still resumes
                }}>Coba simpan lagi</button>}
              </li>)}
            </ul>}
          </div>
          <div className={styles.boardHead}>
            <h4 id={`${id}-board-title`}>Papan skor</h4>
            <span>{period === "all" ? "Sejak awal" : shown?.board ? weekLabel(shown.board.key) : ""}</span>
          </div>
          <div className={styles.tabs} role="tablist" aria-label="Periode papan skor">
            {PERIODS.map(({ id: tab, label: name }) => <button
              key={tab}
              type="button"
              role="tab"
              id={`${id}-tab-${tab}`}
              aria-selected={period === tab}
              aria-controls={`${id}-list`}
              tabIndex={period === tab ? 0 : -1}
              onClick={() => choosePeriod(tab)}
              onKeyDown={(event) => {
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                event.preventDefault();
                const at = PERIODS.findIndex((p) => p.id === tab), step = event.key === "ArrowLeft" ? -1 : 1;
                const next = PERIODS[event.key === "Home" ? 0 : event.key === "End" ? PERIODS.length - 1 : (at + step + PERIODS.length) % PERIODS.length];
                choosePeriod(next.id);
                document.getElementById(`${id}-tab-${next.id}`)?.focus();
              }}
            >{name}</button>)}
          </div>
          <div className={styles.list} role="tabpanel" id={`${id}-list`} aria-labelledby={`${id}-tab-${period}`} tabIndex={0} aria-busy={shown?.state === "loading" || undefined}>
            {!shown || shown.state === "loading" ? <p className={styles.empty}>Memuat papan skor…</p>
              : shown.state === "error" && !shown.board ? <p className={styles.empty}>Papan skor belum bisa dimuat. <button type="button" className={styles.link} onClick={() => fetchBoard(period, true)}>Coba lagi</button></p>
              : !entries.length ? <p className={styles.empty}>{period === "week" ? "Belum ada skor minggu ini. Jadilah yang pertama!" : "Belum ada skor tersimpan. Jadilah yang pertama!"}</p>
              : <ol>
                {entries.map((entry) => <li key={entry.id} data-you={entry.you || undefined}>
                  <span className={styles.rank}>{String(entry.rank).padStart(2, "0")}</span>
                  <span className={styles.name}>{entry.name}{entry.you && <em> · kamu</em>}</span>
                  <RunTime endTick={entry.endTick} />
                  <b>{entry.score}</b>
                </li>)}
              </ol>}
            {shown?.board?.signedIn && !youListed && <p className={styles.you}>
              {you ? <>Kamu <span>{you.hidden ? "disembunyikan admin" : `peringkat ${rankOf(you.rank)}`}</span><RunTime endTick={you.endTick} /><b>{you.score}</b></> : <>Kamu <span>belum ada skor {period === "week" ? "minggu ini" : "tersimpan"}</span></>}
            </p>}
          </div>
          <Link href="/dashboard/papan-skor" className={styles.more}>Lihat 100 besar <Arrow /></Link>
        </section>}

        <span className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true">{announcement}</span>
        <span className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true">{saveAnnouncement}</span>
      </section>
      <div className={styles.directory}>{children}</div>
    </div>
  );
}
