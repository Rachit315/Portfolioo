"use client";

import { useEffect, useRef } from "react";
import { LUCENT_CROP, LUCENT_FRAGMENT } from "./lucent-shader";
import { createQuad, type Quad } from "@/lib/client/gl";
import { fitCanvas, loop, prefersReducedMotion } from "@/lib/client/motion";
import type { Slug } from "@/lib/work";

/**
 * Orbital Ascent and Napping Meadow, rendered from their own code in
 * components/backgrounds into exact 12-second loops. Live, the first freezes
 * Windows for seconds while its shader compiles and the second needs seconds of
 * painting; as loops they are moving the moment the page opens.
 */
function LoopScene({ name, running }: { name: "ascent" | "meadow"; running: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current!;
    if (running && !prefersReducedMotion()) video.play().catch(() => {});
    else video.pause();
  }, [running]);
  return (
    <video
      ref={ref}
      src={`/videos/${name}.mp4`}
      poster={`/assets/work/${name}.webp`}
      muted
      loop
      playsInline
      preload="auto"
      tabIndex={-1}
    />
  );
}

/** Lucent runs live: it compiles in milliseconds and only draws what is visible. */
function LucentScene({ running }: { running: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const control = useRef<(on: boolean) => void>(() => {});
  const wanted = useRef(running);

  useEffect(() => {
    const canvas = ref.current!;
    let quad: Quad | null = null;
    let stop: (() => void) | null = null;
    let elapsed = 0;
    let cancelled = false;

    const draw = () => {
      const { width, height } = fitCanvas(canvas, 1.5);
      const artWidth = Math.max(height * LUCENT_CROP.widthPerHeight, width * 1.3);
      const artHeight = (artWidth * 9) / 16;
      quad!.set("size", artWidth, artHeight);
      quad!.set("origin", 0, artHeight - height - artHeight * LUCENT_CROP.top);
      quad!.set("phase", ((elapsed % 6000) * Math.PI) / 3000);
      quad!.draw(width, height);
    };
    const run = (on: boolean) => {
      wanted.current = on;
      if (!quad) return;
      if (on && !stop && !prefersReducedMotion()) {
        stop = loop((_, delta) => {
          elapsed += delta;
          draw();
        });
      } else if (!on) {
        stop?.();
        stop = null;
      }
    };
    control.current = run;

    void createQuad(canvas, LUCENT_FRAGMENT).then((ready) => {
      if (cancelled || !ready) return;
      quad = ready;
      draw();
      canvas.dataset.ready = "true";
      run(wanted.current);
    });
    const resized = new ResizeObserver(() => quad && draw());
    resized.observe(canvas);
    return () => {
      cancelled = true;
      stop?.();
      resized.disconnect();
    };
  }, []);

  useEffect(() => control.current(running), [running]);
  return (
    <>
      <img src="/assets/work/lucent.webp" alt="" />
      <canvas ref={ref} />
    </>
  );
}

export default function Scene({ slug, running }: { slug: Slug; running: boolean }) {
  return (
    <span className={`scene scene-${slug}`} aria-hidden>
      {slug === "builds" && <LoopScene name="ascent" running={running} />}
      {slug === "case-studies" && <LoopScene name="meadow" running={running} />}
      {slug === "designs" && <LucentScene running={running} />}
    </span>
  );
}
