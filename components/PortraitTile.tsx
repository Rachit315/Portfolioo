"use client";

import Image from "next/image";
import { useState } from "react";
import Ticket from "./Ticket";

export default function PortraitTile({ sizes }: { sizes: string }) {
  const [open, setOpen] = useState(false);

  return (
    <button
      type="button"
      className="tile portrait"
      data-open={open}
      aria-pressed={open}
      aria-label="Rachit: creative, design, engineer"
      // A mouse already opens the fan by hovering; the toggle is for touch and keys.
      onClick={(event) => {
        if ((event.nativeEvent as PointerEvent).pointerType !== "mouse") setOpen((value) => !value);
      }}
    >
      <span className="fan">
        <Ticket kind="creative" label="Creative" />
        <Ticket kind="design" label="Design" />
        <Ticket kind="engineering" label="Engineer" />
      </span>
      <span className="portrait-clip">
        <span className="portrait-art">
          <Image src="/assets/portrait.png" alt="" fill sizes={sizes} quality={90} priority />
        </span>
      </span>
    </button>
  );
}
