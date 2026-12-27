"use client";

import { useEffect, useRef } from "react";
import { hangCloth } from "@/lib/client/cloth";
import { loop, prefersReducedMotion } from "@/lib/client/motion";

const DESKTOP = "(hover: hover) and (pointer: fine) and (min-width: 768px)";

/**
 * A sideways row. Touch and trackpads scroll it natively; a mouse can drag it,
 * with a throw, or use the wheel. Turn `wheel` off where the page itself scrolls.
 */
export default function CardRail({
  children,
  label,
  wheel: takesWheel = true,
  cloth = false,
}: {
  children: React.ReactNode;
  label: string;
  wheel?: boolean;
  /** The cards swing and fold like clothes on a rail while the row moves. */
  cloth?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const clothRef = useRef<HTMLCanvasElement>(null);

  // On desktop only: a phone or tablet gets the plain row, and none of the work.
  useEffect(() => {
    if (!cloth) return;
    const desktop = window.matchMedia(DESKTOP);
    let takeDown: (() => void) | undefined;
    const update = () => {
      takeDown?.();
      takeDown = desktop.matches ? hangCloth(ref.current!, clothRef.current!) : undefined;
    };
    update();
    desktop.addEventListener("change", update);
    return () => {
      desktop.removeEventListener("change", update);
      takeDown?.();
    };
  }, [cloth]);

  useEffect(() => {
    const rail = ref.current!;
    const controller = new AbortController();
    const { signal } = controller;
    let dragging = false;
    let moved = false;
    let lastX = 0;
    let lastTime = 0;
    let velocity = 0; // px per ms
    let stop = () => {};

    const down = (event: PointerEvent) => {
      stop();
      moved = false;
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      dragging = true;
      velocity = 0;
      lastX = event.clientX;
      lastTime = event.timeStamp;
    };
    const move = (event: PointerEvent) => {
      if (!dragging) return;
      const dx = event.clientX - lastX;
      if (!moved && Math.abs(dx) < 5) return;
      if (!moved) {
        moved = true;
        rail.dataset.dragging = "true";
        rail.setPointerCapture(event.pointerId);
      }
      rail.scrollLeft -= dx;
      const elapsed = Math.max(1, event.timeStamp - lastTime);
      velocity = velocity * 0.4 + (dx / elapsed) * 0.6;
      lastX = event.clientX;
      lastTime = event.timeStamp;
    };
    const settle = () => {
      delete rail.dataset.dragging; // snapping comes back once it has slowed down
    };
    const up = (event: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      if (!moved || event.timeStamp - lastTime > 80 || prefersReducedMotion()) return settle();
      stop = loop((_, delta) => {
        const before = rail.scrollLeft;
        rail.scrollLeft -= velocity * delta;
        velocity *= Math.exp(-delta / 325);
        if (Math.abs(velocity) > 0.03 && rail.scrollLeft !== before) return;
        stop();
        settle();
      });
    };
    // Letting go after a drag must not open the card underneath.
    const click = (event: MouseEvent) => {
      if (!moved) return;
      event.preventDefault();
      event.stopPropagation();
      moved = false;
    };
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const max = rail.scrollWidth - rail.clientWidth;
      const atEnd = event.deltaY > 0 ? rail.scrollLeft >= max - 1 : rail.scrollLeft <= 0;
      if (max < 1 || atEnd) return;
      event.preventDefault();
      stop();
      rail.scrollBy({ left: event.deltaY });
    };

    rail.addEventListener("pointerdown", down, { signal });
    rail.addEventListener("pointermove", move, { signal });
    rail.addEventListener("pointerup", up, { signal });
    rail.addEventListener("pointercancel", up, { signal });
    rail.addEventListener("click", click, { signal, capture: true });
    if (takesWheel) rail.addEventListener("wheel", wheel, { signal, passive: false });
    rail.addEventListener("dragstart", (event) => event.preventDefault(), { signal });
    return () => {
      stop();
      controller.abort();
    };
  }, [takesWheel]);

  return (
    <>
      <div ref={ref} className="rail" role="region" aria-label={label} tabIndex={0}>
        {children}
      </div>
      {cloth && <canvas ref={clothRef} className="cloth" aria-hidden />}
    </>
  );
}
