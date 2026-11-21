// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { armDecode, decodeFrame, playDecode } from "./decode";

describe("a decode frame", () => {
  it("settles the text from the left, with at most three scrambled glyphs ahead and blanks after", () => {
    const text = "KENALAN DENGAN";
    const frame = decodeFrame(text, 0.5, 3);
    expect(frame).toHaveLength(text.length);
    expect(frame.slice(0, 7)).toBe("KENALAN");
    expect(frame[7]).toBe(" "); // a space stays a space, so lines wrap where the real text wraps
    expect(frame.slice(8, 10)).toMatch(/^[A-Z0-9]{2}$/);
    expect(frame.slice(10)).toBe("    ");
    expect(decodeFrame(text, 0.5, 4)).not.toBe(frame);
  });

  it("is blank scramble at the start and the text itself at the end", () => {
    expect(decodeFrame("IPB", 0, 0)).toMatch(/^[A-Z0-9]{3}$/);
    expect(decodeFrame("GDGoC", 1, 9)).toBe("GDGoC");
    expect(decodeFrame("GDGoC", 1.4, 9)).toBe("GDGoC");
  });
});

describe("playing it over real text", () => {
  let node: HTMLElement;
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = `<span data-decode=""><span class="decode-text">Tiga misi,</span><span class="decode-fx" aria-hidden="true"></span></span>`;
    node = document.body.firstElementChild as HTMLElement;
  });
  afterEach(() => vi.useRealTimers());
  const layer = () => node.querySelector(".decode-fx")!.textContent;
  const text = () => node.querySelector(".decode-text")!.textContent;

  it("waits, draws frames on the hidden layer only, then hands back to the text", () => {
    armDecode(node);
    expect(node.dataset.decode).toBe("wait");
    playDecode(node, { delay: 100, duration: 300 });
    vi.advanceTimersByTime(99);
    expect([node.dataset.decode, layer()]).toEqual(["wait", ""]);
    vi.advanceTimersByTime(150);
    expect(node.dataset.decode).toBe("run");
    expect(layer()).toHaveLength("Tiga misi,".length);
    expect(layer().startsWith("Tig")).toBe(true);
    expect(text()).toBe("Tiga misi,");
    vi.advanceTimersByTime(300);
    expect([node.dataset.decode, layer(), text()]).toEqual(["", "", "Tiga misi,"]);
  });

  it("shows the text at once when stopped early", () => {
    const stop = playDecode(node, { delay: 50, duration: 300 });
    vi.advanceTimersByTime(120);
    stop();
    expect([node.dataset.decode, layer()]).toEqual(["", ""]);
    vi.advanceTimersByTime(1000);
    expect(layer()).toBe("");
  });
});
