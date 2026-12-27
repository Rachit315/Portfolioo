"use client";

import { useEffect } from "react";
import { loaderGone, partLoaded } from "@/lib/client/loader";
import { loadSky } from "@/lib/client/sky-view";

const PATIENCE_MS = 7000; // a slow picture holds the page up no longer than this
const DRAW_EVERY = 70; // ms between one tile and the next

/** Tells the loading screen how far Home has come. ChromeName reports its own part. */
export default function LoaderWatch() {
  useEffect(() => {
    const gone = loaderGone();
    if (!gone) return;
    partLoaded("page");
    document.fonts.ready.then(() => partLoaded("fonts"));

    // The pictures seen first. Those further down a phone's page load when they are needed.
    const pictures = [...document.querySelectorAll<HTMLImageElement>(".collage img[src]:not([loading='lazy'])")];
    let done = 0;
    const one = () => partLoaded("pictures", ++done / (pictures.length + 1));
    loadSky().then(one, one); // drawn from a picture of its own
    for (const picture of pictures) picture.decode().then(one, one);

    // Each tile is drawn, out of sight, once its own pictures are in.
    const waiting = [...document.querySelectorAll<HTMLElement>(".collage > .tile")];
    const draw = setInterval(() => {
      const next = waiting.findIndex((tile) => pictures.every((picture) => !tile.contains(picture) || picture.complete));
      if (next >= 0) waiting.splice(next, 1)[0].dataset.drawn = "true";
      if (!waiting.length) {
        clearInterval(draw);
        partLoaded("tiles");
      }
    }, DRAW_EVERY);
    const patience = setTimeout(() => {
      partLoaded("pictures");
      partLoaded("tiles");
    }, PATIENCE_MS);

    void gone.then(() => document.getElementById("loader")?.removeAttribute("data-on"));
    return () => {
      clearTimeout(patience);
      clearInterval(draw);
    };
  }, []);
  return null;
}
