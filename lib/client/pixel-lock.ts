// A padlock made of big pixels. Asked to open, its pixels fly apart into six boxes for
// a code; the digits are pixels as well. It can sit on a coarse picture, which it then
// dissolves cell by cell to show what is underneath. Draws only while something moves.

import { DIGITS } from "../pixel-digits";
import { loop, prefersReducedMotion } from "./motion";

const LOCK = [
  "...#####...",
  "..#######..",
  ".###...###.",
  ".##.....##.",
  ".##.....##.",
  "###########",
  "###########",
  "####...####",
  "####...####",
  "#####.#####",
  "#####.#####",
  "###########",
  "###########",
];

const LENGTH = 6;
const BOX_W = 5;
const BOX_H = 7;
const GAP = 1;
const OPEN_MS = 620;
const SHUT_MS = 420;
const SPREAD = 0.7; // how much later the last pixel leaves than the first
const DIGIT_MS = 130;
const SHAKE_MS = 420;
const WAVE_MS = 700;
const DISSOLVE_MS = 850;
const BLINK_MS = 530;
const SWEEP_MS = 55; // from one box to the next, turning green
const HOLD_MS = 260; // all green, before moving on

// Box and digit, at rest and for each verdict. The digits stay readable on all three.
type Colour = [number, number, number];
const PLAIN: { box: Colour; ink: Colour } = { box: [255, 255, 255], ink: [15, 15, 15] };
const VERDICTS: Record<"wrong" | "right", { box: Colour; ink: Colour }> = {
  wrong: { box: [229, 16, 46], ink: [255, 255, 255] },
  right: { box: [40, 214, 104], ink: [15, 15, 15] },
};
const blend = (from: Colour, to: Colour, t: number) =>
  `rgb(${from.map((v, i) => Math.round(v + (to[i] - v) * t)).join(" ")})`;

type Pixel = { fromX: number; fromY: number; toX: number; toY: number; box: number; wait: number; bow: number };

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (t: number) => Math.min(1, Math.max(0, t));
/** The same scatter every time. */
const noise = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export type PixelLock = ReturnType<typeof pixelLock>;

