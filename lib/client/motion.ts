import { isReturning } from "./curtain";

export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Runs `start` when the intro reveals the tile this element sits in. */
export function onTileReveal(element: Element, start: () => void) {
  const tile = element.closest<HTMLElement>(".tile");
  if (!tile || prefersReducedMotion() || isReturning() || tile.dataset.revealed) {
    start();
    return () => {};
  }
  const handle = (event: AnimationEvent) => {
    if (event.target !== tile) return;
    tile.dataset.revealed = "true";
    tile.removeEventListener("animationstart", handle);
    start();
  };
  tile.addEventListener("animationstart", handle);
  return () => tile.removeEventListener("animationstart", handle);
}

/** Reports when an element, or `share` of it, comes on screen and when it leaves. */
export function onScreen(element: Element, change: (visible: boolean) => void, share = 0) {
  const observer = new IntersectionObserver((entries) => change(entries.at(-1)!.isIntersecting), { threshold: share });
  observer.observe(element);
  return () => observer.disconnect();
}

/** requestAnimationFrame loop. `delta` is clamped so a background tab never jumps. */
export function loop(frame: (time: number, delta: number) => void) {
  let id = 0;
  let last = performance.now();
  const tick = (now: number) => {
    // A first frame can be stamped earlier than the call that asked for it.
    const delta = Math.max(0, Math.min(now - last, 50));
    last = now;
    id = requestAnimationFrame(tick);
    frame(now, delta);
  };
  id = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(id);
}

/** Runs `start` once several frames in a row arrive on time, or after `limit` ms. */
export function whenSmooth(start: () => void, limit = 900) {
  const from = performance.now();
  let last = from;
  let steady = 0;
  const check = (now: number) => {
    steady = now - last < 24 ? steady + 1 : 0;
    last = now;
    if (steady >= 5 || now - from > limit) start();
    else requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
}

/** Frame-rate independent easing towards a target. */
export const approach = (value: number, target: number, delta: number, ms: number) =>
  target + (value - target) * Math.exp(-delta / ms);

export function fitCanvas(canvas: HTMLCanvasElement, maxDpr = 2) {
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  return { width, height, dpr };
}
