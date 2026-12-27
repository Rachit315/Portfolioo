/** Exported from Figma into public/assets/work/designs. */
const FILES = "/assets/work/designs";

export type Design = {
  id: string;
  name: string;
  /** The picture on the card. For a page it runs on below the card, enough to fill a phone. */
  thumb: string;
  /** The opened picture. Long pages are cut into slices, so none is too big to draw at once. */
  slices: { src: string; srcSet?: string }[];
  /** Height over width of the whole design. */
  ratio: number;
  long: boolean;
};

const page = (id: string, name: string, width: number, height: number, slices: number): Design => ({
  id,
  name,
  thumb: `${FILES}/${id}.webp`,
  slices: Array.from({ length: slices }, (_, i) => {
    const file = `${FILES}/${id}-${i + 1}`;
    return { src: `${file}-1080.webp`, srcSet: `${file}-1080.webp 1080w, ${file}-2160.webp 2160w` };
  }),
  ratio: height / width,
  long: true,
});

const poster = (id: string, name: string): Design => ({
  id,
  name,
  thumb: `${FILES}/${id}.webp`,
  slices: [{ src: `${FILES}/${id}-1600.webp` }],
  ratio: 1350 / 1080,
  long: false,
});

export const DESIGN_ROWS: { title: string; designs: Design[] }[] = [
  {
    title: "Landing Pages",
    designs: [
      page("quantro", "Quantro", 1440, 7062, 3),
      page("orbit", "Experience Earth", 1440, 6382, 2),
      page("kourt-kings", "Kourt Kings", 1440, 5779, 2),
      page("aurevia", "Aurevia Homes", 1440, 6670, 3),
      page("mark-z", "Mark Z", 1440, 7216, 3),
      page("collar-ai", "Collar AI", 1512, 6769, 2),
      page("getcited", "GetCitedin", 1440, 7984, 3),
      page("aman", "Aman", 1440, 5776, 2),
    ],
  },
  {
    title: "Posters",
    designs: [
      poster("slang", "Slang"),
      poster("aurora", "Aurora"),
      poster("even-today", "Enjoy life, even today"),
      poster("psycho", "Psycho"),
      poster("broken", "Broken"),
      poster("synced", "Synced"),
      poster("sprint", "Sprint"),
      poster("ohhhh", "Ohhhh"),
      poster("flora", "Flora"),
      poster("flower", "Flower"),
      poster("magical-gaze", "Magical Gaze"),
      poster("michael", "Michael"),
    ],
  },
];
