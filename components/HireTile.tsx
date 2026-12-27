"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import BookingDialog from "./BookingDialog";
import WebGlow from "./WebGlow";
import { loaderLeaving } from "@/lib/client/loader";
import { approach, fitCanvas, loop, prefersReducedMotion, whenSmooth } from "@/lib/client/motion";

// Spider-sense, drawn "on twos" (12 drawings a second) the way the films do it,
// while strength and reach still ease at full frame rate.
const DRAWING_MS = 1000 / 12;
const RAYS = 11;
const RED = "#ff1f3d";
const BLUE = "#2b3bff";
const BURST_MS = 620; // the sense is seen in full before the booking window covers it
const INTEREST_MS = 120; // a pointer only passing over should not load the calendar
const SETTLED_MS = 5000; // long after the intro, the calendar loads quietly for whoever stays

const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/** A tapered lightning-wave from r0 to r1 along `angle`. */
function ray(
  ctx: CanvasRenderingContext2D,
  angle: number,
  r0: number,
  r1: number,
  width: number,
  wobble: number,
  seed: number,
) {
  const segments = 5;
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const r = r0 + (r1 - r0) * t;
    const side = i % 2 ? 1 : -1;
    const envelope = Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.12));
    const offset = side * wobble * envelope * (0.65 + hash(seed + i) * 0.7);
    const half = (width / 2) * Math.pow(Math.sin(Math.PI * (0.08 + t * 0.9)), 0.8);
    left.push([cos * r - sin * (offset + half), sin * r + cos * (offset + half)]);
    right.push([cos * r - sin * (offset - half), sin * r + cos * (offset - half)]);
  }
  ctx.beginPath();
  for (const [x, y] of [...left, ...right.reverse()]) ctx.lineTo(x, y);
  ctx.closePath();
}

