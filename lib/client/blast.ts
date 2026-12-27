// "Experiments" opens like a blast that never loses the thread: the tile itself grows
// into the page's panel, its word flies up to become the heading, and the pixels it
// throws off sweep Home away. Going home runs the same moves backwards.
//
// One WebGL canvas in the root layout draws three things: the sky inside a moving
// frame, a veil in the page's own background colour outside it, and the debris. The
// pages are swapped behind the veil. The sky is painted by the same code as the tile
// and the page, so the canvas can take over from either unnoticed.

import { animate } from "motion";
import { expectHome, homeSettled, showDoor } from "./curtain";
import { linked } from "./gl";
import { loop, prefersReducedMotion, whenSmooth } from "./motion";
import { SOURCE, paintSky, type SkyLayers } from "./pixel-sky";
import { loadSky, pageView, skySeconds, tileView, type PlacedView } from "./sky-view";

// One feel for the whole trip, as Motion springs: quick to answer, soft to land.
const MORPH = { type: "spring", visualDuration: 0.5, bounce: 0 } as const;
const WORD = { type: "spring", visualDuration: 0.5, bounce: 0.14 } as const;
const OUT = [0.23, 1, 0.32, 1] as const;
const DEBRIS = 1.25; // seconds
// Going home. The cards sink while Home loads out of sight, then the panel folds.
const SINK = 0.32;
const FOLD = { duration: 0.62, ease: [0.6, 0, 0.12, 1] } as const;
const MAX_CARDS = 8;
const SHARDS = 900;

const COMMON = `#version 300 es
precision highp float;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}`;

const SKY_VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const SKY_FRAGMENT = `${COMMON}
uniform sampler2D uSky;
uniform vec2 uScreen;
uniform vec3 uGrid;     // origin and size of the cells on screen
uniform vec3 uSource;   // where they start in the picture, and their step
uniform vec2 uCenter;
uniform vec4 uFrame;    // the sky's box: left, top, right, bottom
uniform float uRag;     // how far loose cells stray from it
uniform vec2 uFronts;   // how far the blast has reached: sky, veil
uniform float uBand;    // how wide its scattered edge is
uniform vec2 uReveal;   // 0..1, the page showing through: around the frame, and the cards
uniform vec4 uCards[${MAX_CARDS}];
out vec4 color;

const vec3 LIGHT = vec3(0.769, 0.824, 0.871);
const vec3 MID = vec3(0.290, 0.490, 0.796);
const vec3 DEEP = vec3(0.129, 0.227, 0.659);
const vec3 INK = vec3(0.0588);

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
float bayer(vec2 c) {
  ivec2 p = ivec2(c) & 3;
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[p.y * 4 + p.x]) + 0.5) / 16.0;
}
float inside(vec2 p, vec4 box) {
  vec2 a = step(box.xy, p) * step(p, box.zw - 0.01);
  return a.x * a.y;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uScreen.y - gl_FragCoord.y);
  vec2 cell = floor((p - uGrid.xy) / uGrid.z);
  vec2 middle = uGrid.xy + (cell + 0.5) * uGrid.z;
  float grain = hash(cell + 7.0);
  float threshold = mix(bayer(cell + 4096.0), grain, 0.4);

  vec2 off = max(max(uFrame.xy - middle, middle - uFrame.zw), 0.0);
  bool framed = inside(p, uFrame) > 0.5 || (uRag > 0.0 && length(off) < uRag * grain * grain * grain);

  // Where the page is already showing.
  float shown = 0.0;
  if (!framed) {
    float near = 1.0 - clamp(max(off.x, off.y) / max(uFrame.y, 1.0), 0.0, 1.0);
    shown = clamp((uReveal.x - near * 0.4) / 0.6, 0.0, 1.0);
  } else {
    for (int i = 0; i < ${MAX_CARDS}; i++) {
      if (inside(p, uCards[i]) < 0.5) continue;
      vec2 at = (middle - uCards[i].xy) / (uCards[i].zw - uCards[i].xy);
      float turn = clamp((uReveal.y - 0.1 * min(float(i), 4.0)) / 0.6, 0.0, 1.0);
      shown = clamp(turn * 1.7 - clamp((at.x + at.y) * 0.5, 0.0, 1.0) * 0.7, 0.0, 1.0);
    }
  }
  if (shown > threshold) discard;

  // The front, thrown further along some rays than others.
  vec2 away = middle - uCenter;
  float reach = length(away);
  vec2 ray = away / max(reach, 1.0);
  float throwing = noise(ray * 3.5 + 11.0) * 0.6 + noise(ray * 11.0) * 0.4;
  float depth = (framed ? uFronts.x : uFronts.y) * (0.8 + 0.4 * throwing) - reach;
  float density = depth >= 0.0 ? 1.0 : pow(max(0.0, 1.0 + depth / uBand), 2.6);
  if (density <= threshold) discard;

  float flash = 1.0 - depth / (uBand * 0.55);
  vec3 spark = grain < 0.42 ? LIGHT : grain < 0.74 ? MID : DEEP;
  if (depth < 0.0) {
    color = vec4(spark, 1.0);
  } else if (!framed) {
    color = vec4(flash > threshold ? spark : INK, 1.0);
  } else {
    // The shock pushes the picture outwards as it passes.
    float shock = exp(-pow((depth - uBand * 0.35) / (uBand * 0.45), 2.0));
    vec2 from = uSource.xy + (cell + 0.5) * uSource.z - ray * floor(shock * 9.0);
    vec3 sky = texture(uSky, (floor(from) + 0.5) / vec2(${SOURCE.width}, ${SOURCE.height})).rgb;
    if (flash > threshold) sky = flash > threshold + 0.35 ? LIGHT : MID;
    color = vec4(sky, 1.0);
  }
}`;