export function pixelLock(canvas: HTMLCanvasElement, cols: number, rows: number, picture?: HTMLImageElement) {
  const ctx = canvas.getContext("2d")!;
  const still = prefersReducedMotion();
  const boxesX = (cols - (LENGTH * BOX_W + (LENGTH - 1) * GAP)) / 2;
  const boxesY = (rows - BOX_H) / 2;

  const lock: [number, number][] = [];
  LOCK.forEach((row, y) =>
    [...row].forEach((cell, x) => {
      if (cell === "#") lock.push([x + (cols - row.length) / 2, y + (rows - LOCK.length) / 2]);
    }),
  );
  // Left goes left: sorted by column, so the swarm fans out instead of crossing itself.
  lock.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const pixels: Pixel[] = [];
  const total = LENGTH * BOX_W * BOX_H;
  for (let box = 0, i = 0; box < LENGTH; box++) {
    for (let x = 0; x < BOX_W; x++) {
      for (let y = 0; y < BOX_H; y++, i++) {
        const [fromX, fromY] = lock[Math.floor((i / total) * lock.length)];
        const middle = Math.abs(box - (LENGTH - 1) / 2) / (LENGTH / 2);
        pixels.push({
          fromX, fromY, box,
          toX: boxesX + box * (BOX_W + GAP) + x,
          toY: boxesY + y,
          wait: clamp((1 - middle) * 0.55 + noise(i) * 0.45), // the outer boxes have further to go
          bow: (noise(i + 500) - 0.5) * 7,
        });
      }
    }
  }

  let opening = 0; // 0 a lock, 1 six boxes
  let wantOpen = false;
  let code = "";
  const typed = new Float32Array(LENGTH); // each digit's arrival, 0 to 1
  const shownDigit = new Int8Array(LENGTH);
  const glow = new Float32Array(LENGTH).fill(1);
  const tone = new Float32Array(LENGTH); // how far each box has taken on the verdict
  let verdict: keyof typeof VERDICTS | null = null;
  let colours = VERDICTS.wrong; // kept while it fades
  let judged = 0; // ms since
  let shake = 0; // ms left
  let wave = 0;
  let busy = false;
  let busyTime = 0;
  let gone = 0; // share dissolved
  let dissolved: (() => void) | null = null;
  let stop: (() => void) | null = null;
  let blink: ReturnType<typeof setInterval> | undefined;
  let caret = true;

  const draw = () => {
    const { width, height } = canvas;
    const w = width / cols;
    const h = height / rows;
    const cell = (x: number, y: number) => {
      const left = Math.round(x * w);
      const top = Math.round(y * h);
      ctx.fillRect(left, top, Math.round((x + 1) * w) - left, Math.round((y + 1) * h) - top);
    };
    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = 1;
    if (picture) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(picture, 0, 0, width, height);
      ctx.fillStyle = `rgb(0 0 0 / ${0.34 + 0.28 * ease(opening)})`; // darker behind the boxes
      ctx.fillRect(0, 0, width, height);
      if (wave > 0) {
        const front = (1 - wave / WAVE_MS) * cols * 0.75;
        ctx.fillStyle = "#fff";
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const far = Math.hypot(x - (cols - 1) / 2, y - (rows - 1) / 2) + noise(y * cols + x) * 3;
            const near = 1 - Math.abs(far - front) / 4;
            if (near <= 0) continue;
            ctx.globalAlpha = near * 0.3 * (wave / WAVE_MS);
            cell(x, y);
          }
        }
      }
    }

    const nudge = shake > 0 ? Math.sin((shake / SHAKE_MS) * Math.PI * 6) * 1.5 * (shake / SHAKE_MS) : 0;
    const boxColour = Array.from(tone, (t) => blend(PLAIN.box, colours.box, t));
    for (const { fromX, fromY, toX, toY, box, wait, bow } of pixels) {
      const t = ease(clamp(opening * (1 + SPREAD) - wait * SPREAD));
      const pulse = busy ? 0.72 + 0.28 * Math.sin(busyTime / 90 - box * 0.9) : 1;
      ctx.globalAlpha = 1 + (glow[box] * pulse - 1) * t;
      ctx.fillStyle = boxColour[box];
      cell(fromX + (toX - fromX) * t + nudge, fromY + (toY - fromY) * t + Math.sin(t * Math.PI) * bow);
    }

    if (opening === 1) {
      ctx.globalAlpha = 1;
      for (let box = 0; box < LENGTH; box++) {
        ctx.fillStyle = blend(PLAIN.ink, colours.ink, tone[box]);
        const x0 = boxesX + box * (BOX_W + GAP) + 1 + nudge;
        const y0 = boxesY + 1;
        if (typed[box] > 0) {
          const shape = DIGITS[shownDigit[box]];
          for (let i = 0; i < 15; i++) if (shape[i] === "#" && typed[box] > i / 15) cell(x0 + (i % 3), y0 + Math.floor(i / 3));
        } else if (box === code.length && wantOpen && caret && !busy) {
          for (let i = 0; i < 3; i++) cell(x0 + i, y0 + 4);
        }
      }
    }

    if (gone > 0) {
      // From the middle outwards, in a scatter; each cell flares just before it goes.
      const reach = Math.hypot(cols, rows) / 2;
      ctx.fillStyle = "#fff";
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const at = (Math.hypot(x - (cols - 1) / 2, y - (rows - 1) / 2) / reach) * 0.62 + noise(y * cols + x) * 0.3;
          const past = gone - at;
          if (past < -0.05) continue;
          const left = Math.round(x * w);
          const top = Math.round(y * h);
          if (past > 0.03) ctx.clearRect(left, top, Math.round((x + 1) * w) - left, Math.round((y + 1) * h) - top);
          else {
            ctx.globalAlpha = 0.75;
            cell(x, y);
          }
        }
      }
    }
  };

  const wake = () => {
    stop ??= loop((_, delta) => {
      let moving = busy;
      busyTime += delta;
      const step = (value: number, target: number, ms: number) => {
        const next = value < target ? Math.min(target, value + delta / ms) : Math.max(target, value - delta / ms);
        if (next !== target) moving = true;
        return next;
      };
      opening = still ? Number(wantOpen) : step(opening, Number(wantOpen), wantOpen ? OPEN_MS : SHUT_MS);
      for (let i = 0; i < LENGTH; i++) {
        typed[i] = step(typed[i], i < code.length ? 1 : 0, DIGIT_MS);
        glow[i] = step(glow[i], i <= code.length ? 1 : 0.38, 160);
        // Green runs along the boxes; red hits all of them at once, and drains away.
        const reached = verdict === "wrong" || (verdict === "right" && (still || judged >= i * SWEEP_MS));
        tone[i] = step(tone[i], reached ? 1 : 0, reached ? (verdict === "wrong" ? 50 : 110) : 240);
      }
      judged += delta;
      if (verdict === "right" && judged < LENGTH * SWEEP_MS) moving = true;
      shake = Math.max(0, shake - delta);
      wave = Math.max(0, wave - delta);
      if (shake || wave) moving = true;
      if (dissolved) {
        gone = Math.min(1, gone + delta / (still ? 1 : DISSOLVE_MS));
        moving = gone < 1;
      }
      draw();
      if (moving) return;
      stop?.();
      stop = null;
      const done = dissolved;
      dissolved = null;
      done?.();
    });
  };

  const fit = () => {
    const px = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * px);
    canvas.height = Math.round(canvas.clientHeight * px);
    if (canvas.width && canvas.height && gone < 1) draw();
  };
  const observer = new ResizeObserver(fit);
  observer.observe(canvas);

  return {
    /** Into six boxes, or back into a lock. */
    open(on: boolean) {
      if (on === wantOpen) return;
      wantOpen = on;
      clearInterval(blink);
      if (on) {
        if (!still) wave = WAVE_MS;
        caret = true;
        blink = setInterval(() => {
          caret = !caret;
          if (!stop) draw();
        }, BLINK_MS);
      } else {
        code = "";
        verdict = null;
      }
      wake();
    },
    type(next: string) {
      [...next].forEach((digit, i) => (shownDigit[i] = Number(digit)));
      code = next;
      if (verdict === "wrong" && next.length < LENGTH) verdict = null;
      caret = true;
      wake();
    },
    busy(on: boolean) {
      busy = on;
      wake();
    },
    /** Red, until the next digit. */
    refuse() {
      busy = false;
      verdict = "wrong";
      colours = VERDICTS.wrong;
      if (!still) shake = SHAKE_MS;
      wake();
    },
    /** Green, box by box. Resolves once it has been seen. */
    accept() {
      busy = false;
      verdict = "right";
      colours = VERDICTS.right;
      judged = 0;
      wake();
      return new Promise<void>((resolve) => setTimeout(resolve, LENGTH * SWEEP_MS + 110 + HOLD_MS));
    },
    /** Resolves once nothing is left. */
    dissolve() {
      busy = false;
      clearInterval(blink);
      return new Promise<void>((resolve) => {
        dissolved = resolve;
        wake();
      });
    },
    destroy() {
      stop?.();
      clearInterval(blink);
      observer.disconnect();
    },
  };
}
