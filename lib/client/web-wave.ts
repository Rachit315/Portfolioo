// Touch the web and it answers: a wave leaves the point you touched and runs along
// the strands across the whole page. The strands really bend (the pattern is drawn
// again, displaced, only where the wave is), and whatever hangs in the web is
// told when it will be reached.

import { createQuad, loadImage, type Quad } from "./gl";
import { loop, prefersReducedMotion } from "./motion";

const TILES = 8;
const WAVES = 4; // at once; a fifth touch takes the oldest one's place
const SPEED = 1200; // CSS px per second when it sets off
const EASE = 1.45; // it slows a little as it spreads

export type Wave = { x: number; y: number; delayTo: (x: number, y: number) => number };
type Running = Wave & { age: number; life: number; far: number };

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uWeb;
uniform float uHeight;
uniform float uPx;               // device pixels per CSS px
uniform vec2 uTiles[${TILES * 2}];    // left top, right bottom
uniform vec2 uMaps[${TILES * 2}];     // where the pattern starts, and its size
uniform vec2 uFrom[${WAVES}];
uniform vec2 uWave[${WAVES}];         // how far it has got, and its strength
uniform float uBend;
out vec4 color;

float strand(vec2 p, vec2 at, vec2 size) {
  vec2 uv = (p - at) / size;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  return texture(uWeb, vec2(uv.x, 1.0 - uv.y)).a;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uHeight - gl_FragCoord.y);
  int tile = -1;
  for (int i = 0; i < ${TILES}; i++) {
    vec2 a = step(uTiles[i * 2], p) * step(p, uTiles[i * 2 + 1] - 0.01);
    if (a.x * a.y > 0.5) { tile = i; break; }
  }
  if (tile < 0) discard;

  vec2 bend = vec2(0.0);
  float light = 0.0;
  float cover = 0.0;
  for (int i = 0; i < ${WAVES}; i++) {
    float strength = uWave[i].y;
    if (strength <= 0.0) continue;
    vec2 away = (p - uFrom[i]) / uPx;
    float reach = length(away);
    // Like the rings of a web, the front runs ahead along its spokes and hangs
    // back between them, so it opens as a many-sided kite rather than a circle.
    float spoke = abs(fract(atan(away.y, away.x) / 6.2831853 * 9.0 + 0.13) - 0.5) * 2.0;
    float front = uWave[i].x * mix(0.86, 1.0, spoke * spoke);
    float behind = front - reach;
    if (behind < -46.0 || behind > 430.0) continue;
    float body = smoothstep(-46.0, 0.0, behind) * exp(-max(behind, 0.0) / 92.0) * strength;
    float swing = behind * 6.2831853 / 118.0;
    float crest = exp(-pow(behind / 20.0, 2.0)) * strength;
    bend += away / max(reach, 1.0) * sin(swing) * body * min(1.0, reach / 40.0);
    light += body * (0.42 + 0.3 * cos(swing)) + crest * 0.45;
    cover = max(cover, smoothstep(0.004, 0.06, body));
  }
  if (cover <= 0.0) discard;

  vec2 at = uMaps[tile * 2];
  vec2 size = uMaps[tile * 2 + 1];
  vec2 q = p - bend * uBend * uPx;
  // The faintest split of colour at the crest, borrowed from the chrome lettering.
  vec2 split = bend * 1.6 * uPx;
  vec3 web = vec3(strand(q - split, at, size), strand(q, at, size), strand(q + split, at, size));
  light = min(light, 1.0);
  color = vec4(vec3(0.0588) + web * (0.0565 + light * 0.78), 1.0) * cover;
}`;

type Surface = { quad: Quad; canvas: HTMLCanvasElement };

/** Everything the web can shake, wherever it is on the site. */
const HANGING = ".sky-label, .hire-label, .more-label, .fan, .work-back, .experiments-title .chrome-word, .title .chrome-word";

/** Rocks an element as the wave goes through it: pushed away, back past rest, still. */
function rock(element: HTMLElement, wave: Wave) {
  const { left, top, width, height } = element.getBoundingClientRect();
  if (!width) return;
  const [x, y] = [left + width / 2, top + height / 2];
  const distance = Math.hypot(x - wave.x, y - wave.y) || 1;
  const push = 7 * Math.max(0.35, 1 - distance / 1600);
  const at = (amount: number) =>
    `${(((x - wave.x) / distance) * push * amount).toFixed(2)}px ${(((y - wave.y) / distance) * push * amount).toFixed(2)}px`;
  element.animate(
    { translate: [at(0), at(1), at(-0.42), at(0.16), at(0)], easing: "cubic-bezier(0.37, 0, 0.63, 1)" },
    { duration: 640, delay: Math.max(0, wave.delayTo(x, y) - 60) },
  );
}

/** Runs the waves for one page. `root` holds its web tiles, and `canvas` lies over them. */
export function createWebWave(root: HTMLElement, canvas: HTMLCanvasElement) {
  let surface: Promise<Surface | null> | undefined;
  let ready: Surface | null = null;
  let stop: (() => void) | undefined;
  let waves: Running[] = [];
  let disposed = false;
  let px = 1;
  let scrolled = 0; // when the tiles were last measured

  const measure = ({ quad }: Surface) => {
    px = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(canvas.clientWidth * px);
    const height = Math.round(canvas.clientHeight * px);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    scrolled = window.scrollY;
    const base = canvas.getBoundingClientRect();
    const tiles = new Float32Array(TILES * 4);
    const maps = new Float32Array(TILES * 4);
    const found = root.matches(".web") ? [root] : [...root.querySelectorAll<HTMLElement>(".web")];
    found.slice(0, TILES).forEach((tile, i) => {
      const box = tile.getBoundingClientRect();
      const left = box.left - base.left;
      const top = box.top - base.top;
      // The background's own geometry, so the redrawn strands lie exactly on it.
      const style = getComputedStyle(tile);
      const s = parseFloat(style.backgroundSize) / 310;
      const [w, h] = [310 * s, 416 * s];
      const shift = parseFloat(style.getPropertyValue("--shift")) || 0;
      const x = left + (box.width - w) / 2 + shift * s;
      const y = top + (box.height - h) / 2;
      tiles.set([left, top, left + box.width, top + box.height].map((v) => v * px), i * 4);
      maps.set([x * px, y * px, w * px, h * px], i * 4);
    });
    quad.points("uTiles", tiles);
    quad.points("uMaps", maps);
    quad.set("uHeight", canvas.height);
    quad.set("uPx", px);
  };

  const draw = ({ quad }: Surface) => {
    const from = new Float32Array(WAVES * 2);
    const state = new Float32Array(WAVES * 2);
    waves.forEach((wave, i) => {
      const t = wave.age / wave.life;
      from.set([wave.x * px, wave.y * px], i * 2);
      const front = wave.far * (1 - (1 - t) ** EASE);
      state.set([front, Math.min(1, wave.age / 70) * (1 - t) ** 0.42], i * 2);
    });
    quad.points("uFrom", from);
    quad.points("uWave", state);
    quad.draw(canvas.width, canvas.height);
  };

  /** Compiles and draws once, unseen, so the first touch has nothing to wait for. */
  const prepare = () =>
    (surface ??= (async () => {
      const [quad, image] = await Promise.all([createQuad(canvas, FRAGMENT), loadImage("/assets/web-mask.svg")]);
      if (!quad || disposed) return null;
      const tile = root.matches(".web") ? root : root.querySelector<HTMLElement>(".web")!;
      const wide = parseFloat(getComputedStyle(tile).backgroundSize) * Math.min(window.devicePixelRatio || 1, 2);
      const sheet = document.createElement("canvas");
      sheet.width = Math.min(2048, Math.ceil(wide));
      sheet.height = Math.round((sheet.width * 416) / 310);
      sheet.getContext("2d")!.drawImage(image, 0, 0, sheet.width, sheet.height);
      quad.texture("uWeb", 0, sheet, true);
      quad.set("uBend", prefersReducedMotion() ? 0 : 9);
      const made = { quad, canvas };
      measure(made);
      draw(made);
      ready = made;
      // Shown empty for a moment, so the browser has composited it once already.
      canvas.style.visibility = "visible";
      setTimeout(() => stop || (canvas.style.visibility = "hidden"), 300);
      return made;
    })().catch(() => null));

  const run = () => {
    canvas.style.visibility = "visible";
    stop ??= loop((_, delta) => {
      for (const wave of waves) wave.age += delta;
      waves = waves.filter((wave) => wave.age < wave.life);
      if (scrolled !== window.scrollY) measure(ready!);
      draw(ready!);
      if (waves.length) return;
      stop!();
      stop = undefined;
      canvas.style.visibility = "hidden";
    });
  };

  return {
    prepare,
    /** Coordinates in CSS px on the page. */
    async touch(x: number, y: number) {
      const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) * 1.16 + 120;
      const life = ((far * EASE) / SPEED) * 1000;
      const wave: Running = {
        x, y, far, life, age: 0,
        delayTo: (px, py) => life * (1 - (1 - Math.min(1, Math.hypot(px - x, py - y) / far)) ** (1 / EASE)),
      };
      const made = ready ?? (await prepare());
      if (disposed) return;
      if (made) {
        if (!waves.length) measure(made);
        waves = [...waves.slice(1 - WAVES), wave];
        run();
      }
      if (prefersReducedMotion()) return;
      const page = root.closest("main") ?? root;
      for (const element of page.querySelectorAll<HTMLElement>(HANGING)) rock(element, wave);
      window.dispatchEvent(new CustomEvent<Wave>("webwave", { detail: wave }));
    },
    dispose() {
      disposed = true;
      stop?.();
    },
  };
}

/** Calls back when a wave sets off. For things that move by their own rules. */
export function onWebWave(react: (wave: Wave) => void) {
  const listen = (event: Event) => react((event as CustomEvent<Wave>).detail);
  window.addEventListener("webwave", listen);
  return () => window.removeEventListener("webwave", listen);
}
