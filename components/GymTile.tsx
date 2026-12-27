"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { AuraSound } from "@/lib/client/aura-sound";
import { AURA_HEIGHT, AURA_SHADER, AURA_WIDTH, BOLTS, BOLT_POINTS, strike } from "@/lib/client/aura-shader";
import { createQuad, type Quad } from "@/lib/client/gl";
import { approach, fitCanvas, loop, onTileReveal, prefersReducedMotion } from "@/lib/client/motion";

const RISE_AFTER = 5000; // of charging, until the hair starts to turn
const CUTS = [0, 130, 420, 550, 860]; // ms: gold, back, gold, back, and gold to stay
const TAP_HOLD = 9500; // a tap has no hover to end it, so it lasts long enough to see it all

export default function GymTile({ sizes }: { sizes: string }) {
  const tileRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const tile = tileRef.current!;
    const canvas = canvasRef.current!;
    let quad: Quad | null = null;
    let preparing = false;
    let disposed = false;
    // Compiled in the background once the intro is over, or on the first hover.
    const prepare = () => {
      if (preparing) return;
      preparing = true;
      void createQuad(canvas, AURA_SHADER).then((ready) => {
        if (disposed) return;
        quad = ready;
        if (charging) {
          burst = 1;
          ignite();
        }
      });
    };
    let warmUp: ReturnType<typeof setTimeout>;
    const cancelReveal = onTileReveal(canvas, () => {
      warmUp = setTimeout(prepare, 1800);
    });
    const sound = new AuraSound();
    const reduced = prefersReducedMotion();
    let stop: (() => void) | null = null;
    let charging = false;
    let power = 0;
    let flow = 0;
    let presence = 0; // no aura at all until someone charges it
    let timer: ReturnType<typeof setTimeout>;
    let turning: ReturnType<typeof setTimeout>[] = []; // the steps into the second form

    let burst = 0; // flash as it catches
    const boltPoints = new Float32Array(BOLTS * BOLT_POINTS * 2);
    const boltLife = new Float32Array(BOLTS);
    const boltWait = Float32Array.from({ length: BOLTS }, (_, i) => 250 + i * 170);

    const render = (_: number, delta: number) => {
      presence = approach(presence, charging ? 1 : 0, delta, charging ? 50 : 170);
      power = approach(power, charging ? 1 : 0, delta, charging ? 150 : 230);
      burst = approach(burst, 0, delta, 210);
      flow += (delta / 1000) * (1.25 + burst * 1.5);
      if (!charging && presence < 0.01) {
        presence = power = 0;
        canvas.style.opacity = "0";
        stop?.();
        stop = null;
        return;
      }
      for (let i = 0; i < BOLTS; i++) {
        boltLife[i] = Math.max(0, boltLife[i] - delta / 170);
        boltWait[i] -= delta;
        if (charging && boltWait[i] <= 0) {
          strike(boltPoints, i);
          boltLife[i] = 1;
          // Usually a pause, sometimes an instant re-strike.
          boltWait[i] = Math.random() < 0.35 ? 70 : 280 + Math.random() * 620;
        }
      }
      const { width, height } = fitCanvas(canvas, 1.5);
      const unitsHigh = (canvas.clientHeight / canvas.clientWidth) * AURA_WIDTH;
      quad!.set("size", AURA_WIDTH, unitsHigh);
      quad!.set("drop", Math.max(0, AURA_HEIGHT - unitsHigh));
      quad!.set("flow", flow);
      quad!.set("power", power);
      quad!.set("burst", burst);
      quad!.points("bolt", boltPoints);
      quad!.set("boltLife", boltLife[0] ** 0.6, boltLife[1] ** 0.6, boltLife[2] ** 0.6);
      quad!.draw(width, height);
      canvas.style.opacity = presence.toFixed(3);
    };
    const ignite = () => {
      if (!quad) {
        if (charging) prepare();
        return;
      }
      if (reduced) {
        // One still frame that simply fades in and out.
        presence = power = charging ? 1 : 0;
        flow = 4.2;
        if (charging) render(1000, 0);
        else canvas.style.opacity = "0";
        return;
      }
      stop ??= loop(render);
    };
    /** Two failed tries, then he breaks through. The flash of the aura covers each cut. */
    const transform = () => {
      const turn = (gold: boolean, force: number) => {
        if (gold) tile.dataset.form = "super";
        else delete tile.dataset.form;
        burst = Math.max(burst, force);
      };
      if (reduced) return turn(true, 0);
      turning = CUTS.map((at, i) => setTimeout(() => {
        const last = i === CUTS.length - 1;
        turn(i % 2 === 0, last ? 1.5 : i % 2 ? 0 : 0.7);
        if (!last) return;
        boltWait.fill(0); // and lightning, all of it at once
        tile.animate(
          { translate: ["0 0", "-4px 2px", "3px -3px", "-2px 2px", "1px -1px", "0 0"] },
          { duration: 380, easing: "linear" },
        );
      }, at));
    };
    const settle = () => {
      turning.forEach(clearTimeout);
      turning = [];
      delete tile.dataset.form;
    };
    sound.preload();

    // Always try: browsers let it straight through for returning visitors and for
    // sites with sound allowed. Otherwise the first click, tap or key anywhere on
    // the page unlocks it, and it joins in at once if the aura is still up.
    const gestures = ["pointerup", "click", "keydown", "touchend"] as const;
    const play = async () => {
      const audible = await sound.start();
      if (audible) disarm();
      if (charging) tile.dataset.sound = audible ? "on" : "blocked";
    };
    sound.onAvailable = () => {
      if (charging && tile.dataset.sound !== "on") void play();
    };
    const unlock = () => {
      if (charging) void play();
      else void sound.unlock().then((ok) => ok && disarm());
    };
    const disarm = () => gestures.forEach((type) => window.removeEventListener(type, unlock, true));
    gestures.forEach((type) => window.addEventListener(type, unlock, true));

    const charge = () => {
      clearTimeout(timer);
      if (!charging) {
        burst = 1;
        turning = [setTimeout(transform, RISE_AFTER)];
      }
      charging = true;
      tile.dataset.charging = "true";
      ignite();
    };
    const release = () => {
      clearTimeout(timer);
      charging = false;
      settle();
      delete tile.dataset.charging;
      delete tile.dataset.sound;
      sound.stop();
      ignite();
    };

    const enter = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      charge();
      void play();
    };
    const leave = (event: PointerEvent) => {
      if (event.pointerType === "mouse") release();
    };
    let lastPointer = "";
    const down = (event: PointerEvent) => {
      lastPointer = event.pointerType;
    };
    // The mouse charges by hovering; taps and the keyboard get a timed burst.
    const click = (event: MouseEvent) => {
      const mouse = event.detail > 0 && lastPointer === "mouse";
      if (mouse) return;
      if (charging) return release();
      charge();
      void play();
      timer = setTimeout(release, TAP_HOLD);
    };
    const hidden = () => document.hidden && release();

    tile.addEventListener("pointerenter", enter);
    tile.addEventListener("pointerleave", leave);
    tile.addEventListener("pointerdown", down);
    tile.addEventListener("click", click);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      disposed = true;
      cancelReveal();
      clearTimeout(warmUp);
      stop?.();
      clearTimeout(timer);
      settle();
      disarm();
      sound.dispose();
      tile.removeEventListener("pointerenter", enter);
      tile.removeEventListener("pointerleave", leave);
      tile.removeEventListener("pointerdown", down);
      tile.removeEventListener("click", click);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);

  return (
    <button ref={tileRef} type="button" className="tile gym" aria-label="Rachit in the gym: charge up the aura (plays sound)">
      <span className="gym-clip">
        <span className="gym-art gym-room">
          <Image src="/assets/gym-bg.png" alt="" fill sizes={sizes} quality={90} loading="eager" />
        </span>
        {/* The gym without him, wherever the second form does not cover the first. */}
        <span className="gym-art gym-room gym-second">
          <Image src="/assets/gym-behind.webp" alt="" fill sizes={sizes} loading="lazy" />
        </span>
      </span>
      <canvas ref={canvasRef} className="gym-aura" aria-hidden />
      <span className="gym-clip">
        <span className="gym-art gym-body">
          <Image src="/assets/gym-cutout.png" alt="" fill sizes={sizes} quality={90} loading="eager" />
        </span>
        <span className="gym-art gym-body gym-second">
          <Image src="/assets/gym-super-form.webp" alt="" fill sizes={sizes} quality={90} loading="lazy" />
        </span>
      </span>
    </button>
  );
}
