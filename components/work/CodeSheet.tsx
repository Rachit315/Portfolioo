"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CaseStudy } from "@/lib/case-studies";
import { pixelLock, type PixelLock } from "@/lib/client/pixel-lock";
import { prefersReducedMotion } from "@/lib/client/motion";
import PixelDigit from "../PixelDigit";
import { useCode } from "./useCode";

const CLOSE_MS = 260; // matches .code-sheet in work.css
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"];

/**
 * The code on a phone: a sheet with keys of its own. The system keyboard would cover
 * the card and resize the page; these keys are bigger and always in the same place.
 */
export default function CodeSheet({
  onOpened,
  onClosed,
}: {
  /** Called once the sheet is out of the way. */
  onOpened: (study: CaseStudy) => void;
  onClosed: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lockRef = useRef<PixelLock | null>(null);
  const [open, setOpen] = useState(false);

  const leave = useCallback((then: () => void) => {
    setOpen(false);
    setTimeout(then, prefersReducedMotion() ? 0 : CLOSE_MS);
  }, []);
  const opened = useCallback((study: CaseStudy) => leave(() => onOpened(study)), [leave, onOpened]);
  const { code, problem, accepted, type } = useCode(lockRef, opened);

  useEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    void dialog.offsetWidth; // start from below
    setOpen(true);
    const lock = pixelLock(canvasRef.current!, 41, 13);
    lockRef.current = lock;
    const timer = setTimeout(() => lock.open(true), 260); // seen as a lock first
    return () => {
      clearTimeout(timer);
      lock.destroy();
      dialog.close();
    };
  }, []);

  const press = (key: string) => void type(key === "back" ? code.slice(0, -1) : code + key);

  return createPortal(
    <dialog
      ref={dialogRef}
      className="code-sheet"
      data-open={open ? "true" : undefined}
      aria-label="Enter the 6-digit code"
      onCancel={(event) => {
        event.preventDefault(); // Android's back leaves with the same motion
        leave(onClosed);
      }}
      onKeyDown={(event) => {
        if (/^\d$/.test(event.key)) press(event.key);
        else if (event.key === "Backspace") press("back");
      }}
    >
      <div className="code-shade" onClick={() => leave(onClosed)} />
      <div className="code-panel">
        <div className="code-bar">
          <span>Private case study</span>
          <button type="button" onClick={() => leave(onClosed)} aria-label="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M5 5 19 19M19 5 5 19" />
            </svg>
          </button>
        </div>
        <div className="code-entry">
          <canvas ref={canvasRef} aria-hidden />
          <p className="case-note" role="status" data-verdict={problem ? "wrong" : accepted ? "right" : undefined}>
            {problem || (accepted ? "Unlocked" : "Enter the 6-digit code")}
          </p>
          <p className="visually-hidden" aria-live="polite">{code ? `${code.length} of 6 digits` : ""}</p>
        </div>
        <div className="code-keys">
          {KEYS.map((key) =>
            key ? (
              <button key={key} type="button" onClick={() => press(key)} aria-label={key === "back" ? "Delete" : key}>
                {key === "back" ? (
                  <svg className="code-back" viewBox="0 0 7 5" shapeRendering="crispEdges" fill="currentColor" aria-hidden>
                    <path d="M2 0h1v1h-1zM1 1h1v1h-1zM0 2h7v1h-7zM1 3h1v1h-1zM2 4h1v1h-1z" />
                  </svg>
                ) : (
                  <PixelDigit digit={Number(key)} />
                )}
              </button>
            ) : (
              <span key="gap" />
            ),
          )}
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
