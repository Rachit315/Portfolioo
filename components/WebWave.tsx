"use client";

import { useEffect, useRef } from "react";
import { createWebWave } from "@/lib/client/web-wave";
import { loaderLeaving } from "@/lib/client/loader";
import { whenSmooth } from "@/lib/client/motion";

/** Bare web, and the empty space of pages that lie over it. */
const BARE = ".web, .web *, .work, .stage:not([data-open]), .stage:not([data-open]) .panels, .experiments, .experiments-head, .experiments-title";

/** Sends a wave through the web from wherever it is touched. */
export default function WebWave() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const wave = createWebWave(canvas.parentElement!, canvas);
    let finger: { x: number; y: number } | null = null;
    const touch = (event: PointerEvent) => {
      const target = event.target as Element;
      if (event.button !== 0 || !target.matches(BARE) || target.closest("a, button")) return;
      // A finger may be starting to scroll, so it counts once it lifts where it landed.
      if (event.pointerType !== "mouse") finger = { x: event.clientX, y: event.clientY };
      else void wave.touch(event.clientX, event.clientY);
    };
    const lift = ({ clientX: x, clientY: y }: PointerEvent) => {
      if (finger && Math.hypot(x - finger.x, y - finger.y) < 10) void wave.touch(x, y);
      finger = null;
    };
    const cancel = () => (finger = null);
    // The page underneath may rearrange itself first; this can wait its turn.
    let timer: ReturnType<typeof setTimeout> | undefined;
    let left = false;
    void loaderLeaving().then(() => {
      if (!left) timer = setTimeout(() => whenSmooth(() => void wave.prepare(), 4000), window.__loader ? 2600 : 1200);
    });
    window.addEventListener("pointerdown", touch);
    window.addEventListener("pointerup", lift);
    window.addEventListener("pointercancel", cancel);
    return () => {
      left = true;
      clearTimeout(timer);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("pointerup", lift);
      window.removeEventListener("pointercancel", cancel);
      wave.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} className="web-wave" aria-hidden />;
}
