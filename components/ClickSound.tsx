"use client";

import { useEffect } from "react";
import { onSoundChange, soundOn, soundOutput } from "@/lib/client/sound";

const FILE = "/sounds/pop.wav"; // credits: public/sounds/CREDITS.md
const VOLUME = 0.6;
const VARY = 0.05; // never quite the same twice, like the real thing
const TAP_SLOP = 10; // px a finger may drift before it is a scroll, not a tap

/** A small pop on every click, tap and keyboard press of a link or button. */
export default function ClickSound() {
  useEffect(() => {
    let disposed = false;
    let level: GainNode | undefined;

    // Decoded ahead of time. Only making sound needs the visitor to click first.
    const pop = fetch(FILE)
      .then((response) => response.arrayBuffer())
      .then((data) => new OfflineAudioContext(1, 1, 44100).decodeAudioData(data))
      .catch(() => null);

    const play = async () => {
      if (!soundOn() || !("AudioContext" in window)) return;
      const { context, output } = soundOutput();
      const asked = performance.now();
      if (context.state !== "running") await context.resume().catch(() => {});
      const buffer = await pop;
      // Better silent than late.
      if (!buffer || disposed || context.state !== "running" || performance.now() - asked > 400) return;
      if (!level) {
        level = context.createGain();
        level.gain.value = VOLUME;
        level.connect(output);
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = 1 + (Math.random() * 2 - 1) * VARY;
      source.connect(level);
      source.start();
    };

    // The sound switch answers for itself: a pop when it turns on, silence when off.
    const isSwitch = (event: Event) => Boolean((event.target as Element).closest?.("[data-sound-switch]"));
    const offChange = onSoundChange(() => document.hasFocus() && void play());

    let finger: { id: number; x: number; y: number } | null = null;
    // A mouse sounds as it goes down, the way a real button does. A finger may be
    // starting to scroll, so it only counts once it lifts off in the same place.
    const down = (event: PointerEvent) => {
      if (isSwitch(event)) return;
      if (event.pointerType !== "mouse") {
        finger = event.isPrimary ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
      } else if (event.button === 0) {
        void play();
      }
    };
    const up = (event: PointerEvent) => {
      if (!finger || event.pointerId !== finger.id) return;
      if (Math.hypot(event.clientX - finger.x, event.clientY - finger.y) < TAP_SLOP) void play();
      finger = null;
    };
    const cancel = () => {
      finger = null;
    };
    const click = (event: MouseEvent) => {
      if (event.detail === 0 && event.isTrusted && !isSwitch(event)) void play(); // from the keyboard
    };

    // On the way down, so nothing in the page can swallow it.
    const options = { capture: true, passive: true };
    window.addEventListener("pointerdown", down, options);
    window.addEventListener("pointerup", up, options);
    window.addEventListener("pointercancel", cancel, options);
    window.addEventListener("click", click, options);
    return () => {
      disposed = true;
      offChange();
      level?.disconnect();
      window.removeEventListener("pointerdown", down, options);
      window.removeEventListener("pointerup", up, options);
      window.removeEventListener("pointercancel", cancel, options);
      window.removeEventListener("click", click, options);
    };
  }, []);

  return null;
}
