/** Exported from Figma into public/assets/work/cases. Every slide is 16:10. */
const FILES = "/assets/work/cases";

export type Slide = { src: string; srcSet: string; alt: string };
export type CaseStudy = { id: string; name: string; slides: Slide[] };

/** A case study opens as a booklet of its slides. The card shows the first one, uncropped. */
const study = (id: string, name: string, titles: string[]): CaseStudy => ({
  id,
  name,
  slides: titles.map((title, i) => {
    const file = `${FILES}/${id}-${i + 1}`;
    return {
      src: `${file}-1440.webp`,
      srcSet: `${file}-1440.webp 1440w, ${file}-2880.webp 2880w`,
      alt: `${name}, slide ${i + 1} of ${titles.length}: ${title}`,
    };
  }),
});

/** The first case study is private: nothing of it is here. See lib/server/private-case.ts. */
export const CASE_STUDIES: CaseStudy[] = [
  study("rapido", "Rapido", [
    "Improving metro travel efficiency with human-centered UX",
    "Same stations. Every single day.",
    "Two riders, two priorities",
    "Don't add features. Fix what people use daily.",
    "Make the first tap obvious",
    "Your usual route, one tap away",
    "Going back? Just flip it.",
    "Find the ticket before the gate",
    "What I chose not to ship",
    "The whole trip, mapped",
    "What this could change",
  ]),
  study("zepto", "Zepto", [
    "Reimagining search: faster reordering through AI, prediction and gesture simplicity",
    "Same milk. Same search. Every time.",
    "Four goals, one habit",
    "Search that knows what time it is",
    "Lift, drag, drop. Done.",
    "Out of stock isn't a dead end",
    "What success would look like",
  ]),
];
