import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OsdBar } from "./osd-bar";

const motion = vi.hoisted(() => ({ animated: true }));
vi.mock("./experience-provider", () => ({ useExperience: () => ({ animated: motion.animated }) }));

// A 1000 px window on a 6000 px page: the eye line is 550 px down the screen. Three chapters, then the join section.
const tops = { chapters: [1000, 2000, 3000], join: 4000 };
let scroll = 0;
let clock = 0;

beforeEach(() => {
  motion.animated = true; scroll = 0; clock = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 1000 });
  Object.defineProperty(window, "scrollY", { configurable: true, get: () => scroll });
  Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 6000 });
  // jsdom lays nothing out: place the chapters and the join section by hand, before the display first paints.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const index = Array.from(document.querySelectorAll("[data-chapter]")).indexOf(this);
    return { top: (this.id === "join" ? tops.join : tops.chapters[index] ?? 0) - scroll } as DOMRect;
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function page() {
  const view = render(
    <>
      {[["01", "Kenalan", "blue"], ["02", "Tiga misi", "red"], ["03", "Pilih jalurmu", "yellow"]].map(([number, label, color]) => (
        <section key={number} data-chapter data-color={color}>
          <p className="chapter-badge"><span className="chapter-number">{number}</span><span className="chapter-label">{label}</span></p>
        </section>
      ))}
      <footer id="join" />
      <OsdBar />
    </>,
  );
  return view.container.querySelector<HTMLElement>(".osd")!;
}
/** Scrolls to `y` over `ms` and lets the display repaint. */
async function scrollTo(y: number, ms = 1000) {
  scroll = y; clock += ms;
  fireEvent.scroll(window);
  await act(async () => { await new Promise((resolve) => requestAnimationFrame(() => resolve(null))); });
}
const read = (osd: HTMLElement) => ({
  mode: osd.dataset.mode, at: osd.dataset.at,
  chip: osd.querySelector(".osd-chip")!.textContent, color: osd.querySelector<HTMLElement>(".osd-chip")!.dataset.color,
  name: osd.querySelector(".osd-name")!.textContent, count: osd.querySelector(".osd-count")!.textContent,
  squares: Array.from(osd.querySelectorAll<HTMLElement>(".osd-squares i"), (square) => square.dataset.color ?? "-").join(" "),
});

describe("on-screen display", () => {
  it("is decoration: hidden from assistive tech, playing from the top with nothing counted off", () => {
    const osd = page();
    expect(osd.getAttribute("aria-hidden")).toBe("true");
    expect(read(osd)).toMatchObject({ mode: "play", at: "start", count: "SP 0:00:00:00", squares: "- - - - -" });
  });

  it("names the chapter being read from its badge and fills one square per chapter reached", async () => {
    const osd = page();
    await scrollTo(1500, 2000); // the eye line is 2050 px down the page: just into chapter 02
    expect(read(osd)).toMatchObject({ mode: "play", at: "chapter", chip: "CH 02", color: "red", name: "Tiga misi", squares: "blue red - - -", count: "SP 0:00:15:19" });
    await scrollTo(500);
    expect(read(osd)).toMatchObject({ chip: "CH 01", color: "blue", name: "Kenalan", squares: "blue - - - -" });
  });

  it("winds while the page scrolls fast, holds the word for a moment, then plays again", async () => {
    const osd = page();
    await scrollTo(1500, 100); // 15 px per ms
    expect(osd.dataset.mode).toBe("ff");
    await scrollTo(1510, 100); // slow again, but too soon to change the word
    expect(osd.dataset.mode).toBe("ff");
    await scrollTo(1520, 400);
    expect(osd.dataset.mode).toBe("play");
    await scrollTo(400, 100);
    expect(osd.dataset.mode).toBe("rew");
  });

  it("hands over to the visitor at the join section and stops at the end of the page", async () => {
    const osd = page();
    await scrollTo(3600, 4000);
    expect(read(osd)).toMatchObject({ at: "end", chip: "END", color: "green", name: "Giliranmu", squares: "blue red yellow - -", mode: "play" });
    await scrollTo(5000, 4000);
    expect(osd.dataset.mode).toBe("stop");
  });

  it("is paused with motion off, and only moves the counter when the chapter changes", async () => {
    motion.animated = false;
    const osd = page();
    expect(read(osd)).toMatchObject({ mode: "pause", count: "SP 0:00:00:00" });
    await scrollTo(300, 50);
    expect(read(osd)).toMatchObject({ mode: "pause", count: "SP 0:00:00:00", at: "start" });
    await scrollTo(600, 50);
    expect(read(osd)).toMatchObject({ mode: "pause", chip: "CH 01", count: "SP 0:00:06:08" });
    await scrollTo(5000);
    expect(osd.dataset.mode).toBe("pause");
  });
});
