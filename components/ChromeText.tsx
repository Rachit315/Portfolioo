"use client";

import { useEffect, useState } from "react";
import { ShaderEffect, type Shader } from "@figma/expressive-components";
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

  useEffect(() => {
    if (!("gpu" in navigator)) return;
    let cancelled = false;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const build = () => {
      if (cancelled) return;
      const animated = !motion.matches;
      let started = false;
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
              const show = () => !cancelled && setLive(true);
              device.queue.onSubmittedWorkDone().then(show, show);
            }
          },
        },
      ]);
    };
    document.fonts.load('600 100px "Britti Sans"', text).then(build, build);
    motion.addEventListener("change", build);
    return () => {
      cancelled = true;
      motion.removeEventListener("change", build);
    };
  }, [text]);

  return (
    <span className="chrome-word" data-live={live}>
      {/* Plain white text until the metal is ready, and where WebGPU is missing. */}
      <span className="chrome-word-text">{text}</span>
      {shaders && (
        <span className="chrome-word-canvas" aria-hidden>
          <ShaderEffect shaders={shaders} />
        </span>
      )}
    </span>
  );
}
