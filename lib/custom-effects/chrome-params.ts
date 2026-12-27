// The "Chromatic metal" settings from the Figma file.
export const LOOP_MS = 48_000; // evolution 0 → 100 is one seamless loop of the metal noise

const grey = (r: number, g: number, b: number) => ({ r, g, b, a: 1 });
const WHITE = grey(1, 1, 1);
const DARK = grey(0.247, 0.247, 0.251);

export const DESIGN_PARAMS = {
  evolution: 0,
  chromeGradient: {
    stops: [
      { position: 0.18, color: WHITE },
      { position: 0.43, color: grey(0.278, 0.302, 0.329) },
      { position: 0.43, color: WHITE },
      { position: 0.55, color: WHITE },
      { position: 0.55, color: DARK },
      { position: 0.7, color: DARK },
      { position: 0.7, color: WHITE },
    ],
  },
  blurStrength: 7.5,
  phase: 0,
  gradientOffset: 0,
  noiseScale: 50,
  chromaSepR: 10,
  heightIntensity: 100,
  roughness: 0,
  noiseAngle: 30,
  stretch: 200,
  gradientRepeats: 2,
};
