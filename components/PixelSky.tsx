"use client";

import { useEffect, useRef } from "react";
import { isReturning } from "@/lib/client/curtain";
import { paintSky } from "@/lib/client/pixel-sky";
import { SKY_FPS, loadSky, pageView, skySeconds, tileView, type PlacedView } from "@/lib/client/sky-view";
import { approach, loop, onScreen, onTileReveal, prefersReducedMotion } from "@/lib/client/motion";

const DRAW_EVERY = 1000 / SKY_FPS;
const REVEAL_MS = 900;

/** The living pixel sky. `closeUp` is the enlarged crop behind the experiments. */
export default function PixelSky({ closeUp = false }: { closeUp?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const box = canvas.parentElement!;
    const area = closeUp ? box.parentElement! : box; // what the cursor moves over
    const ctx = canvas.getContext("2d")!;
    const pointer = { x: 0, y: 0, on: 0 };
    // Arriving through the blast, the sky is already there.
    const revealMs = closeUp || isReturning() ? 0 : REVEAL_MS;
    let hover = false;
    let visible = true;
    const offScreen = onScreen(box, (now) => (visible = now));
    let disposed = false;
    let stop = () => {};
    let cancelReveal = () => {};
    let cleanup = () => {};

    void loadSky().then((layers) => {
      if (disposed) return;
      let view: PlacedView;
      let frame: ImageData;
      let cellPx = 2; // CSS px per cell
      let elapsed = 0;
      let since = DRAW_EVERY;

      const layout = () => {
        const dpr = window.devicePixelRatio || 1;
        const { left, top, width, height } = box.getBoundingClientRect();
        // The tile's layout position, so the intro's transform does not disturb the grid.
        const at = closeUp ? { left, top } : { left: box.offsetLeft, top: box.offsetTop };
        view = (closeUp ? pageView : tileView)({ ...at, width, height }, dpr);
        cellPx = view.cell / dpr;
        canvas.width = view.columns;
        canvas.height = view.rows;
        canvas.style.width = `${view.columns * cellPx}px`;
        canvas.style.height = `${view.rows * cellPx}px`;
        canvas.style.left = `${view.x / dpr - at.left}px`;
        canvas.style.top = `${view.y / dpr - at.top}px`;
        frame = ctx.createImageData(view.columns, view.rows);
        since = DRAW_EVERY;
      };
      const paint = () => {
        const reveal = revealMs ? Math.min(1, elapsed / revealMs) : 1;
        paintSky(frame, layers, view, skySeconds(), reveal, pointer);
        ctx.putImageData(frame, 0, 0);
      };

      layout();
      const observer = new ResizeObserver(() => {
        layout();
        if (elapsed || closeUp) paint();
      });
      observer.observe(box);

      const start = () => {
        if (disposed) return;
        if (prefersReducedMotion()) {
          elapsed = REVEAL_MS;
          paint();
          return;
        }
        stop = loop((_, delta) => {
          elapsed += delta;
          since += delta;
          pointer.on = approach(pointer.on, hover ? 1 : 0, delta, 160);
          if (since < DRAW_EVERY || !visible) return;
          since %= DRAW_EVERY;
          paint();
        });
      };
      if (closeUp) {
        paint();
        start();
      } else {
        cancelReveal = onTileReveal(canvas, start);
      }

      const move = (event: PointerEvent) => {
        if (event.pointerType !== "mouse") return;
        const at = canvas.getBoundingClientRect();
        pointer.x = (event.clientX - at.left) / cellPx;
        pointer.y = (event.clientY - at.top) / cellPx;
        hover = true;
      };
      const leave = () => {
        hover = false;
      };
      area.addEventListener("pointermove", move);
      area.addEventListener("pointerleave", leave);
      cleanup = () => {
        observer.disconnect();
        area.removeEventListener("pointermove", move);
        area.removeEventListener("pointerleave", leave);
      };
    });

    return () => {
      disposed = true;
      offScreen();
      cancelReveal();
      stop();
      cleanup();
    };
  }, [closeUp]);

  return <canvas ref={canvasRef} className="pixel-sky" aria-hidden />;
}
