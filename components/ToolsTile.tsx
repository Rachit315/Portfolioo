"use client";

import { useEffect, useRef } from "react";
import ProgressiveBlur from "./ProgressiveBlur";
import { PHONE, isPhone } from "@/lib/client/phone";
import { approach, loop, onTileReveal, prefersReducedMotion } from "@/lib/client/motion";
import { STRIP_ORDER, STRIP_TOOLS, TOOLS } from "@/lib/tools";

const ALL = [...TOOLS, ...STRIP_TOOLS];
const SECONDS_PER_ROW = 2.6;
const STRIP_PACE = 0.55; // as a sideways strip it covers twice the ground
const START_AFTER = 900; // the tile lands first, then its contents set off

/**
 * An endless belt of the tools I use. Two identical sets move down by exactly one
 * set and start over. Pointing at it lets it glide to a stop, and off again.
 */
export default function ToolsTile() {
  const tileRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const tile = tileRef.current!;
    const controller = new AbortController();
    const { signal } = controller;
    // Down, except on phones, where it is a strip running left to right.
    const course = () => [{ transform: isPhone() ? "translateX(-50%)" : "translateY(-50%)" }, { transform: "none" }];
    const belt = trackRef.current!.animate(
      course(),
      { duration: (TOOLS.length / 2) * SECONDS_PER_ROW * 1000, iterations: Infinity },
    );
    belt.pause();

    const pace = () => (isPhone() ? STRIP_PACE : 1);
    let speed = 0;
    let target = 0;
    let moving = false; // the tile has landed
    let held = false;
    let stopRamp: (() => void) | undefined;
    const steer = () => {
      target = moving && !held ? 1 : 0;
      if (speed === target || stopRamp) return;
      if (speed === 0) belt.play();
      stopRamp = loop((_, delta) => {
        if (belt.pending) return; // changing the rate mid-start can throw its clock off
        speed = approach(speed, target, delta, target ? 260 : 110);
        if (Math.abs(speed - target) < 0.015) {
          speed = target;
          stopRamp!();
          stopRamp = undefined;
        }
        belt.updatePlaybackRate(speed * pace());
      });
    };
    const hold = (value: boolean) => {
      if (held === value) return;
      held = value;
      steer();
    };

    const turn = () => {
      (belt.effect as KeyframeEffect).setKeyframes(course());
      belt.updatePlaybackRate(speed * pace());
    };
    window.matchMedia(PHONE).addEventListener("change", turn, { signal });
    let timer: ReturnType<typeof setTimeout>;
    const cancelReveal = onTileReveal(tile, () => {
      timer = setTimeout(() => {
        moving = true;
        steer();
      }, START_AFTER);
    });

    // By position rather than :hover, as the name's letters hang over this tile.
    const over = (event: PointerEvent) => {
      const { left, right, top, bottom } = tile.getBoundingClientRect();
      return event.clientX >= left && event.clientX < right && event.clientY >= top && event.clientY < bottom;
    };
    window.addEventListener("pointermove", (e) => e.pointerType === "mouse" && hold(over(e)), { signal, passive: true });
    document.documentElement.addEventListener("pointerleave", () => hold(false), { signal });
    // A finger holds it for as long as it is down.
    window.addEventListener("pointerdown", (e) => e.pointerType !== "mouse" && hold(over(e)), { signal, passive: true });
    for (const type of ["pointerup", "pointercancel"] as const) {
      window.addEventListener(type, (e) => e.pointerType !== "mouse" && hold(false), { signal });
    }

    return () => {
      cancelReveal();
      clearTimeout(timer);
      stopRamp?.();
      belt.cancel();
      controller.abort();
    };
  }, []);

  return (
    <div
      ref={tileRef}
      className="tile tools"
      role="img"
      aria-label={`Tools I use: ${[...new Set(ALL.map(({ name }) => name))].join(", ")}`}
    >
      <div ref={trackRef} className="tools-track">
        {[0, 1].map((set) => (
          <div key={set} className="tools-set">
            {ALL.map((tool, i) => (
              <div
                key={i}
                className={i < TOOLS.length ? "tool" : "tool strip-only"}
                style={{ "--strip": i < TOOLS.length ? STRIP_ORDER.indexOf(tool.name) : STRIP_ORDER.lastIndexOf(tool.name) } as React.CSSProperties}
              >
                <span className="tool-logo">
                  {"image" in tool ? (
                    <img src={tool.image} alt="" style={{ width: `${tool.size * 100}%` }} />
                  ) : (
                    <svg viewBox="0 0 24 24" fill={tool.color}>
                      <path d={tool.path} />
                    </svg>
                  )}
                </span>
                <span className="tool-name">{tool.name}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      {/* Top edge as a belt; both ends as a strip. */}
      <ProgressiveBlur shown />
      <ProgressiveBlur shown />
    </div>
  );
}