const SHARD_VERTEX = `${COMMON}
uniform vec2 uScreen;
uniform vec2 uCenter;
uniform vec2 uTile;
uniform float uAge;    // seconds
uniform float uPixel;  // the grid they snap to
flat out vec3 tint;
void main() {
  vec2 id = vec2(float(gl_InstanceID), 3.0);
  float a = hash(id), b = hash(id + 17.0), c = hash(id + 41.0), d = hash(id + 73.0);
  float age = uAge - d * 0.09;
  float life = 0.55 + 0.6 * c;
  float left = age > 0.0 ? 1.0 - age / life : 0.0;
  float turn = a * 6.2831853;
  vec2 way = vec2(cos(turn), sin(turn));
  float far = max(uScreen.x, uScreen.y) * (0.08 + 0.62 * b * b);
  vec2 at = uCenter + way * uTile * 0.25 * d + way * far * (1.0 - exp(-4.2 * max(age, 0.0)));
  at.y += uScreen.y * 0.22 * age * age;
  at = floor(at / uPixel) * uPixel;
  // Whole pixels only: big ones chip away in steps instead of scaling.
  float size = ceil(left * (1.0 + 4.0 * c * c)) * uPixel * step(0.0001, left);
  vec2 corner = vec2(gl_VertexID % 3 == 0 ? 0.0 : 1.0, 0.0);
  int v = gl_VertexID;
  corner = v == 0 ? vec2(0) : (v == 1 || v == 3) ? vec2(1, 0) : (v == 2 || v == 5) ? vec2(0, 1) : vec2(1);
  vec2 q = (at + corner * size) / uScreen;
  gl_Position = vec4(q.x * 2.0 - 1.0, 1.0 - q.y * 2.0, 0.0, 1.0);
  tint = b < 0.4 ? vec3(0.769, 0.824, 0.871) : b < 0.72 ? vec3(0.290, 0.490, 0.796)
       : b < 0.94 ? vec3(0.129, 0.227, 0.659) : vec3(0.2, 0.2, 0.29);
}`;

const SHARD_FRAGMENT = `#version 300 es
precision mediump float;
flat in vec3 tint;
out vec4 color;
void main() { color = vec4(tint, 1.0); }`;

type Box = [left: number, top: number, right: number, bottom: number]; // device px
type Frame = {
  view: PlacedView;
  center: [number, number];
  box: Box;
  rag: number;
  skyFront: number;
  veilFront: number;
  band: number;
  around: number;
  cardsShown: number;
  cards: Float32Array;
  age: number;
  tile: [number, number];
};
type Stage = { draw(frame: Frame): void; resize(): void };

let canvas: HTMLCanvasElement | null = null;
let flyer: HTMLElement | null = null;
let stage: Promise<Stage | null> | undefined;
let busy = false;
let landed: ((page: HTMLElement) => void) | null = null;

export const registerBlast = (element: HTMLCanvasElement | null) => {
  if (element !== canvas) stage = undefined;
  canvas = element;
};

export const registerFlyer = (element: HTMLElement | null) => {
  flyer = element;
};

