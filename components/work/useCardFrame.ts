import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "@/lib/client/motion";

const OPEN_MS = 520; // both match .viewer in work.css
const CLOSE_MS = 400;

/**
 * Opens a dialog out of a card, and closes it back into one. The frame always sits
 * at its final size and is only moved, scaled and clipped to look like the card, so
 * either direction can interrupt the other. The phone's back gesture closes it too.
 */
export function useCardFrame(card: HTMLElement, onClosed: () => void, onClosing: () => void) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const inHistory = useRef(false);
  const leave = useRef(onClosing);
  const [open, setOpen] = useState(false);
  const [landed, setLanded] = useState(false);

  useEffect(() => {
    leave.current = onClosing;
  });

  /** Where the frame must be to cover the card exactly, minus what its row cuts off. */
  const aim = useCallback(() => {
    const frame = frameRef.current!;
    const box = card.getBoundingClientRect();
    const rail = card.closest(".rail")!.getBoundingClientRect();
    const page = card.closest(".content")!.getBoundingClientRect();
    const scale = box.width / frame.offsetWidth;
    const top = Math.max(box.top, page.top) - box.top;
    const left = Math.max(box.left, rail.left) - box.left;
    const right = Math.min(box.right, rail.right) - box.left;
    const bottom = Math.min(box.bottom, page.bottom) - box.top;
    // The bottom can be negative: a square card shows more than a wide frame does.
    const cut = [
      top / scale,
      frame.offsetWidth - right / scale,
      frame.offsetHeight - bottom / scale,
      left / scale,
    ];
    frame.style.setProperty(
      "--card",
      `translate(${box.left - frame.offsetLeft}px, ${box.top - frame.offsetTop}px) scale(${scale})`,
    );
    frame.style.setProperty("--card-clip", `inset(${cut.map((v) => `${v}px`).join(" ")})`);
  }, [card]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    if (inHistory.current) {
      inHistory.current = false;
      history.back();
    }
    aim();
    leave.current();
    setOpen(false);
    setTimeout(onClosed, prefersReducedMotion() ? 160 : CLOSE_MS);
  }, [aim, onClosed]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    if (!dialog.open) dialog.showModal();
    aim();
    void dialog.offsetWidth; // start from the card
    setOpen(true);
    return () => dialog.close();
    // Only once: moving on to another card keeps the dialog as it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    card.style.visibility = "hidden"; // it is the frame now
    return () => {
      card.style.visibility = "";
    };
  }, [card]);

  useEffect(() => {
    const timer = setTimeout(() => setLanded(true), prefersReducedMotion() ? 0 : OPEN_MS + 30);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!inHistory.current) {
      history.pushState(null, "");
      inHistory.current = true;
    }
    const back = () => {
      inHistory.current = false;
      close();
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [close]);

  return { dialogRef, frameRef, open, landed, close };
}
