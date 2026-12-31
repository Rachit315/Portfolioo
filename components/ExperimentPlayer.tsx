"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { loop, prefersReducedMotion } from "@/lib/client/motion";
import { onSoundChange, setSound, soundOn } from "@/lib/client/sound";
import { EXPERIMENTS, files } from "@/lib/experiments";

const OPEN_MS = 520; // both match .viewer in work.css
const CLOSE_MS = 400;
const SKIP = 5; // seconds, for the arrow keys
const IDLE_MS = 2200; // before the controls leave a full screen

const clock = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

/** Holds a frame of a video, so there is always a picture while the next one loads. */
function hold(canvas: HTMLCanvasElement, video: HTMLVideoElement) {
  canvas.style.opacity = "1";
  const context = canvas.getContext("2d")!;
  if (video.readyState >= 2) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    context.drawImage(video, 0, 0);
    return;
  }
  // Never played: its poster is what the card is showing.
  const poster = new Image();
  poster.onload = () => {
    canvas.width = poster.naturalWidth;
    canvas.height = poster.naturalHeight;
    context.drawImage(poster, 0, 0);
  };
  poster.src = video.poster;
}

/**
 * A card grown into a player. It carries on from the moment the card had reached,
 * and hands its own moment back on the way out. Sound follows the site's switch.
 */