/** The Experiments page calls this once it is on screen, beneath the sky. */
export function blastArrived(page: HTMLElement) {
  landed?.(page);
  landed = null;
}

/** Compiles everything ahead of the click. Safe to call often. */
export const prepareBlast = () => (stage ??= build().catch(() => null));

async function build(): Promise<Stage | null> {
  const target = canvas;
  const gl = target?.getContext("webgl2", { antialias: false, premultipliedAlpha: true });
  if (!target || !gl) return null;
  const layers: SkyLayers = await loadSky();

  const make = async (vertex: string, fragment: string) => {
    const program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    if (!(await linked(gl, program))) throw new Error(gl.getProgramInfoLog(program) ?? "blast shader");
    const found = new Map<string, WebGLUniformLocation | null>();
    const at = (name: string) => {
      if (!found.has(name)) found.set(name, gl.getUniformLocation(program, name));
      return found.get(name)!;
    };
    return { program, at };
  };
  const [sky, shards] = await Promise.all([make(SKY_VERTEX, SKY_FRAGMENT), make(SHARD_VERTEX, SHARD_FRAGMENT)]);

  gl.bindVertexArray(gl.createVertexArray());
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
    [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
    [gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT],
    [gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT],
  ]) {
    gl.texParameteri(gl.TEXTURE_2D, name, value);
  }

  // The whole picture at one source pixel per cell; the shader takes its crop.
  const picture = new ImageData(SOURCE.width, SOURCE.height);
  const whole = { columns: SOURCE.width, rows: SOURCE.height, step: 1, left: 0, top: 0 };
  const still = { x: 0, y: 0, on: 0 };
  let painted = -1;
  const paint = () => {
    const seconds = skySeconds();
    if (seconds === painted) return;
    painted = seconds;
    paintSky(picture, layers, whole, seconds, 1, still);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  };

  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    const width = Math.round(target.clientWidth * dpr);
    const height = Math.round(target.clientHeight * dpr);
    // Setting a size, even the same one, throws the canvas away and builds it again.
    if (target.width !== width) target.width = width;
    if (target.height !== height) target.height = height;
  };

  const draw = (frame: Frame) => {
    paint();
    const { width, height } = target;
    const { view } = frame;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(sky.program);
    gl.uniform2f(sky.at("uScreen"), width, height);
    gl.uniform3f(sky.at("uGrid"), view.x, view.y, view.cell);
    gl.uniform3f(sky.at("uSource"), view.left, view.top, view.step);
    gl.uniform2f(sky.at("uCenter"), ...frame.center);
    gl.uniform4f(sky.at("uFrame"), ...frame.box);
    gl.uniform1f(sky.at("uRag"), frame.rag);
    gl.uniform2f(sky.at("uFronts"), frame.skyFront, frame.veilFront);
    gl.uniform1f(sky.at("uBand"), frame.band);
    gl.uniform2f(sky.at("uReveal"), frame.around, frame.cardsShown);
    gl.uniform4fv(sky.at("uCards"), frame.cards);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (frame.age <= 0) return;
    gl.useProgram(shards.program);
    gl.uniform2f(shards.at("uScreen"), width, height);
    gl.uniform2f(shards.at("uCenter"), ...frame.center);
    gl.uniform2f(shards.at("uTile"), ...frame.tile);
    gl.uniform1f(shards.at("uAge"), frame.age);
    gl.uniform1f(shards.at("uPixel"), Math.round(3 * (window.devicePixelRatio || 1)));
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, SHARDS);
  };

  // A full-size first draw makes the driver finish its work now, not on the click.
  resize();
  const nothing = { left: 0, top: 0, width: 8, height: 8 };
  draw({
    view: tileView(nothing, 1), center: [4, 4], box: [0, 0, 8, 8], rag: 1, skyFront: 4, veilFront: 4, band: 4,
    around: 0.5, cardsShown: 0.5, age: 0.2, tile: [8, 8], cards: new Float32Array(MAX_CARDS * 4),
  });
  gl.clear(gl.COLOR_BUFFER_BIT);
  target.dataset.warm = "true"; // and lets the browser composite it once, unseen
  setTimeout(() => delete target.dataset.warm, 400);
  return { draw, resize };
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ratio = () => window.devicePixelRatio || 1;

/**
 * Between two views. Position and size move in step with the frame around them, so
 * the picture, which fills the frame at both ends, fills it all the way across.
 */
