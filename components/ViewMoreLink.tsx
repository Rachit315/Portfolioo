"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { loaderLeaving } from "@/lib/client/loader";
import { travel } from "@/lib/client/curtain";
import { SCENE_FILES } from "@/lib/work";

/** Fetches what the Work page opens with, so its scenes are moving on arrival. */
let warmed = false;
function warm() {
  if (warmed) return;
  warmed = true;
  for (const href of SCENE_FILES) {
    const link = document.createElement("link");
    link.rel = "prefetch";
    link.href = href;
    document.head.append(link);
  }
}

export default function ViewMoreLink({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => {
    // Well after the intro, when the network has nothing better to do.
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    void loaderLeaving().then(() => {
      if (!gone) timer = setTimeout(warm, 4500);
    });
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, []);

  return (
    <Link
      className="more-band"
      href={href}
      onPointerEnter={warm}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        void travel(() => router.push(href), event.currentTarget);
      }}
    >
      <span className="more-label">
        View <span className="more-word">more </span>work<span className="arrow">→</span>
      </span>
    </Link>
  );
}
