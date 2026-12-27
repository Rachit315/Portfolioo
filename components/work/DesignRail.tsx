"use client";

import { useCallback, useState } from "react";
import type { Design } from "@/lib/designs";
import CardRail from "./CardRail";
import DesignViewer from "./DesignViewer";

/** Fetches the full picture as soon as a click looks likely. */
function warm({ slices }: Design) {
  const image = new Image();
  image.sizes = "70vw";
  if (slices[0].srcSet) image.srcset = slices[0].srcSet;
  image.src = slices[0].src;
}

/** A row of pictures, each opening to fill the screen. */
export default function DesignRail({
  designs,
  ...rail
}: { designs: Design[] } & Omit<React.ComponentProps<typeof CardRail>, "children">) {
  const [viewing, setViewing] = useState<{ index: number; card: HTMLElement } | null>(null);
  const closed = useCallback(() => setViewing(null), []);

  return (
    <>
      <CardRail {...rail}>
        {designs.map((design, i) => (
          <button
            key={design.id}
            type="button"
            className={design.long ? "card design" : "card design design-poster"}
            aria-label={`Open ${design.name}`}
            aria-haspopup="dialog"
            onPointerEnter={() => warm(design)}
            onFocus={() => warm(design)}
            onClick={(event) => setViewing({ index: i, card: event.currentTarget })}
          >
            <img src={design.thumb} alt="" loading={i < 5 ? "eager" : "lazy"} decoding="async" draggable={false} />
          </button>
        ))}
      </CardRail>
      {viewing && <DesignViewer designs={designs} {...viewing} warm={warm} onClosed={closed} />}
    </>
  );
}
