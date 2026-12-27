// Where the pixel sky sits, on the Home tile and on the Experiments page. Kept in
// one place because the blast between them has to match both to the pixel.

import { loadImage } from "./gl";
import { SOURCE, readLayers, type SkyLayers, type SkyView } from "./pixel-sky";

/** A view plus its place on screen, in device pixels. */
export type PlacedView = SkyView & { x: number; y: number; cell: number };

type Box = { left: number; top: number; width: number; height: number };

const place = (box: Box, cell: number, dpr: number) => ({
  cell,
  // Every cell covers whole device pixels, aligned to the screen's own grid.
  x: Math.floor(box.left * dpr),
  y: Math.floor(box.top * dpr),
  columns: Math.ceil((box.width * dpr) / cell) + 1,
  rows: Math.ceil((box.height * dpr) / cell) + 1,
});

/** The whole picture, covering the tile. */
export function tileView(box: Box, dpr = window.devicePixelRatio || 1): PlacedView {
  const cover = Math.max((box.width * (234 / 212)) / SOURCE.width, box.height / SOURCE.height);
  const placed = place(box, Math.max(2, Math.round(cover * dpr)), dpr);
  const step = placed.cell / dpr / cover;
  return {
    ...placed,
    step,
    left: (SOURCE.width - placed.columns * step) / 2,
    top: (SOURCE.height - placed.rows * step) / 2,
  };
}

/** A closer crop, one source pixel per cell, starting where the design does. */
export function pageView(box: Box, dpr = window.devicePixelRatio || 1): PlacedView {
  const cell = Math.max(
    Math.ceil((box.width * dpr) / SOURCE.width),
    Math.ceil((box.height * dpr) / (SOURCE.height - 4)),
  );
  const placed = place(box, cell, dpr);
  // Multiples of four keep the 4 × 4 dither in step with the full picture's.
  const four = (value: number) => Math.max(0, Math.floor(value / 4) * 4);
  return {
    ...placed,
    step: 1,
    left: four((SOURCE.width - placed.columns) / 2),
    top: four(Math.min(160, SOURCE.height - placed.rows)),
  };
}

let layers: Promise<SkyLayers> | undefined;
export const loadSky = () => (layers ??= loadImage("/assets/sky-cells.webp").then(readLayers));

export const SKY_FPS = 15; // a pixel-art frame rate; movement is in whole cells anyway
let epoch = 0;
/** One clock for every copy of the sky, so the clouds agree wherever they are drawn. */
export function skySeconds() {
  epoch ||= performance.now();
  return Math.floor(((performance.now() - epoch) / 1000) * SKY_FPS) / SKY_FPS;
}
