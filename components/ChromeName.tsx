"use client";

import { useEffect, useRef, useState } from "react";
import type { Shader } from "@figma/expressive-components";
import { acquireDevice } from "@figma/expressive-components/runtime";
import Metal, { retrying } from "./Metal";
import * as chrome from "@/lib/custom-effects/chromatic-metal";
import { DESIGN_PARAMS, LOOP_MS } from "@/lib/custom-effects/chrome-params";
import { createTextSource, measureLetters } from "@/lib/custom-effects/text-source";
import { isPhone, PHONE } from "@/lib/client/phone";
import { curtainArrived, homeReady, isReturning, showDoor } from "@/lib/client/curtain";
import { approach, loop, onScreen, prefersReducedMotion, whenSmooth } from "@/lib/client/motion";
import { loaderLeaving, partLoaded } from "@/lib/client/loader";
import { onWebWave } from "@/lib/client/web-wave";

const NAME = "RACHIT";
const CUTOUTS = 8; // per letter, in /public/assets/letters
/** Phones show them at an eighth of the size, so theirs are a fraction of the download. */
const cutout = (letter: string, n: number) => `/assets/letters/${letter}${n}${isPhone() ? "-s" : ""}.webp`;
const SWAP_MS = 170;
const TAP_HOLD_MS = 1300;
// On phones, with nothing to hover, the letters take turns by themselves.
const TURN_MS = 640; // from one letter to the next
const TURN_HOLD_MS = 900; // so each hands over to the next while still changing
const TURN_REST = 2; // turns of plain chrome after the last letter
const CLEAR_MS = 330; // the loading screen is lifting by then, and the name follows it up
const RISE_MS = 1000; // matches name-in in globals.css
const TRAIL_MS = 42; // each letter follows the one before it
const TRAIL = 0.13; // text heights
const GLEAM = 26; // how far the reflections travel while the name arrives
const DESIGN_WIDTH = 945;

type Live = {
  visible: Float32Array;
  lift: Float32Array;
  gleam: number;
  seen: boolean;
  pointer: { x: number; toX: number };
};

function createShaders(animated: boolean, live: Live, onFirstFrame: () => void): Shader[] {
  const { visible, lift, pointer } = live;
  const params: Record<string, unknown> = { ...DESIGN_PARAMS };
  let started = false;

  const text = createTextSource(NAME, visible, lift);

  // Scrolled away, neither pass has anything to draw.
  return [
    { ...text, render: (device, frame) => live.seen && text.render(device, frame), params: {} },
    {
      params,
      manifest: { ...chrome.manifest, isAnimated: animated },
      setup: chrome.setup,
      render(device, frame) {
        if (!frame.output || (started && !live.seen)) return;
        // Keep the bevel proportional to the lettering at every screen size.
        const cssWidth = frame.output.width / frame.renderScale;
        frame.params.blurStrength = DESIGN_PARAMS.blurStrength * (cssWidth / DESIGN_WIDTH);
        if (animated) {
          frame.params.evolution = ((frame.time % LOOP_MS) / LOOP_MS) * 100;
          // Reflections lean towards the cursor, as if it were the light source.
          pointer.x = approach(pointer.x, pointer.toX, frame.deltaTime, 180);
          frame.params.phase = pointer.x * 7 - live.gleam;
        }
        chrome.render(device, frame);
        if (!started) {
          started = true;
          // Submitting only queues the work. On a first visit the GPU then spends
          // most of a second building the shaders, so wait for the frame itself.
          device.queue.onSubmittedWorkDone().then(onFirstFrame, onFirstFrame);
        }
      },
    },
  ];
}