function between(a: PlacedView, b: PlacedView, t: number): PlacedView {
  if (t <= 0.0005) return a;
  if (t >= 0.9995) return b;
  const flat = (view: PlacedView) => {
    const scale = view.cell / view.step; // screen px per source px
    return { scale, x: view.x - view.left * scale, y: view.y - view.top * scale };
  };
  const [from, to] = [flat(a), flat(b)];
  return {
    ...b,
    step: 1,
    left: 0,
    top: 0,
    cell: mix(from.scale, to.scale, t),
    x: mix(from.x, to.x, t),
    y: mix(from.y, to.y, t),
  };
}

/** Where a word sits: its middle and font size, in CSS px. */
type Spot = { x: number; y: number; size: number; weight: number };

function wordSpot(element: Element, weight: number): Spot {
  const range = document.createRange();
  range.selectNodeContents(element.firstChild!); // the word alone, without the arrow
  const { left, top, width, height } = range.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2, size: parseFloat(getComputedStyle(element).fontSize), weight };
}

/** Puts the flying word between two spots. It is set at the larger size, so it lands sharp. */
function fly(from: Spot, to: Spot, t: number) {
  const size = Math.max(from.size, to.size);
  flyer!.style.fontSize = `${size}px`;
  flyer!.style.transform = `translate(${mix(from.x, to.x, t)}px, ${mix(from.y, to.y, t)}px) scale(${mix(from.size, to.size, t) / size})`;
  const heavy = Math.min(1, Math.max(0, mix(from.weight, to.weight, t)));
  // The bold word fades in over the regular one, which leaves once it is hidden.
  (flyer!.lastElementChild as HTMLElement).style.opacity = String(heavy);
  (flyer!.firstElementChild as HTMLElement).style.opacity = String(Math.min(1, 2 - 2 * heavy));
}

const boxOf = (element: Element): Box => {
  const dpr = ratio();
  const { left, top, right, bottom } = element.getBoundingClientRect();
  return [left * dpr, top * dpr, right * dpr, bottom * dpr];
};
const mixBox = (a: Box, b: Box, t: number) => a.map((v, i) => mix(v, b[i], t)) as Box;

/** The Experiments page as it stands: its panel, the cards in view and its heading. */
function survey(page: HTMLElement) {
  const panel = page.querySelector(".experiments-panel")!;
  const cards = new Float32Array(MAX_CARDS * 4);
  [...page.querySelectorAll(".experiment")]
    .map(boxOf)
    .filter(([, top, , bottom]) => bottom > 0 && top < window.innerHeight * ratio())
    .slice(0, MAX_CARDS)
    .forEach((card, i) => cards.set(card, i * 4));
  const title = page.querySelector<HTMLElement>(".experiments-title")!;
  return {
    view: pageView(panel.getBoundingClientRect()),
    box: boxOf(panel),
    cards,
    title,
    word: wordSpot(title.querySelector(".chrome-word-text")!, 1),
  };
}

/** The same places, worked out before the page exists. Mirrors experiments.css. */
function forecast() {
  const [vw, vh] = [document.documentElement.clientWidth, window.innerHeight];
  const tall = vw <= vh;
  const w = tall ? Math.min(vw / 640, vh / 1180) : Math.min(vw / 1280, vh / 832);
  const side = tall ? Math.max(28 * w, 16) : 60 * w;
  const head = tall ? Math.max(200 * w, 136) : 180 * w;
  const dpr = ratio();
  return {
    view: pageView({ left: side, top: head, width: vw - 2 * side, height: vh - head }),
    box: [side * dpr, head * dpr, (vw - side) * dpr, vh * dpr] as Box,
    word: {
      x: vw / 2,
      y: head / 2 + (tall ? 16 : 10 * w),
      size: tall ? Math.min(92, Math.max(44, 92 * w)) : 80 * w,
      weight: 1,
    } as Spot,
  };
}

const smooth = (limit: number) => new Promise<void>((resolve) => whenSmooth(resolve, limit));
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Never keeps anyone waiting on the driver: without a stage it is a plain visit. */
async function begin(go: () => void) {
  if (busy) return null;
  if (prefersReducedMotion()) return go(), null;
  busy = true;
  const ready = await Promise.race([prepareBlast(), new Promise<null>((r) => setTimeout(r, 700, null))]);
  if (!ready || !canvas || !flyer) {
    busy = false;
    go();
    return null;
  }
  ready.resize();
  return { ready, screen: canvas, word: flyer };
}

