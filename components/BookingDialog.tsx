"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { embedCalendar } from "@/lib/client/cal";
import { prefersReducedMotion } from "@/lib/client/motion";
import BookingForm from "./BookingForm";

const CLOSE_MS = 240; // matches .booking in booking.css
const PATIENCE_MS = 15000; // before offering the plain link as well
const TOUCH = "(max-width: 640px), (hover: none) and (pointer: coarse)";

const onTouchChange = (change: () => void) => {
  const query = window.matchMedia(TOUCH);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
};

/**
 * Booking a call, in a window of its own. It is mounted, out of sight, as soon as
 * someone reaches for Hire Me, so the calendar is loading before it is asked for.
 * Desktop shows Cal.com's page; touch screens get a form made for thumbs.
 */
export default function BookingDialog({ url, open, onClose }: { url: string; open: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const touch = useSyncExternalStore(onTouchChange, () => window.matchMedia(TOUCH).matches, () => false);

  useEffect(() => {
    const dialog = dialogRef.current!;
    if (open) {
      if (!dialog.open) dialog.showModal();
      void dialog.offsetWidth; // start from the closed position
      dialog.dataset.open = "true";
      return;
    }
    delete dialog.dataset.open;
    if (!dialog.open) return;
    const timer = setTimeout(() => dialog.close(), prefersReducedMotion() ? 120 : CLOSE_MS);
    return () => clearTimeout(timer);
  }, [open]);

  return createPortal(
    <dialog
      ref={dialogRef}
      className="booking"
      aria-label="Book a call"
      onCancel={(event) => {
        event.preventDefault(); // Escape and Android's back leave with the same motion
        onClose();
      }}
    >
      <div className="booking-shade" onClick={onClose} />
      <div className="booking-panel" data-touch={touch ? "true" : undefined}>
        <div className="booking-bar">
          <span>Hire Me</span>
          <button type="button" onClick={onClose} aria-label="Close booking">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M5 5 19 19M19 5 5 19" />
            </svg>
          </button>
        </div>
        <div className="booking-page">
          {touch ? <BookingForm url={url} open={open} onClose={onClose} /> : <Calendar url={url} />}
        </div>
      </div>
    </dialog>,
    document.body,
  );
}

function Calendar({ url }: { url: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    const giveUp = setTimeout(() => setState((now) => (now === "loading" ? "failed" : now)), PATIENCE_MS);
    const release = embedCalendar(ref.current!, url, {
      ready: () => setState("ready"),
      failed: () => setState("failed"),
    });
    return () => {
      clearTimeout(giveUp);
      release();
    };
  }, [url]);

  return (
    <>
      <div ref={ref} className="booking-calendar" data-ready={state === "ready" ? "true" : undefined} />
      {state !== "ready" && (
        <p className="booking-note" role="status">
          {state === "loading" ? (
            <span className="booking-wait">Loading the calendar</span>
          ) : (
            <>
              The calendar is not loading here.
              <a href={url} target="_blank" rel="noopener">
                Book on Cal.com
              </a>
            </>
          )}
        </p>
      )}
    </>
  );
}
