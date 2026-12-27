"use client";

import { useEffect, useRef } from "react";
import { approach, loop } from "@/lib/client/motion";

// One pointer tracker for the page. Each web tile lights the part of the same
// spotlight that falls on it, so the light carries across tile edges.
const layers = new Set<HTMLElement>();
const target = { x: 0, y: 0, on: 0 };
const light = { x: 0, y: 0, on: 0 };
let stop: (() => void) | null = null;

function paint(_: number, delta: number) {
  light.x = approach(light.x, target.x, delta, 55);
  light.y = approach(light.y, target.y, delta, 55);
  light.on = approach(light.on, target.on, delta, 160);

  for (const layer of layers) {
    const box = layer.getBoundingClientRect();
    const reach = box.width * 0.95;
    const near =
      light.x > box.left - reach &&
      light.x < box.right + reach &&
      light.y > box.top - reach &&
      light.y < box.bottom + reach;
    layer.style.opacity = near ? Math.max(light.on, 0.003).toFixed(3) : "0.003"; // never quite undrawn
    if (!near) continue;
    layer.style.setProperty("--mx", `${(light.x - box.left).toFixed(1)}px`);
    layer.style.setProperty("--my", `${(light.y - box.top).toFixed(1)}px`);
  }

  const settled =
    Math.abs(light.x - target.x) + Math.abs(light.y - target.y) < 0.3 &&
    Math.abs(light.on - target.on) < 0.004;
  if (settled) {
    stop?.();
    stop = null;
  }
}

function move(event: PointerEvent) {
  if (event.pointerType !== "mouse") return;
  if (light.on < 0.02) Object.assign(light, { x: event.clientX, y: event.clientY });
  Object.assign(target, { x: event.clientX, y: event.clientY, on: 1 });
  stop ??= loop(paint);
}
function leave() {
  target.on = 0;
  stop ??= loop(paint);
}

export default function WebGlow() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const layer = ref.current!;
    if (!layers.size) {
      window.addEventListener("pointermove", move, { passive: true });
      document.documentElement.addEventListener("pointerleave", leave);
    }
    layers.add(layer);
    return () => {
      layers.delete(layer);
      if (layers.size) return;
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      stop?.();
      stop = null;
    };
  }, []);
  return <span ref={ref} className="web-glow" aria-hidden />;
}
