"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { CaseStudy } from "@/lib/case-studies";
import { prefersReducedMotion } from "@/lib/client/motion";
import { openBook, type Book } from "@/lib/client/page-turn";
import { useCardFrame } from "./useCardFrame";

const SIZES = "(max-aspect-ratio: 1/1) 100vw, min(94vw, 140vh)";
const HINT_AFTER = 450;
const HINT_MS = 520;

/**
 * A case study as a booklet. A page is turned by dragging it, by clicking either side
 * of it, or with the arrows, the wheel or the keyboard. Another case study means
 * closing this one first.
 */
export default function CaseBook({
  study,
  card,
  onClosed,
}: {
  study: CaseStudy;
  card: HTMLElement;
  /** Must keep its identity, or the back listener is swapped while it is needed. */
  onClosed: () => void;
}) {
  const { slides, name } = study;
  const last = slides.length - 1;
  const [page, setPage] = useState(0); // the one the reader is on, or on the way to
  const [shown, setShown] = useState(0); // the one lying on screen
  const [held, setHeld] = useState(false);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const zoomRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<(HTMLImageElement | null)[]>([]);
  const bookRef = useRef<Book | null>(null);
  const { dialogRef, frameRef, open, landed, close } = useCardFrame(card, onClosed, () => {
    canvasRef.current!.style.visibility = "hidden";
    setZoom(null);
  });

  useEffect(() => {
    if (!landed) return;
    const still = prefersReducedMotion();
    const book = openBook(
      {
        canvas: canvasRef.current!,
        sheet: frameRef.current!,
        count: slides.length,
        picture: (index) => pagesRef.current[index],
        onShow: (index) => flushSync(() => setShown(index)),
        onPage: setPage,
      },
      still,
    );
    bookRef.current = book;
    // Shown once: a corner lifts, so it is plain that these are pages.
    const timers = still
      ? []
      : [setTimeout(() => book.peek(true), HINT_AFTER), setTimeout(() => book.peek(false), HINT_AFTER + HINT_MS)];
    let size = `${innerWidth}x${innerHeight}`;
    const resize = () => {
      const now = `${innerWidth}x${innerHeight}`;
      if (now !== size) book.resize();
      size = now;
    };
    window.addEventListener("resize", resize);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("resize", resize);
      bookRef.current = null;
      book.close();
    };
  }, [landed, frameRef, slides.length]);

  const step = (by: 1 | -1) => {
    if (!open) return;
    setZoom(null);
    bookRef.current?.step(by);
  };

  // One push of the wheel or trackpad is one page, however long it coasts.
  const wheel = useRef({ time: 0, turned: 0, sum: 0 });
  const onWheel = (event: React.WheelEvent) => {
    if (event.ctrlKey) return;
    const now = performance.now();
    const state = wheel.current;
    const delta = (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) * (event.deltaMode ? 30 : 1);
    if (now - state.time > 140) {
      state.sum = 0;
      if (now - state.turned > 250) state.turned = 0;
    }
    state.time = now;
    state.sum += delta;
    const notch = Math.abs(delta) >= 90 && now - state.turned > 420; // a clicking wheel keeps turning
    if ((state.turned && !notch) || Math.abs(state.sum) < 24) return;
    state.turned = now;
    step(delta > 0 ? 1 : -1);
    state.sum = 0;
  };

  // A drag takes the page with it; a press that stays put is a click.
  const press = useRef<{ x: number; y: number; state: "down" | "turning" | "nothing" } | null>(null);
  const dragged = useRef(false);
  const onPointerDown = (event: React.PointerEvent) => {
    dragged.current = false;
    if (!event.isPrimary) {
      // A second finger is a pinch: put the page back.
      if (press.current?.state === "turning") letGo();
      press.current = null;
      return;
    }
    if (event.button || !landed || zoom || (event.target as Element).closest("button")) return;
    press.current = { x: event.clientX, y: event.clientY, state: "down" };
  };
  const onPointerMove = (event: React.PointerEvent) => {
    const at = press.current;
    if (!at) {
      if (event.pointerType !== "mouse" || !landed || zoom) return;
      const box = frameRef.current!.getBoundingClientRect();
      const [x, y] = [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
      bookRef.current?.peek(x > 0.8 && x <= 1 && y > 0.6 && y <= 1);
      return;
    }
    if (at.state === "turning") return bookRef.current?.drag(event.clientX);
    const dx = event.clientX - at.x;
    if (at.state !== "down" || Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(event.clientY - at.y)) return;
    dragged.current = true;
    const taken = bookRef.current?.grab(at.x, at.y, dx < 0 ? 1 : -1);
    at.state = taken ? "turning" : "nothing";
    if (!taken) return;
    dialogRef.current!.setPointerCapture(event.pointerId);
    setHeld(true);
  };
  const letGo = () => {
    if (press.current?.state === "turning") bookRef.current?.release();
    press.current = null;
    setHeld(false);
  };

  const onClick = (event: React.MouseEvent) => {
    if (dragged.current) return void (dragged.current = false);
    const target = event.target as Element;
    if (target.closest("button")) return;
    if (target.closest(".book-zoom")) return zoomTo(null);
    if (!target.closest(".viewer-frame")) return close();
    if (!landed) return;
    if (window.matchMedia("(pointer: coarse)").matches) return zoomTo({ x: event.clientX, y: event.clientY });
    const box = frameRef.current!.getBoundingClientRect();
    step(event.clientX < box.left + box.width * 0.35 ? -1 : 1);
  };

  /** On a phone a slide is small: a tap brings that spot closer, another takes it back. */
  const zoomTo = (spot: { x: number; y: number } | null) => {
    const picture = () => zoomRef.current!.firstElementChild as HTMLElement;
    const small = frameRef.current!.getBoundingClientRect();
    const ease = { duration: 300, easing: "cubic-bezier(0.32, 0.72, 0, 1)" };
    const shrink = () => {
      const box = picture().getBoundingClientRect();
      return `translate(${small.left - box.left}px, ${small.top - box.top}px) scale(${small.width / box.width})`;
    };
    if (!spot) {
      if (prefersReducedMotion()) return setZoom(null);
      const move = picture().animate([{ transform: "none" }, { transform: shrink() }], { ...ease, fill: "forwards" });
      move.finished.then(() => setZoom(null), () => {});
      return;
    }
    flushSync(() => setZoom(spot));
    const scroll = zoomRef.current!;
    const by = picture().offsetWidth / small.width;
    scroll.scrollLeft = (spot.x - small.left) * by - spot.x;
    scroll.scrollTop = 0;
    if (!prefersReducedMotion()) picture().animate([{ transform: shrink() }, { transform: "none" }], ease);
  };

  // The neighbours are fetched and decoded before they are asked for.
  useLayoutEffect(() => {
    for (const by of [1, -1]) pagesRef.current[page + by]?.decode().catch(() => {});
  }, [page]);

  const under = Math.min(3, last - shown);

  return (
    <dialog
      ref={dialogRef}
      className="viewer book"
      data-open={open ? "true" : undefined}
      data-landed={landed ? "true" : undefined}
      data-held={held ? "true" : undefined}
      aria-label={`${name} case study`}
      onCancel={(event) => {
        event.preventDefault(); // Escape: leave the same way as every other close
        close();
      }}
      onKeyDown={(event) => {
        const onButton = (event.target as Element).closest("button");
        if (["ArrowRight", "ArrowDown", "PageDown"].includes(event.key) || (event.key === " " && !onButton)) step(1);
        else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(event.key)) step(-1);
        else return;
        event.preventDefault();
      }}
      onDragStart={(event) => event.preventDefault()} // it is the page that is dragged, not its picture
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onClick={onClick}
    >
      <div className="viewer-shade" />
      <div className="book-stack" data-under={under} data-shown={landed && open ? "true" : undefined} />
      <div ref={frameRef} className="viewer-frame" tabIndex={-1}>
        {slides.map(
          (slide, i) =>
            // Only the pages around this one are kept in memory.
            Math.abs(i - page) <= 2 || i === shown ? (
              <img
                key={slide.src}
                ref={(image) => {
                  pagesRef.current[i] = image;
                }}
                className="book-page"
                data-shown={i === shown ? "true" : undefined}
                sizes={SIZES}
                {...slide}
                draggable={false}
              />
            ) : null,
        )}
        {/* Closed from further on, the cover comes back on the way to the card. */}
        <img className="book-cover" src={slides[0].src} alt="" draggable={false} data-shown={!open ? "true" : undefined} />
      </div>
      <canvas ref={canvasRef} className="book-turn" aria-hidden />
      {zoom && (
        <div ref={zoomRef} className="book-zoom">
          <img src={slides[shown].src} srcSet={slides[shown].srcSet} sizes="max(180vw, 960px)" alt="" draggable={false} />
        </div>
      )}
      <p className="book-hint" aria-hidden>
        {zoom ? "Tap to zoom out" : "Swipe to turn, tap to zoom"}
      </p>
      <p className="book-count" aria-live="polite">
        <span className="visually-hidden">Page </span>
        {page + 1} / {slides.length}
      </p>
      {([-1, 1] as const).map((by) => (
        <button
          key={by}
          type="button"
          className={by < 0 ? "viewer-step viewer-previous" : "viewer-step viewer-next"}
          aria-label={by < 0 ? "Previous page" : "Next page"}
          aria-disabled={by < 0 ? page === 0 : page === last}
          onClick={() => step(by)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d={by < 0 ? "M20 12H5m6-7-7 7 7 7" : "M4 12h15m-6-7 7 7-7 7"} />
          </svg>
        </button>
      ))}
      <button type="button" className="viewer-close" onClick={close}>
        Close
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
          <path d="m3 3 10 10M13 3 3 13" />
        </svg>
      </button>
    </dialog>
  );
}
