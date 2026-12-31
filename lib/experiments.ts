const FILES = "/videos/experiments";

export type Experiment = {
  id: string;
  title: string;
  /** How far the card moves in on the middle, for recordings of something small. */
  zoom?: number;
  /** For a recording with something at its edges: shown whole, on this background. */
  paper?: string;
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
  { id: "rock-paper-scissors", title: "Rock Paper Scissors" },
  { id: "winter-switch", title: "Winter Switch" },
  { id: "dither-hero", title: "Dither Hero", paper: "#fff" },
];

export const files = (id: string) => ({
  full: `${FILES}/${id}.mp4`,
  preview: `${FILES}/${id}-preview.mp4`,
  poster: `${FILES}/${id}.webp`,
});
