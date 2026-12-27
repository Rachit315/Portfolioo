export const SECTIONS = [
  { slug: "builds", title: "Builds", intro: "Things I designed and built end to end" },
  // Provisional intros: the design only has copy for Builds.
  { slug: "case-studies", title: "Case Studies", intro: "How I think through a problem, start to finish" },
  { slug: "designs", title: "Designs", intro: "Interfaces, visuals and explorations" },
] as const;

export type Section = (typeof SECTIONS)[number];
export type Slug = Section["slug"];

export const SCENE_FILES = [
  "/videos/ascent.mp4",
  "/videos/meadow.mp4",
  "/assets/work/ascent.webp",
  "/assets/work/meadow.webp",
  "/assets/work/lucent.webp",
];