export default function HireTile({ href }: { href: string }) {
  const tileRef = useRef<HTMLAnchorElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [wanted, setWanted] = useState(false); // mounts the window, still out of sight
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const tile = tileRef.current!;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let active = false;
    let strength = 0;
    let startedAt = 0;
    let stop: (() => void) | null = null;
    let touchTimer: ReturnType<typeof setTimeout>;
    let interestTimer: ReturnType<typeof setTimeout>;
    let openTimer: ReturnType<typeof setTimeout> | undefined;

    const draw = (now: number) => {
      const { width, height, dpr } = fitCanvas(canvas);
      const age = now - startedAt;
      const frame = Math.floor(now / DRAWING_MS);
      const label = tile.querySelector<HTMLElement>(".hire-label")!;
      const u = (parseFloat(getComputedStyle(label).fontSize) / 40) * dpr; // drawn to the size of the words
      const cx = width / 2;
      const cy = (label.offsetTop + label.offsetHeight * 0.55) * dpr;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.translate(cx, cy);

      // Halftone shockwave: rolls outward on entry, then keeps pulsing.
      const pulse = (age % 900) / 900;
      const front = (30 + pulse * 150) * u;
      const gap = 9 * u;
      for (let gy = -18; gy <= 18; gy++) {
        for (let gx = -13; gx <= 13; gx++) {
          const x = (gx + (gy & 1) * 0.5) * gap;
          const y = gy * gap * 0.86;
          const near = 1 - Math.abs(Math.hypot(x, y) - front) / (34 * u);
          if (near <= 0) continue;
          ctx.globalAlpha = strength * (1 - pulse) * 0.75;
          ctx.fillStyle = (gx + gy + frame) % 3 ? RED : BLUE;
          ctx.beginPath();
          ctx.arc(x, y, near * 3.1 * u, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // The sense itself: a fan of waves above the words.
      for (let i = 0; i < RAYS; i++) {
        const t = i / (RAYS - 1);
        const fromCentre = Math.abs(t - 0.5) * 2;
        // The centre ray leads and the rest fan out from it.
        const local = Math.min(1, Math.max(0, (age - fromCentre * 90) / 220));
        const grow = (1 - Math.pow(1 - local, 4)) * strength;
        if (grow < 0.02) continue;
        const seed = i * 17 + frame * 3.7;
        const long = i % 2 === 0;
        const angle = -Math.PI * (0.1 + t * 0.8) + (hash(seed) - 0.5) * 0.07;
        const squash = 1 - 0.5 * Math.abs(Math.sin(angle)); // an ellipse hugging the wide label
        const r0 = 84 * u * squash;
        const reach = (long ? 62 : 36) * u * (0.85 + hash(seed + 5) * 0.3);
        const r1 = r0 + reach * grow;
        const thick = (long ? 9.5 : 7) * u;
        const wobble = (long ? 7 : 5) * u;
        const split = 2.6 * u;

        ctx.globalAlpha = Math.min(1, strength * 1.6);
        ctx.lineJoin = "round";
        ctx.save();
        ctx.translate(-split * 0.5, split * 0.3);
        ray(ctx, angle, r0, r1, thick, wobble, seed);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 3.4 * u;
        ctx.stroke();
        ctx.restore();
        ctx.save();
        ctx.translate(split, 0);
        ray(ctx, angle, r0, r1, thick, wobble, seed);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 3 * u;
        ctx.stroke();
        ctx.fillStyle = BLUE;
        ctx.fill();
        ctx.restore();
        ray(ctx, angle, r0, r1, thick, wobble, seed);
        ctx.fillStyle = RED;
        ctx.fill();
      }
    };

    const run = () => {
      stop ??= loop((now, delta) => {
        strength = approach(strength, active ? 1 : 0, delta, active ? 45 : 70);
        if (!active && strength < 0.02) {
          strength = 0;
          stop?.();
          stop = null;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          return;
        }
        draw(now);
      });
    };
    const enter = () => {
      if (active) return;
      active = true;
      tile.dataset.sense = "on";
      if (prefersReducedMotion()) return; // the label colour split alone carries it
      if (strength < 0.05) startedAt = performance.now();
      run();
    };
    const leave = () => {
      active = false;
      delete tile.dataset.sense;
    };
    const pointerEnter = (e: PointerEvent) => {
      clearTimeout(touchTimer);
      enter();
      if (e.pointerType !== "mouse") touchTimer = setTimeout(leave, 1200);
      else interestTimer = setTimeout(() => setWanted(true), INTEREST_MS);
    };
    const pointerLeave = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      clearTimeout(interestTimer);
      if (!openTimer) leave(); // a click sees its burst through
    };
    const focus = () => tile.matches(":focus-visible") && setWanted(true);
    const click = (e: MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab, as asked
      e.preventDefault();
      if (openTimer) return;
      clearTimeout(touchTimer);
      setWanted(true);
      enter();
      startedAt = performance.now(); // fire again, even if it was already tingling
      openTimer = setTimeout(
        () => {
          openTimer = undefined;
          leave();
          setOpen(true);
        },
        prefersReducedMotion() ? 0 : BURST_MS,
      );
    };

    // Not for visitors who asked to save data: theirs waits for a hover or a tap.
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    let gone = false;
    let settledTimer: ReturnType<typeof setTimeout> | undefined;
    if (!connection?.saveData) {
      void loaderLeaving().then(() => {
        if (gone) return;
        settledTimer = setTimeout(() => whenSmooth(() => !gone && setWanted(true), 4000), SETTLED_MS);
      });
    }

    tile.addEventListener("pointerenter", pointerEnter);
    tile.addEventListener("pointerleave", pointerLeave);
    tile.addEventListener("focus", focus);
    tile.addEventListener("click", click);
    return () => {
      stop?.();
      clearTimeout(touchTimer);
      gone = true;
      clearTimeout(settledTimer);
      clearTimeout(interestTimer);
      clearTimeout(openTimer);
      tile.removeEventListener("pointerenter", pointerEnter);
      tile.removeEventListener("pointerleave", pointerLeave);
      tile.removeEventListener("focus", focus);
      tile.removeEventListener("click", click);
    };
  }, []);

  return (
    <>
      <a ref={tileRef} className="tile web hire" href={href} aria-haspopup="dialog">
        <WebGlow />
        <canvas ref={canvasRef} className="fill" aria-hidden />
        <span className="hire-label">Hire Me!!!</span>
      </a>
      {wanted && <BookingDialog url={href} open={open} onClose={close} />}
    </>
  );
}
