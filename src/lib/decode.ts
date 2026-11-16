/**
 * The decode effect (#313): a title appears to be typed out through scrambled glyphs. The real text never changes; it
 * is only made transparent while an `aria-hidden` layer over it draws the frames, so nothing shifts and search engines
 * and screen readers always get the title. The markup is `DecodeText`'s.
 */
const glyphs = "ABCDEFGHKLMNPRSTUVWXYZ0123456789";

/** One frame: the text settled up to `progress`, up to three scrambled glyphs after it, the rest blank. */
export function decodeFrame(text: string, progress: number, tick: number) {
  if (progress >= 1) return text;
  const settled = Math.max(0, Math.floor(progress * text.length));
  let frame = text.slice(0, settled);
  for (let index = settled; index < Math.min(text.length, settled + 3); index++) {
    frame += text[index] === " " ? " " : glyphs[(index * 7 + tick * 13 + ((index * tick) % 5)) % glyphs.length];
  }
  return frame.padEnd(text.length, " ");
}

/** Hides the real text of a `[data-decode]` element until `playDecode` runs. */
export function armDecode(node: HTMLElement) {
  node.dataset.decode = "wait";
}

/** Plays the effect over `duration` ms after `delay` ms, then shows the real text again. Returns a way to stop it. */
export function playDecode(node: HTMLElement, { delay = 0, duration = 420 }: { delay?: number; duration?: number } = {}) {
  const layer = node.querySelector<HTMLElement>(".decode-fx");
  const text = node.querySelector(".decode-text")?.textContent ?? "";
  let timer = 0;
  let wait = 0;
  const finish = () => {
    window.clearInterval(timer);
    window.clearTimeout(wait);
    if (layer) layer.textContent = "";
    node.dataset.decode = "";
  };
  if (!layer) { finish(); return finish; }
  node.dataset.decode = "wait";
  wait = window.setTimeout(() => {
    const start = performance.now();
    let tick = 0;
    node.dataset.decode = "run";
    const draw = () => {
      const progress = (performance.now() - start) / duration;
      if (progress >= 1) finish();
      else layer.textContent = decodeFrame(text, progress, tick++);
    };
    draw();
    timer = window.setInterval(draw, 33);
  }, delay);
  return finish;
}