/** How far a front must travel from `center` to have passed every corner of a box. */
const clear = ([x, y]: [number, number], [left, top, right, bottom]: Box, band: number) =>
  (Math.hypot(Math.max(x - left, right - x), Math.max(y - top, bottom - y)) + band) / 0.8;

/** Loose cells leave the frame while it moves fast, and are back when it rests. */
function ragOf(frame: Frame, box: Box) {
  const speed = Math.hypot(box[0] - frame.box[0], box[1] - frame.box[1], box[2] - frame.box[2], box[3] - frame.box[3]);
  const next = frame.rag * 0.8 + speed;
  return next < 0.6 ? 0 : Math.min(next, 90 * ratio());
}

/** From the tile to the Experiments page. `point` is the click, in CSS px. */
export async function blastOpen(go: () => void, tile: HTMLElement, point: { x: number; y: number }) {
  const set = await begin(go);
  if (!set) return;
  const { ready, screen, word } = set;
  const dpr = ratio();
  const label = tile.querySelector<HTMLElement>(".sky-label")!;
  const start = { view: tileView(tile.getBoundingClientRect()), box: boxOf(tile), word: wordSpot(label, 0) };
  let end = forecast();
  const center: [number, number] = [point.x * dpr, point.y * dpr];
  const band = Math.hypot(screen.width, screen.height) * 0.14;
  const everything: Box = [0, 0, screen.width, screen.height];
  const frame: Frame = {
    view: start.view, box: start.box, center, rag: 0, skyFront: 0, veilFront: 0, band, around: 0, cardsShown: 0,
    cards: new Float32Array(MAX_CARDS * 4), age: 0.001, tile: [tile.offsetWidth * dpr, tile.offsetHeight * dpr],
  };

  const arrived = new Promise<HTMLElement | null>((resolve) => {
    landed = resolve;
    setTimeout(resolve, 6000, null); // never strand anyone behind it
  });
  const now = { morph: 0, word: 0 };
  const draw = () => {
    const box = mixBox(start.box, end.box, now.morph);
    frame.rag = ragOf(frame, box);
    frame.box = box;
    frame.view = between(start.view, end.view, now.morph);
    ready.draw(frame);
    fly(start.word, end.word, now.word);
  };
  draw();
  screen.style.visibility = word.style.visibility = "visible";
  label.style.visibility = "hidden";
  const stop = loop(draw);

  try {
    const far = clear(center, everything, band);
    const spread = animate(0, far, {
      duration: 0.48,
      ease: OUT,
      onUpdate: (v) => (frame.veilFront = frame.skyFront = v),
    });
    const morph = animate(0, 1, { ...MORPH, onUpdate: (v) => (now.morph = v) });
    const rise = animate(0, 1, { ...WORD, delay: 0.03, onUpdate: (v) => (now.word = v) });
    animate(0, DEBRIS, { duration: DEBRIS, ease: "linear", onUpdate: (v) => (frame.age = v) });
    await spread;
    frame.veilFront = frame.skyFront = far * 2; // nothing left on fire
    go(); // Home is fully veiled by now
    const page = await arrived;
    if (!page) return;
    const place = survey(page);
    place.title.style.opacity = "0"; // the flying word is the heading for now
    end = place;
    frame.cards = place.cards;
    await smooth(240);
    void animate(0, 1, { duration: 0.32, ease: "linear", onUpdate: (v) => (frame.around = v) });
    await Promise.all([
      animate(0, 1, { duration: 0.46, ease: "linear", onUpdate: (v) => (frame.cardsShown = v) }),
      morph,
      rise,
    ]);
    stop();
    screen.style.visibility = "hidden";
    // White turns to metal: wait for the heading's shader, then let it through.
    const metal = place.title.querySelector<HTMLElement>(".chrome-word")!;
    for (let i = 0; i < 30 && metal.dataset.live !== "true"; i++) await wait(50);
    place.title.style.opacity = "";
    await animate(word, { opacity: [1, 0] }, { duration: 0.3, ease: "easeOut" });
  } finally {
    stop();
    screen.style.visibility = word.style.visibility = "hidden";
    word.style.opacity = "";
    label.style.visibility = "";
    busy = false;
  }
}

