"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CaseStudy } from "@/lib/case-studies";
import { pixelLock, type PixelLock } from "@/lib/client/pixel-lock";
import CodeSheet from "./CodeSheet";
import { useCode } from "./useCode";

const PICTURE = "/assets/work/cases/locked.png"; // 49 × 31 pixels, all there is to see
const SHEET = "(pointer: coarse), (max-width: 640px)";
const LOOK_MS = 350; // at the uncovered card, before it opens

/**
 * The card of the private case study. With a mouse the code is typed on the card
 * itself; on a phone a sheet comes up for it. The slides come from the server, and
 * only once it has accepted the code.
 */
export default function LockedCase({
  study,
  onOpened,
  onRead,
}: {
  /** Null until it has been unlocked. */
  study: CaseStudy | null;
  onOpened: (study: CaseStudy) => void;
  onRead: (study: CaseStudy, card: HTMLElement) => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lockRef = useRef<PixelLock | null>(null);
  const [asking, setAsking] = useState<"card" | "sheet" | null>(null);
  const [found, setFound] = useState(study);
  const [bare, setBare] = useState(Boolean(study)); // nothing left of the lock

  useEffect(() => {
    if (bare) return;
    let gone = false;
    const picture = new Image();
    picture.src = PICTURE;
    picture.decode().then(
      () => {
        if (!gone) lockRef.current = pixelLock(canvasRef.current!, 49, 31, picture);
      },
      () => {},
    );
    return () => {
      gone = true;
      lockRef.current?.destroy();
      lockRef.current = null;
    };
  }, [bare]);

  const opened = useCallback(
    async (study: CaseStudy) => {
      setAsking(null);
      setFound(study);
      const cover = new Image();
      cover.src = study.slides[0].src;
      await cover.decode().catch(() => {});
      await lockRef.current?.dissolve();
      if (!cardRef.current) return onOpened(study); // they left meanwhile
      setBare(true);
      onOpened(study);
      setTimeout(() => cardRef.current?.isConnected && onRead(study, cardRef.current), LOOK_MS);
    },
    [onOpened, onRead],
  );
  const { code, problem, accepted, type, reset, busy } = useCode(lockRef, opened);

  const shut = (refocus: boolean) => {
    if (busy.current) return;
    setAsking(null);
    reset();
    lockRef.current?.open(false);
    if (refocus) buttonRef.current?.focus();
  };

  return (
    <div ref={cardRef} className="card design design-slides case-locked" data-bare={found ? "true" : undefined}>
      <button
        ref={buttonRef}
        type="button"
        className="case-face"
        aria-label={found ? `Read the ${found.name} case study` : "Private case study. Enter a code to open it"}
        aria-haspopup="dialog"
        tabIndex={asking === "card" ? -1 : undefined}
        onClick={() => {
          if (bare && found) return onRead(found, cardRef.current!);
          if (asking || found) return;
          if (window.matchMedia(SHEET).matches) return setAsking("sheet");
          setAsking("card");
          lockRef.current?.open(true);
        }}
      >
        {found && <img src={found.slides[0].src} alt="" draggable={false} />}
        {!bare && <canvas ref={canvasRef} aria-hidden />}
      </button>
      {asking === "card" && (
        <input
          className="case-input"
          autoFocus
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-label="6-digit code"
          aria-describedby="case-note"
          value={code}
          onChange={(event) => void type(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            shut(true);
          }}
          onBlur={() => shut(false)}
        />
      )}
      {!found && (
        <p id="case-note" className="case-note" role="status" data-verdict={problem ? "wrong" : accepted ? "right" : undefined}>
          {problem || (accepted ? "Unlocked" : asking === "card" ? "Enter the 6-digit code" : "Private. Unlock with a code")}
        </p>
      )}
      {asking === "sheet" && <CodeSheet onOpened={opened} onClosed={() => setAsking(null)} />}
    </div>
  );
}