export default function ChromeName() {
  const [shaders, setShaders] = useState<Shader[] | null>(null);
  const [live, setLive] = useState(false);
  const [letters, setLetters] = useState<{ left: string; width: string }[]>([]);
  const stateRef = useRef<Live>({
    visible: new Float32Array(NAME.length).fill(1),
    lift: new Float32Array(NAME.length),
    gleam: 0,
    seen: true,
    pointer: { x: 0, toX: 0 },
  });
  const nameRef = useRef<HTMLHeadingElement>(null);
  const retryRef = useRef<ReturnType<typeof retrying> | null>(null);
  const castRef = useRef(0); // which metal is on now, so word from a broken one is ignored

  useEffect(() => {
    let cancelled = false;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const collage = nameRef.current!.closest<HTMLElement>(".collage")!;
    // The intro waits for the metal, but never for long.
    // Back from Work: skip the intro, and offer the button to shrink into at once.
    const returningHome = isReturning();
    if (returningHome) {
      collage.dataset.intro = "skip";
      collage.dataset.ready = "true";
      showDoor();
      curtainArrived(collage.querySelector(".more-band") ?? "fade");
    }
    let stopRise = () => {};
    let begun = false;
    const begin = () => {
      if (cancelled || begun) return;
      begun = true;
      if (returningHome) return homeReady();
      partLoaded("name");
      void loaderLeaving().then(() => setTimeout(arrive, window.__loader && !motion.matches ? CLEAR_MS : 0));
    };
    const arrive = () => {
      if (cancelled || collage.dataset.ready) return;
      collage.dataset.ready = "true";
      if (motion.matches) return;
      const state = stateRef.current;
      const easeOut = (t: number) => 1 - (1 - t) ** 4;
      const startedAt = performance.now();
      const rise = (now: number) => {
        const age = now - startedAt;
        for (let i = 0; i < NAME.length; i++) {
          const t = Math.min(1, Math.max(0, (age - i * TRAIL_MS) / RISE_MS));
          state.lift[i] = TRAIL * (1 - easeOut(t));
        }
        const t = Math.min(1, age / (RISE_MS * 1.7));
        state.gleam = GLEAM * (1 - easeOut(t));
        if (t === 1) stopRise();
      };
      rise(startedAt);
      stopRise = loop(rise);
    };
    const patience = setTimeout(begin, 3500);
    const build = async () => {
      if (cancelled) return;
      setLetters(
        measureLetters(NAME, 280).map(({ x, width }) => ({
          left: `${(x / DESIGN_WIDTH) * 100}%`,
          width: `${(width / DESIGN_WIDTH) * 100}%`,
        })),
      );
      if (!("gpu" in navigator)) return begin();
      // Compiled before it is mounted. If this fails, the effect finds out for itself.
      await acquireDevice().then(chrome.prepare).catch(() => {});
      if (cancelled) return;
      const cast = ++castRef.current;
      setShaders(
        createShaders(!motion.matches, stateRef.current, () => {
          if (cast === castRef.current) setLive(true);
          whenSmooth(begin);
        }),
      );
    };
    document.fonts.load('600 280px "Britti Sans"', NAME).then(build, build);
    motion.addEventListener("change", build);
    const retry = (retryRef.current = retrying(() => void build()));

    const { pointer } = stateRef.current;
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      pointer.toX = (event.clientX / window.innerWidth) * 2 - 1;
    };
    // On a phone the page moving past the name turns its reflections instead.
    const scrolled = () => {
      pointer.toX = window.scrollY / window.innerHeight;
    };
    window.addEventListener("scroll", scrolled, { passive: true });
    const offScreen = onScreen(nameRef.current!, (seen) => (stateRef.current.seen = seen));
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      cancelled = true;
      clearTimeout(patience);
      stopRise();
      retry.stop();
      motion.removeEventListener("change", build);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("scroll", scrolled);
      offScreen();
    };
  }, []);

  // A wave through the web lifts each letter as it gets there.
  useEffect(() => {
    let stop: (() => void) | undefined;
    const { lift } = stateRef.current;
    const off = onWebWave((wave) => {
      const slots = [...nameRef.current!.querySelectorAll(".letter")];
      const at = slots.map((slot) => {
        const { left, top, width, height } = slot.getBoundingClientRect();
        return wave.delayTo(left + width / 2, top + height / 2);
      });
      let age = 0;
      stop?.();
      stop = loop((_, delta) => {
        age += delta;
        let busy = false;
        at.forEach((from, i) => {
          const t = (age - from) / 1000; // seconds since it was reached
          if (t < 0.9) busy = true;
          // A bob that dies away: up first, a little below, still.
          lift[i] = t > 0 && t < 0.9 ? -0.05 * Math.sin(t * 13) * Math.exp(-t * 5.2) * (1 - t / 0.9) : 0;
        });
        if (!busy) stop?.();
      });
    });
    return () => {
      off();
      stop?.();
      lift.fill(0);
    };
  }, []);

  // Hovering a letter melts its chrome and flicks through paper cut-outs.
  useEffect(() => {
    if (!letters.length) return;
    const { visible } = stateRef.current;
    const reduced = prefersReducedMotion();
    const slots = [...nameRef.current!.querySelectorAll<HTMLElement>(".letter")];
    const cleanup: (() => void)[] = [];
    const loads: ReturnType<typeof setTimeout>[] = [];

    const plain = nameRef.current!.querySelectorAll<HTMLElement>(".chrome-text span");
    const turns: { show: () => void; hide: () => void; ready: () => boolean }[] = [];

    slots.forEach((slot, index) => {
      const image = slot.querySelector("img")!;
      const char = NAME[index];
      const sheets = Array.from({ length: CUTOUTS }, (_, n) => {
        const sheet = new Image();
        const load = () => {
          sheet.src = cutout(char, n + 1);
        };
        // One of each straight away, the rest once the intro has played.
        if (n === 0) load();
        else loads.push(setTimeout(load, 2600 + n * 120));
        return sheet;
      });
      let order = Math.floor(Math.random() * sheets.length);
      let active = false;
      let sinceSwap = 0;
      let settle = false;
      let touched = false; // a finger is holding it, so its turn does not end it
      let stop: (() => void) | null = null;
      let timer: ReturnType<typeof setTimeout>;

      const swap = () => {
        for (let i = 0; i < sheets.length; i++) {
          order = (order + 1) % sheets.length;
          if (sheets[order].complete && sheets[order].naturalWidth) break;
        }
        image.src = sheets[order].src;
        const tilt = (order % 2 ? 1 : -1) * (2 + Math.random() * 6);
        image.style.transform = `translate(-50%, -50%) rotate(${reduced ? 0 : tilt}deg) scale(1.07)`;
        image.dataset.tilt = String(tilt);
        sinceSwap = 0;
        settle = false;
      };
      const frame = (_: number, delta: number) => {
        visible[index] = approach(visible[index], active ? 0 : 1, delta, active ? 40 : 110);
        if (active && !reduced) {
          sinceSwap += delta;
          // Each cut-out lands slightly big, then sits down: two drawings per swap.
          if (!settle && sinceSwap > SWAP_MS * 0.4) {
            settle = true;
            image.style.transform = `translate(-50%, -50%) rotate(${Number(image.dataset.tilt) * 0.6}deg) scale(1)`;
          }
          if (sinceSwap > SWAP_MS) swap();
        }
        const done = active ? reduced && visible[index] < 0.01 : visible[index] > 0.995;
        if (active && visible[index] < 0.01) visible[index] = 0;
        if (done) {
          visible[index] = active ? 0 : 1;
          stop?.();
          stop = null;
        }
      };
      const show = () => {
        clearTimeout(timer);
        if (active) return;
        active = true;
        slot.dataset.cutout = plain[index].dataset.cutout = "true";
        swap();
        stop ??= loop(frame);
      };
      const hide = () => {
        clearTimeout(timer);
        if (!active) return;
        active = false;
        delete slot.dataset.cutout;
        delete plain[index].dataset.cutout;
        stop ??= loop(frame);
      };
      const enter = (event: PointerEvent) => {
        touched = event.pointerType !== "mouse";
        show();
        if (event.pointerType !== "mouse") timer = setTimeout(() => ((touched = false), hide()), TAP_HOLD_MS);
      };
      const leave = (event: PointerEvent) => event.pointerType === "mouse" && hide();
      turns.push({
        show,
        hide: () => touched || hide(),
        ready: () => sheets.some((sheet) => sheet.complete && sheet.naturalWidth > 0),
      });
      slot.addEventListener("pointerenter", enter);
      slot.addEventListener("pointerleave", leave);
      cleanup.push(() => {
        clearTimeout(timer);
        stop?.();
        visible[index] = 1;
        slot.removeEventListener("pointerenter", enter);
        slot.removeEventListener("pointerleave", leave);
      });
    });

    const phone = window.matchMedia(PHONE);
    const collage = nameRef.current!.closest<HTMLElement>(".collage")!;
    const ends = new Set<ReturnType<typeof setTimeout>>();
    let turn = 0;
    let turnTimer: ReturnType<typeof setTimeout>;
    const takeTurn = () => {
      turnTimer = setTimeout(takeTurn, TURN_MS);
      // Nothing changes while the name is out of sight.
      if (!phone.matches || !stateRef.current.seen || document.hidden) return;
      const letter = turns[turn];
      turn = (turn + 1) % (turns.length + TURN_REST);
      if (!letter?.ready()) return;
      letter.show();
      const end = setTimeout(() => {
        ends.delete(end);
        letter.hide();
      }, TURN_HOLD_MS);
      ends.add(end);
    };
    // Once the name has risen into place.
    const waitForName = () => {
      const up = collage.dataset.ready;
      turnTimer = up ? setTimeout(takeTurn, RISE_MS + 250) : setTimeout(waitForName, 100);
    };
    if (!reduced) waitForName();

    return () => {
      clearTimeout(turnTimer);
      ends.forEach(clearTimeout);
      loads.forEach(clearTimeout);
      cleanup.forEach((fn) => fn());
    };
  }, [letters]);

  return (
    <h1 ref={nameRef} className="chrome" aria-label={NAME} data-live={live}>
      {/* Real text for assistive tech, and the visible fallback without WebGPU. */}
      <span className="chrome-text">
        {[...NAME].map((letter, i) => (
          <span key={i}>{letter}</span>
        ))}
      </span>
      {shaders && (
        <Metal
          className="chrome-canvas"
          shaders={shaders}
          onFail={() => {
            castRef.current++;
            setLive(false); // back to the plain letters
            setShaders(null);
            retryRef.current?.again();
          }}
        />
      )}
      {letters.map((box, i) => (
        <span key={i} className="letter" style={box} aria-hidden>
          <img src={cutout(NAME[i], 1)} alt="" />
        </span>
      ))}
    </h1>
  );
}
