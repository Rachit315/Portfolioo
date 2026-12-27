const FILES = "/videos/experiments";

export type Experiment = {
  id: string;
  title: string;
  /** How far the card moves in on the middle, for recordings of something small. */
  zoom?: number;
};

/**
 * The recordings on /experiments, two per row. Each has three files, all 16:9:
 * `id.mp4` for the player, `id-preview.mp4` (small, silent) and `id.webp` for the card.
 */
export const EXPERIMENTS: Experiment[] = [
  { id: "bloom", title: "Bloom QR" },
  { id: "pencil", title: "Pencil Agreement" },
  { id: "disc", title: "Disc Player", zoom: 1.25 },
  { id: "boarding-pass", title: "Boarding Pass", zoom: 1.25 },
  { id: "trimmer", title: "Video Trimmer", zoom: 1.75 },
];

export const files = (id: string) => ({
  full: `${FILES}/${id}.mp4`,
  preview: `${FILES}/${id}-preview.mp4`,
  poster: `${FILES}/${id}.webp`,
});