export default function ExperimentPlayer({
  index: first,
  cards,
  onClosed,
}: {
  index: number;
  cards: HTMLElement[];
  /** Must keep its identity, or the back listener is swapped while it is needed. */
  onClosed: () => void;
}) {
  const [index, setIndex] = useState(first);
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [large, setLarge] = useState(false);
  const [idle, setIdle] = useState(false);
  const sound = useSyncExternalStore(onSoundChange, soundOn, () => true);
  const { title, id, zoom = 1, paper } = EXPERIMENTS[index];
  const card = cards[index];

  const dialogRef = useRef<HTMLDialogElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stillRef = useRef<HTMLCanvasElement>(null);
  const seekRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const wants = useRef(true); // to be playing, whatever scrubbing does meanwhile
  const scrubbing = useRef(false);
  const closing = useRef(false);
  const inHistory = useRef(false);

  /** Where the frame must be for its picture to lie exactly on the card's. */
  const aim = useCallback(() => {
    const frame = frameRef.current!;
    const box = card.getBoundingClientRect();
    const panel = card.closest(".experiments-panel")!.getBoundingClientRect();
    const [width, height] = [frame.offsetWidth, frame.offsetHeight];
    const scale = (paper ? Math.min : Math.max)(box.width / width, box.height / height) * zoom;
    const left = box.left + (box.width - width * scale) / 2;
    const top = box.top + (box.height - height * scale) / 2;
    const cut = [
      Math.max(box.top, panel.top) - top,
      left + width * scale - box.right,
      top + height * scale - Math.min(box.bottom, panel.bottom),
      box.left - left,
    ];
    frame.style.setProperty("--card", `translate(${left - frame.offsetLeft}px, ${top - frame.offsetTop}px) scale(${scale})`);
    frame.style.setProperty("--card-clip", `inset(${cut.map((v) => `${v / scale}px`).join(" ")})`);
  }, [card, zoom, paper]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    if (inHistory.current) {
      inHistory.current = false;
      history.back();
    }
    const video = videoRef.current!;
    video.pause();
    if (video.readyState >= 1) card.querySelector("video")!.currentTime = video.currentTime;
    aim();
    setOpen(false);
    setTimeout(onClosed, prefersReducedMotion() ? 160 : CLOSE_MS);
  }, [aim, card, onClosed]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    if (!dialog.open) dialog.showModal();
    aim();
    void dialog.offsetWidth; // start from the card
    setOpen(true);
    return () => dialog.close();
    // Only once: stepping to another recording keeps the dialog as it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Take over from the card: its picture first, then the full recording from there.
  useLayoutEffect(() => {
    const video = videoRef.current!;
    const still = stillRef.current!;
    const small = card.querySelector("video")!;
    hold(still, small);
    card.style.visibility = "hidden"; // it is the frame now
    let stale = false;
    const from = small.currentTime;
    const begin = () => {
      if (from) video.currentTime = from;
    };
    if (video.readyState >= 1) begin();
    else video.addEventListener("loadedmetadata", begin, { once: true });
    const reveal = () => {
      if (stale) return;
      if (video.seeking || video.readyState < 2) return void setTimeout(reveal, 30);
      still.style.opacity = "0";
    };
    // Browsers may refuse sound without a recent click; the picture still plays.
    wants.current = true;
    video.muted = !soundOn();
    video.play().catch(() => {
      if (stale || video.muted) return;
      video.muted = true;
      video.play().catch(() => {});
    });
    const timer = setTimeout(reveal, prefersReducedMotion() ? 0 : 240);
    return () => {
      stale = true;
      clearTimeout(timer);
      video.removeEventListener("loadedmetadata", begin);
      card.style.visibility = "";
    };
  }, [card, id]);

  useEffect(() => {
    videoRef.current!.muted = !sound;
  }, [sound, id]);

  // The phone's back gesture closes the player, not the page.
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

  // The bar follows the video every frame, without React in between.
  useEffect(() => {
    const seek = seekRef.current!;
    let shown = "";
    return loop(() => {
      const video = videoRef.current; // a new one after every step
      if (!video) return;
      const length = video.duration || 0;
      const now = scrubbing.current ? Number(seek.value) * length : video.currentTime;
      if (!scrubbing.current) seek.value = String(length ? now / length : 0);
      seek.style.setProperty("--done", String(length ? now / length : 0));
      const text = `${clock(now)} / ${clock(length)}`;
      if (text === shown) return;
      shown = text;
      timeRef.current!.textContent = text;
      seek.setAttribute("aria-valuetext", text);
    });
  }, []);

  useEffect(() => {
    const change = () => setLarge(document.fullscreenElement === playerRef.current);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);

  // Over a full screen the controls leave when nothing has happened for a while.
  useEffect(() => {
    if (!large) return;
    let timer: ReturnType<typeof setTimeout>;
    const stir = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), IDLE_MS);
    };
    stir();
    const events = ["pointermove", "pointerdown", "keydown"] as const;
    events.forEach((type) => window.addEventListener(type, stir, { passive: true }));
    return () => {
      clearTimeout(timer);
      setIdle(false);
      events.forEach((type) => window.removeEventListener(type, stir));
    };
  }, [large]);

  const toggle = () => {
    const video = videoRef.current!;
    wants.current = video.paused;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  };
  const skip = (by: number) => {
    const video = videoRef.current!;
    const length = video.duration || 0;
    video.currentTime = Math.min(length, Math.max(0, video.currentTime + by));
  };
  const enlarge = () => {
    if (document.fullscreenElement) return void document.exitFullscreen();
    const player = playerRef.current!;
    if (player.requestFullscreen) void player.requestFullscreen().catch(() => {});
    // iPhones only let the video itself fill the screen.
    else (videoRef.current as HTMLVideoElement & { webkitEnterFullscreen?: () => void }).webkitEnterFullscreen?.();
  };

  /** Dragging along the bar shows each moment as it is passed, then plays on. */
  const scrub = () => {
    const video = videoRef.current!;
    if (!scrubbing.current) {
      scrubbing.current = true;
      video.pause();
    }
    if (!video.seeking) video.currentTime = Number(seekRef.current!.value) * (video.duration || 0);
  };
  const settle = () => {
    if (!scrubbing.current) return;
    const video = videoRef.current!;
    video.currentTime = Number(seekRef.current!.value) * (video.duration || 0);
    scrubbing.current = false;
    if (wants.current) video.play().catch(() => {});
  };

  /** The next one comes in from the side it was asked for, as this one leaves. */
  const step = (by: 1 | -1) => {
    if (closing.current) return;
    const frame = frameRef.current!;
    const slide = !prefersReducedMotion();
    const video = videoRef.current!;
    playerRef.current!.querySelectorAll(".viewer-leaving").forEach((old) => old.remove());
    const leaving = document.createElement("canvas");
    leaving.className = "viewer-frame viewer-leaving";
    hold(leaving, video);
    frame.before(leaving);
    if (video.readyState >= 1) card.querySelector("video")!.currentTime = video.currentTime;
    flushSync(() => setIndex((now) => (now + by + EXPERIMENTS.length) % EXPERIMENTS.length));
    const far = frame.offsetWidth * 0.5;
    leaving.animate(
      [{ opacity: 1, transform: "none" }, { opacity: 0, transform: slide ? `translateX(${-by * far}px) scale(0.94)` : "none" }],
      { duration: 340, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "forwards" },
    ).finished.then(() => leaving.remove(), () => leaving.remove());
    frame.getAnimations().filter((move) => move.id === "step").forEach((move) => move.cancel());
    frame.animate(
      [{ opacity: 0, transform: slide ? `translateX(${by * far}px) scale(0.94)` : "none" }, { opacity: 1, transform: "none" }],
      { id: "step", duration: 440, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
    );
    // Closing should land on a card that is in view.
    cards[(index + by + cards.length) % cards.length].scrollIntoView({ block: "nearest", behavior: "instant" });
  };

  return (
    <dialog
      ref={dialogRef}
      className="viewer player-viewer"
      data-open={open ? "true" : undefined}
      data-large={large ? "true" : undefined}
      data-idle={large && idle && playing ? "true" : undefined}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault(); // Escape: leave the same way as every other close
        close();
      }}
      onClick={(event) => {
        if (!(event.target as Element).closest(".viewer-frame, .player-bar, .viewer-step")) close();
      }}
      onKeyDown={(event) => {
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        const onControl = (event.target as Element).closest("button, input");
        if (event.key === "ArrowRight") skip(SKIP);
        else if (event.key === "ArrowLeft") skip(-SKIP);
        else if (event.key === "k" || (event.key === " " && !onControl?.matches("button"))) toggle();
        else if (event.key === "m") setSound(!sound);
        else if (event.key === "f") enlarge();
        else return;
        event.preventDefault();
      }}
    >
      <div className="viewer-shade" />
      <div ref={playerRef} className="player">
        <div ref={frameRef} className="viewer-frame" onClick={toggle}>
          <video
            key={id}
            ref={videoRef}
            src={files(id).full}
            loop
            playsInline
            preload="auto"
            onPlay={() => setPlaying(true)}
            onPause={() => scrubbing.current || setPlaying(false)}
          />
          <canvas ref={stillRef} aria-hidden />
        </div>
        <div className="player-bar">
          <button type="button" aria-label={playing ? "Pause" : "Play"} onClick={toggle}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d={playing ? "M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" : "M8 5.5v13l10.5-6.5z"} />
            </svg>
          </button>
          <span className="player-title">{title}</span>
          <input
            ref={seekRef}
            type="range"
            min={0}
            max={1}
            step="any"
            defaultValue={0}
            aria-label="Position"
            onInput={scrub}
            onPointerUp={settle}
            onPointerCancel={settle}
            onKeyUp={settle}
            onBlur={settle}
          />
          <span ref={timeRef} className="player-time">0:00 / 0:00</span>
          {/* The site's own sound switch, so every page agrees with it. */}
          <button
            type="button"
            data-sound-switch
            aria-label={sound ? "Mute" : "Unmute"}
            onClick={() => setSound(!sound)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
              <path d="M3.5 9.4v5.2h3.4l4.8 4.1V5.3L6.9 9.4H3.5Z" fill="currentColor" strokeLinejoin="round" />
              <path d={sound ? "M15 9.2a4 4 0 0 1 0 5.6M17.7 6.5a7.8 7.8 0 0 1 0 11" : "m15.4 9.4 5.2 5.2m0-5.2-5.2 5.2"} />
            </svg>
          </button>
          <button type="button" aria-label={large ? "Leave full screen" : "Full screen"} onClick={enlarge}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d={large ? "M9.5 4v5.5H4M14.5 4v5.5H20M9.5 20v-5.5H4M14.5 20v-5.5H20" : "M4 9.5V4h5.5M20 9.5V4h-5.5M4 14.5V20h5.5M20 14.5V20h-5.5"} />
            </svg>
          </button>
        </div>
        {([-1, 1] as const).map((by) => (
          <button
            key={by}
            type="button"
            className={by < 0 ? "viewer-step viewer-previous" : "viewer-step viewer-next"}
            aria-label={by < 0 ? "Previous experiment" : "Next experiment"}
            onClick={() => step(by)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d={by < 0 ? "M20 12H5m6-7-7 7 7 7" : "M4 12h15m-6-7 7 7-7 7"} />
            </svg>
          </button>
        ))}
      </div>
      <button type="button" className="viewer-close" onClick={close}>
        Close
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
          <path d="m3 3 10 10M13 3 3 13" />
        </svg>
      </button>
    </dialog>
  );
}
