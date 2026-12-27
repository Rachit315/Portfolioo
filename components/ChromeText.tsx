"use client";

import { useEffect, useRef, useState } from "react";
import type { Shader } from "@figma/expressive-components";
import Metal, { retrying } from "./Metal";
import * as chrome from "@/lib/custom-effects/chromatic-metal";
import { DESIGN_PARAMS, LOOP_MS } from "@/lib/custom-effects/chrome-params";
import { createTextSource } from "@/lib/custom-effects/text-source";

/** Lowercase needs a little more air than the all-caps name, or the metal fuses. */
const LETTERING = { weight: 600, tracking: -0.01, bleed: 0.12 }; // bleed matches .chrome-word-canvas
/** The name's bevel is 7.5px on 280px lettering, eased slightly for thinner strokes. */
const BEVEL = (DESIGN_PARAMS.blurStrength / 280) * 0.82;

/** A heading in the main name's metal. The real text sizes the box, so style it with font-size. */
export default function ChromeText({ children: text }: { children: string }) {
  const [shaders, setShaders] = useState<Shader[] | null>(null);
  const [live, setLive] = useState(false);
  const retryRef = useRef<ReturnType<typeof retrying> | null>(null);
  const castRef = useRef(0); // which metal is on now, so word from a broken one is ignored

  useEffect(() => {
    if (!("gpu" in navigator)) return;
    let cancelled = false;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const build = () => {
      if (cancelled) return;
      const animated = !motion.matches;
      let started = false;
      const cast = ++castRef.current;
      const all = (value: number) => new Float32Array(text.length).fill(value);
      setShaders([
        { ...createTextSource(text, all(1), all(0), LETTERING), params: {} },
        {
          params: { ...DESIGN_PARAMS },
          manifest: { ...chrome.manifest, isAnimated: animated },
          setup: chrome.setup,
          render(device, frame) {
            if (!frame.output) return;
            frame.params.blurStrength = BEVEL * (frame.output.height / frame.renderScale);
            if (animated) frame.params.evolution = ((frame.time % LOOP_MS) / LOOP_MS) * 100;
            chrome.render(device, frame);
            if (!started) {
              started = true;
              const show = () => !cancelled && cast === castRef.current && setLive(true);
              device.queue.onSubmittedWorkDone().then(show, show);
            }
          },
        },
      ]);
    };
    document.fonts.load('600 100px "Britti Sans"', text).then(build, build);
    motion.addEventListener("change", build);
    const retry = (retryRef.current = retrying(build));
    return () => {
      cancelled = true;
      retry.stop();
      motion.removeEventListener("change", build);
    };
  }, [text]);

  return (
    <span className="chrome-word" data-live={live}>
      {/* Plain white text until the metal is ready, and where WebGPU is missing. */}
      <span className="chrome-word-text">{text}</span>
      {shaders && (
        <Metal
          className="chrome-word-canvas"
          shaders={shaders}
          onFail={() => {
            castRef.current++;
            setLive(false); // back to the plain word
            setShaders(null);
            retryRef.current?.again();
          }}
        />
      )}
    </span>
  );
}
