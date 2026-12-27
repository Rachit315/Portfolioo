import { links } from "./links";

// The first two also sit on the home page. The rest are Builds only, so they have
// just the square recording (public/videos/<id>-square.mp4 and .jpg).
export const PRODUCTS = [
  {
    id: "pinui",
    name: "Pin UI",
    kind: "React library",
    about: "Free, open-source animated components, built from Pinterest designs and ready to copy into your project.",
    href: links.pinui,
  },
  {
    id: "musicmax",
    name: "Music Max",
    kind: "Android app",
    about: "Turns your lock screen into a player for Spotify and Apple Music. Three designs, every control, no account.",
    href: links.musicMax,
  },
  {
    id: "scrib",
    name: "Scrib",
    kind: "Design tool",
    about: "Sketch a screen by hand and swap each shape for a real component from seven UI kits, then copy the React code.",
    href: links.scrib,
  },
  {
    id: "claudie",
    name: "Claudie",
    kind: "Sticker library",
    about: "300 Claude stickers to click, copy and share anywhere, as transparent PNG, SVG or animated GIF.",
    href: links.claudie,
  },
  {
    id: "stamp",
    name: "My Collection",
    kind: "Website",
    about: "Seven illustrated stamps, each with a story, told in one long scroll.",
    href: links.stamp,
  },
];

export type Product = (typeof PRODUCTS)[number];
