"use client";

import { useEffect, useRef } from "react";
import { onScreen, prefersReducedMotion } from "@/lib/client/motion";
import { files, type Experiment } from "@/lib/experiments";

/** A recording playing quietly in its card, only while it can be seen. Opens the player. */
export default function ExperimentCard({
  experiment: { id, title, zoom = 1, paper },
  paused,
  onOpen,
}: {
  experiment: Experiment;
  /** While the player is open there is one video to play, not all of them. */
  paused: boolean;
  onOpen: (card: HTMLElement) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { preview, poster } = files(id);

  useEffect(() => {
    if (paused || prefersReducedMotion()) return; // the poster stands in
    const video = videoRef.current!;
    let near = false;
    const update = () => {
      if (near && !document.hidden) video.play().catch(() => {});
      else video.pause();
    };
    const off = onScreen(video, (seen) => {
      near = seen;
      update();
    }, 0.05);
    document.addEventListener("visibilitychange", update);
    return () => {
      off();
      document.removeEventListener("visibilitychange", update);
      video.pause();
    };
  }, [paused]);

  return (
    <button
      type="button"
      className="experiment"
      style={{ background: paper }}
      aria-label={`Play ${title}`}
      aria-haspopup="dialog"
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <video
        ref={videoRef}
        src={preview}
        poster={poster}
        muted
        loop
        playsInline
        preload="none"
        tabIndex={-1}
        aria-hidden
        style={{ scale: zoom, objectFit: paper ? "contain" : undefined }}
      />
      <span className="experiment-play" aria-hidden>
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d="M8 5.5v13l10.5-6.5z" />
        </svg>
      </span>
    </button>
  );
}
