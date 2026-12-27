"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import PixelSky from "./PixelSky";
import { blastOpen, prepareBlast } from "@/lib/client/blast";

/** The sky tile on Home. Clicking it blows the sky open into the Experiments page. */
export default function ExperimentsLink({ href }: { href: string }) {
  const router = useRouter();
  const tileRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    router.prefetch(href);
    // Once the intro has started, give it time to finish undisturbed.
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      const started = tileRef.current?.closest<HTMLElement>(".collage")?.dataset.ready;
      timer = started ? setTimeout(prepareBlast, 2800) : setTimeout(wait, 300);
    };
    wait();
    return () => clearTimeout(timer);
  }, [router, href]);

  return (
    <a
      ref={tileRef}
      className="tile sky"
      href={href}
      onPointerEnter={() => void prepareBlast()}
      onFocus={() => void prepareBlast()}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const tile = event.currentTarget;
        const box = tile.getBoundingClientRect();
        // From the keyboard there is no point to burst from but the middle.
        const point = event.detail
          ? { x: event.clientX, y: event.clientY }
          : { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        void blastOpen(() => router.push(href), tile, point);
      }}
    >
      <PixelSky />
      <span className="sky-label">
        Experiments<span className="arrow">→</span>
      </span>
    </a>
  );
}
