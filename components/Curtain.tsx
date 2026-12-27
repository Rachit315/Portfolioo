"use client";

import { registerBlast, registerFlyer } from "@/lib/client/blast";
import { registerCurtain, registerLabel } from "@/lib/client/curtain";

/** What carries the visitor between pages. It outlasts the pages it covers. */
export default function Curtain() {
  return (
    <>
      <div ref={registerCurtain} className="curtain" aria-hidden />
      <div ref={registerLabel} className="curtain-label" aria-hidden />
      <canvas ref={registerBlast} className="blast" aria-hidden />
      {/* The word "Experiments" in flight, going from regular to semibold. */}
      <div ref={registerFlyer} className="flyer" aria-hidden>
        <span>Experiments</span>
        <span>Experiments</span>
      </div>
    </>
  );
}
