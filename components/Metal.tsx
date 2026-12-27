"use client";

import { useEffect, useRef } from "react";
import "@/lib/client/resize-box"; // before the library is used
import { ShaderEffect, type Shader } from "@figma/expressive-components";
import Contained from "./Contained";

const RETRIES = 2;
const RETRY_MS = 600;

/**
 * The chrome, drawn over real text that takes its place when it cannot be. A phone may
 * take the graphics card away from a page in the background, so it is worth another try.
 */
export default function Metal({ shaders, className, onFail }: { shaders: Shader[]; className: string; onFail: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const failed = useRef(onFail);
  useEffect(() => {
    failed.current = onFail;
  });

  // The library reports a failure only by taking its canvas away.
  useEffect(() => {
    const holder = ref.current!;
    const observer = new MutationObserver(() => !holder.querySelector("canvas") && failed.current());
    observer.observe(holder, { childList: true });
    return () => observer.disconnect();
  }, []);

  return (
    <span ref={ref} className={className} aria-hidden>
      <Contained onFail={onFail}>
        <ShaderEffect shaders={shaders} />
      </Contained>
    </span>
  );
}

/** Asks for the metal again, a few times at most, once the page is being looked at. */
export function retrying(build: () => void) {
  let left = RETRIES;
  let timer: ReturnType<typeof setTimeout>;
  const visible = () => {
    if (document.hidden) return;
    document.removeEventListener("visibilitychange", visible);
    timer = setTimeout(build, RETRY_MS);
  };
  return {
    again() {
      if (left-- <= 0) return;
      document.addEventListener("visibilitychange", visible);
      visible();
    },
    stop() {
      left = 0;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
    },
  };
}
