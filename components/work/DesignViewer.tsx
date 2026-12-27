"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ProgressiveBlur from "@/components/ProgressiveBlur";
import { flushSync } from "react-dom";
import { loop, prefersReducedMotion } from "@/lib/client/motion";
import type { Design } from "@/lib/designs";
import { useCardFrame } from "./useCardFrame";

// A long page scrolls itself, slowly, until the visitor would rather do it.
const DRIFT = 75; // px per second
const DRIFT_AFTER = 700;
const DRIFT_AGAIN = 2200; // after their last touch

/**
 * A card grown to the middle of the screen. The frame always sits at its final
 * size and is only moved, scaled and clipped to look like the card, so opening
 * and closing are the same transition and either can interrupt the other. Only
 * the card's own picture moves; the full one is drawn once the frame has landed.
 * The arrows, the arrow keys and a sideways swipe go through the rest of the row.
 */
export default function DesignViewer({
  designs,
  index: first,
  card: firstCard,
  warm,
  onClosed,
}: {
  designs: Design[];
  index: number;
  card: HTMLElement;
  warm: (design: Design) => void;
  /** Must keep its identity, or the back listener is swapped while it is needed. */
  onClosed: () => void;
}) {
  const [index, setIndex] = useState(first);
  const design = designs[index];
  const card = firstCard.parentElement!.children[index] as HTMLElement;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [atEnd, setAtEnd] = useState(false);

  const { dialogRef, frameRef, open, landed, close } = useCardFrame(card, onClosed, () =>
    setScrolled(scrollRef.current!.scrollTop > 2),
  );

  // Its neighbours are the likeliest next.
  useEffect(() => {
    if (!landed) return;
    for (const step of [1, -1]) warm(designs.at((index + step) % designs.length)!);
  }, [landed, index, designs, warm]);

  useEffect(() => {
    const page = scrollRef.current!;
    if (!design.long || !landed || !open || prefersReducedMotion()) return;
    const controller = new AbortController();
    const options = { signal: controller.signal, passive: true, capture: true };
    let wait = DRIFT_AFTER;
    let pressed = false;
    let speed = 0;
    let at = page.scrollTop; // finer than the browser keeps it
    const stop = loop((_, delta) => {
      wait -= delta;
      if (pressed || wait > 0) return void (speed = 0);
      if (Math.abs(page.scrollTop - at) > 2) at = page.scrollTop;
      speed += (DRIFT - speed) * (1 - Math.exp(-delta / 500));
      at = Math.min(at + (speed * delta) / 1000, page.scrollHeight - page.clientHeight);
      page.scrollTop = at;
    });
    const theirs = () => (wait = DRIFT_AGAIN);
    const dialog = dialogRef.current!;
    dialog.addEventListener("wheel", theirs, options);
    dialog.addEventListener("keydown", theirs, options);
    dialog.addEventListener("touchmove", theirs, options);
    page.addEventListener("pointerdown", () => (pressed = true), options);
    for (const type of ["pointerup", "pointercancel", "touchend"] as const) {
      window.addEventListener(type, () => {
        if (pressed) theirs();
        pressed = false;
      }, options);
    }
    return () => {
      stop();
      controller.abort();
    };
  }, [design, landed, open]);

  /** The next one comes in from the side it was asked for, as this one leaves. */
  const step = useCallback(
    (by: 1 | -1) => {
      if (!open || !landed) return;
      const frame = frameRef.current!;
      const slide = !prefersReducedMotion();
      dialogRef.current!.querySelectorAll(".viewer-leaving").forEach((old) => old.remove());
      const leaving = frame.cloneNode(true) as HTMLElement;
      leaving.classList.add("viewer-leaving");
      leaving.querySelector(".soft-edge")?.remove();
      frame.before(leaving);
      leaving.querySelector(".viewer-scroll")!.scrollTop = scrollRef.current!.scrollTop;
      flushSync(() => {
        setIndex((now) => (now + by + designs.length) % designs.length);
        setAtEnd(false);
      });
      scrollRef.current!.scrollTop = 0;
      const next = frame.getAnimations().filter((move) => move.id === "step");
      next.forEach((move) => move.cancel());
      const far = frame.offsetWidth * 0.5;
      leaving.animate(
        [{ opacity: 1, transform: "none" }, { opacity: 0, transform: slide ? `translateX(${-by * far}px) scale(0.94)` : "none" }],
        { duration: 340, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "forwards" },
      ).finished.then(() => leaving.remove(), () => leaving.remove());
      frame.animate(
        [{ opacity: 0, transform: slide ? `translateX(${by * far}px) scale(0.94)` : "none" }, { opacity: 1, transform: "none" }],
        { id: "step", duration: 440, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
      );
    },
    [designs.length, landed, open, dialogRef, frameRef],
  );

  // Keep the row beside the picture, so closing lands on a card that is in view.
  useEffect(() => {
    if (index === first) return;
    const rail = card.closest(".rail")!;
    const [box, row] = [card.getBoundingClientRect(), rail.getBoundingClientRect()];
    rail.scrollBy({ left: box.left + box.width / 2 - row.left - row.width / 2, behavior: "instant" });
  }, [card, index, first]);

  const swipe = useRef<{ x: number; y: number } | null>(null);

  return (
    <dialog
      ref={dialogRef}
      className={design.long ? "viewer" : "viewer viewer-poster"}
      data-open={open ? "true" : undefined}
      aria-label={design.name}
      onCancel={(event) => {
        event.preventDefault(); // Escape: leave the same way as every other close
        close();
      }}
      onClick={(event) => {
        if (!(event.target as Element).closest(".viewer-step")) close();
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") step(1);
        else if (event.key === "ArrowLeft") step(-1);
        else return;
        event.preventDefault();
      }}
      onTouchStart={({ touches }) => {
        swipe.current = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null;
      }}
      onTouchEnd={({ changedTouches }) => {
        const touch = changedTouches[0];
        if (!swipe.current) return;
        const [dx, dy] = [touch.clientX - swipe.current.x, touch.clientY - swipe.current.y];
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.6) step(dx < 0 ? 1 : -1);
      }}
      onWheel={(event) => {
        if (!scrollRef.current!.contains(event.target as Node)) scrollRef.current!.scrollTop += event.deltaY;
      }}
    >
      <div className="viewer-shade" />
      <div ref={frameRef} className="viewer-frame" onClick={(e) => design.long && e.stopPropagation()}>
        <img className="viewer-thumb" src={design.thumb} alt="" />
        <div
          ref={scrollRef}
          className="viewer-scroll"
          data-landed={landed ? "true" : undefined}
          tabIndex={design.long ? 0 : -1}
          onScroll={({ currentTarget: el }) =>
            setAtEnd(el.scrollTop + el.clientHeight > el.scrollHeight - 48)
          }
        >
          {design.slices.map((slice, i) => (
            <img
              key={slice.src}
              {...slice}
              sizes="(max-aspect-ratio: 1/1) 100vw, 70vw"
              alt={i ? "" : design.name}
              decoding="async"
              draggable={false}
              style={{ aspectRatio: design.slices.length / design.ratio }}
            />
          ))}
        </div>
        {/* Closed from further down, the top fades back in on the way to the card. */}
        {design.long && (
          <img
            className="viewer-top"
            src={design.thumb}
            alt=""
            data-shown={!open && scrolled ? "true" : undefined}
          />
        )}
        {/* Never while moving: a blur that changes size is redrawn on every frame. */}
        {design.long && landed && open && <ProgressiveBlur shown={!atEnd} />}
      </div>
      {([-1, 1] as const).map((by) => (
        <button
          key={by}
          type="button"
          className={by < 0 ? "viewer-step viewer-previous" : "viewer-step viewer-next"}
          aria-label={by < 0 ? "Previous design" : "Next design"}
          onClick={() => step(by)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d={by < 0 ? "M20 12H5m6-7-7 7 7 7" : "M4 12h15m-6-7 7 7-7 7"} />
          </svg>
        </button>
      ))}
      <button type="button" className="viewer-close">
        Close
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
          <path d="m3 3 10 10M13 3 3 13" />
        </svg>
      </button>
    </dialog>
  );
}
