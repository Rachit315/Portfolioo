import { fragmentFor } from "@/components/backgrounds/scenes/SpectrumFlow";

/** The design shows a 1376 × 774 picture in a 548 × 340 panel, 21px above its top. */
export const LUCENT_CROP = { widthPerHeight: 1376 / 340, top: 21 / 774 };

// Same shader, plus an origin: the canvas is only as big as the panel, instead of
// drawing the whole 16:9 picture and hiding three quarters of it.
export const LUCENT_FRAGMENT = fragmentFor("Lucent")
  .replace("uniform float phase;", "uniform float phase;\n uniform vec2 origin;")
  .replace("(gl_FragCoord.xy-size*.5)", "(gl_FragCoord.xy+origin-size*.5)");