/** A still copy of the page, so the real one can make way for Home at once. */
function standIn(page: HTMLElement) {
  const real = page.closest("main")!;
  const copy = real.cloneNode(true) as HTMLElement;
  copy.classList.add("stand-in");
  copy.inert = true;
  // A cloned video starts blank, so each one is swapped for the frame it had reached.
  const videos = real.querySelectorAll("video");
  copy.querySelectorAll("video").forEach((video, i) => {
    if (videos[i].readyState < 2) return;
    const still = document.createElement("canvas");
    still.width = videos[i].videoWidth;
    still.height = videos[i].videoHeight;
    still.getContext("2d")!.drawImage(videos[i], 0, 0);
    still.style.cssText = video.style.cssText;
    video.replaceWith(still);
  });
  const from = real.querySelector(".experiments-scroll");
  document.body.append(copy);
  copy.querySelector(".experiments-scroll")?.scrollTo(0, from?.scrollTop ?? 0);
  return copy;
}

/**
 * Back to Home. The panel shrinks into its tile over the living home page, sliding
 * in behind the name, while the heading flies back to being the tile's label.
 */
export async function blastHome(go: () => void) {
  const page = document.querySelector<HTMLElement>(".experiments");
  const set = page ? await begin(go) : (go(), null);
  if (!set || !page) return;
  const { ready, screen, word } = set;
  const start = survey(page);
  const frame: Frame = {
    view: start.view, box: start.box, center: [0, 0], rag: 0, skyFront: 1e6, veilFront: 1e6, band: 1,
    around: 1, cardsShown: 1, cards: start.cards, age: 0, tile: [1, 1],
  };
  let end: { view: PlacedView; box: Box; word: Spot } | null = null;
  const now = { morph: 0 };
  const draw = () => {
    if (end) {
      const box = mixBox(start.box, end.box, now.morph);
      // A few cells trail behind the moving edge; the edge itself stays legible.
      frame.rag = Math.min(ragOf(frame, box), 26 * ratio());
      frame.box = box;
      frame.view = between(start.view, end.view, now.morph);
    }
    ready.draw(frame);
    fly(start.word, end?.word ?? start.word, now.morph);
  };
  draw();
  screen.style.visibility = word.style.visibility = "visible";
  const stop = loop(draw);
  let copy: HTMLElement | null = null;
  let label: HTMLElement | null = null;
  let name: HTMLElement | null = null;

  try {
    // The cards sink into the sky, pixel by pixel. Home is loading for all of it: a
    // copy of this page holds the screen, so there is nothing to wait for after.
    const sunk = animate(1, 0, { duration: SINK, ease: "linear", onUpdate: (v) => (frame.cardsShown = v) });
    void animate(1, 0, { duration: SINK, ease: "linear", onUpdate: (v) => (frame.around = v) });
    await animate(word, { opacity: [0, 1] }, { duration: 0.06, ease: "linear" }); // metal to white
    copy = standIn(page);
    const alive = expectHome();
    go();
    // Only its layout has to be there. Whatever is still waking up does so under the
    // panel, during the slow start of the fold.
    let tile: HTMLElement | null = null;
    for (let i = 0; i < 200 && !(tile = document.querySelector<HTMLElement>(".sky")); i++) await wait(8);
    await sunk;
    if (!tile) return;
    showDoor();
    label = tile.querySelector<HTMLElement>(".sky-label")!;
    label.style.visibility = "hidden";
    end = { view: tileView(tile.getBoundingClientRect()), box: boxOf(tile), word: wordSpot(label, 0) };
    copy.remove();

    // The name belongs in front of the tile, so it is in front of the panel too.
    name = document.querySelector<HTMLElement>(".chrome");
    const shown = name?.animate({ opacity: [0, 1] }, { duration: 260, delay: 40, easing: "ease-out", fill: "backwards" });
    shown?.pause();
    if (name) name.style.zIndex = "103";
    void Promise.race([alive, wait(1500)]).then(() => shown?.play());
    void animate(0, 1, { duration: 0.3, ease: "linear", onUpdate: (v) => (frame.around = v) });
    await animate(0, 1, { ...FOLD, onUpdate: (v) => (now.morph = v) });
    // Everything now lies exactly on what it stood in for. Only the arrow is new.
    label.querySelector(".arrow")?.animate({ opacity: [0, 1] }, { duration: 180, easing: "ease-out" });
  } finally {
    stop();
    copy?.remove();
    screen.style.visibility = word.style.visibility = "hidden";
    word.style.opacity = "";
    if (label) label.style.visibility = "";
    if (name) name.style.zIndex = "";
    homeSettled();
    busy = false;
  }
}
