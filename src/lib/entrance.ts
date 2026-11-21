import { armDecode, playDecode } from "./decode";

/**
 * Entrances (#314): an element with `data-enter` plays its entrance once, the first time it scrolls into view. Only
 * called with motion on. An element already on screen is left as it is; one below the fold waits as `data-enter="wait"`
 * and becomes `"go"` when it arrives, and any decode text inside it plays in order. What "wait" and "go" look like is
 * each component's CSS. Returns a way to stop, which puts everything still waiting back on show.
 */
export function armEntrances(root: HTMLElement) {
  const waiting = new Set<HTMLElement>();
  const stops: (() => void)[] = [];
  let observer: IntersectionObserver | undefined;
  for (const node of root.querySelectorAll<HTMLElement>("[data-enter]")) {
    if (node.dataset.enter !== "" || node.getBoundingClientRect().top < window.innerHeight) continue;
    observer ??= new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const target = entry.target as HTMLElement;
          if (!entry.isIntersecting || !waiting.delete(target)) continue;
          observer?.unobserve(target);
          target.dataset.enter = "go";
          target.querySelectorAll<HTMLElement>("[data-decode]").forEach((text, index) => stops.push(playDecode(text, { delay: 120 + index * 300 })));
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    node.dataset.enter = "wait";
    node.querySelectorAll<HTMLElement>("[data-decode]").forEach(armDecode);
    waiting.add(node);
    observer.observe(node);
  }
  return () => {
    observer?.disconnect();
    stops.forEach((stop) => stop());
    for (const node of waiting) {
      node.dataset.enter = "";
      node.querySelectorAll<HTMLElement>("[data-decode]").forEach((text) => { text.dataset.decode = ""; });
    }
  };
}
