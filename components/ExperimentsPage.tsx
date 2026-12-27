"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import ChromeText from "./ChromeText";
import ExperimentCard from "./ExperimentCard";
import ExperimentPlayer from "./ExperimentPlayer";
import PixelSky from "./PixelSky";
import ProgressiveBlur from "./ProgressiveBlur";
import { blastArrived, blastHome, prepareBlast } from "@/lib/client/blast";
import { EXPERIMENTS } from "@/lib/experiments";

export default function ExperimentsPage() {
  const router = useRouter();
  const pageRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [watching, setWatching] = useState<{ index: number; cards: HTMLElement[] } | null>(null);
  const [atEnd, setAtEnd] = useState(false);
  const closed = useCallback(() => setWatching(null), []);

  useEffect(() => {
    const page = pageRef.current!;
    // Two frames on screen, then the sky above may dissolve.
    const id = requestAnimationFrame(() => requestAnimationFrame(() => blastArrived(page)));
    const timer = setTimeout(prepareBlast, 1500); // for the way home
    return () => {
      cancelAnimationFrame(id);
      clearTimeout(timer);
    };
  }, []);

  return (
    <div ref={pageRef} className="experiments">
      <header className="experiments-head">
        <Link
          className="work-back"
          href="/"
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            void blastHome(() => router.push("/"));
          }}
        >
          <span className="arrow">→</span>Home
        </Link>
        <h1 className="experiments-title">
          <ChromeText>Experiments</ChromeText>
        </h1>
      </header>
      <section className="experiments-panel" aria-label="Experiments">
        <div className="experiments-sky">
          <PixelSky closeUp />
        </div>
        <div
          className="experiments-scroll"
          tabIndex={0}
          onScroll={({ currentTarget: el }) => setAtEnd(el.scrollTop + el.clientHeight > el.scrollHeight - 32)}
        >
          <div ref={gridRef} className="experiments-grid">
            {EXPERIMENTS.map((experiment, index) => (
              <ExperimentCard
                key={experiment.id}
                experiment={experiment}
                paused={watching !== null}
                onOpen={() => setWatching({ index, cards: [...gridRef.current!.children] as HTMLElement[] })}
              />
            ))}
          </div>
        </div>
        <ProgressiveBlur shown={!atEnd} />
      </section>
      {watching && <ExperimentPlayer {...watching} onClosed={closed} />}
    </div>
  );
}
