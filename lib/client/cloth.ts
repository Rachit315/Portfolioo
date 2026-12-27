// Makes a row of cards hang like clothes on a rail. While the row moves, every card
// on screen is a small cloth simulation: its top edge rides the rail like a hanger,
// the rest is dragged along, swings, folds and settles. The moment it is still, the
// ordinary pictures are put back, so a row at rest costs nothing. Cards can hold a
// picture or a video; a video keeps playing on the cloth.

import { linked } from "./gl";
import { approach, loop, prefersReducedMotion } from "./motion";

const COLS = 16;
const ROWS = 18;
const ACROSS = COLS + 1;
const POINTS = ACROSS * (ROWS + 1);
const STEP = 1 / 120; // seconds
const PASSES = 6;
const DEPTH = 900; // px from the eye to the rail
const ABOVE = 40; // room around the row for cloth that swings out of it
const BELOW = 110;

// How lively it is. These set the mood: a heavy fabric that sways, not one that flies.
const LAG = 0.25; // share of the rail's movement the cloth is left behind by, 0 to 1
const PLEAT = 8; // px, the deepest the folds along the rail get
const WIND = 0.4;
const TURN = 0.17; // radians a hanger can turn
const SWAY = 48; // pull back to hanging straight, per s²
const FOLD = 62; // the same, for folds towards and away from us
const DRAG = 3.4; // air, per s
const RUSH = 4200; // px per s the rail can move, however far one turn of a wheel jumps
const REACH = 40; // px a held point can be pulled from where it hangs

const VERTEX = `#version 300 es
in vec3 place;
in vec2 uv;
in vec3 normal;
uniform vec2 size;
uniform float layer;
out vec2 at;
out vec3 facing;
void main() {
  at = uv;
  facing = normal;
  vec2 p = place.xy / size * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.9 - layer * 0.07 - place.z * 0.0001, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 at;
in vec3 facing;
uniform sampler2D picture;
uniform float opacity;
out vec4 color;
const vec3 LIGHT = vec3(-0.46, -0.3, 0.836);
void main() {
  vec3 n = normalize(facing);
  if (n.z < 0.0) n = -n;
  // Exactly 1 when hanging flat, so the swap with the real picture cannot be seen.
  float lit = 1.0 + (dot(n, LIGHT) - LIGHT.z) * 1.05;
  float sheen = pow(max(0.0, 1.0 - abs(dot(n, normalize(vec3(0.62, 0.1, 0.78))) - 1.0) * 5.0), 6.0) * 0.1 * (1.0 - n.z) * 4.0;
  vec3 c = texture(picture, at).rgb * clamp(lit, 0.32, 1.22) + sheen;
  color = vec4(c, 1.0) * opacity;
}`;

type Garment = {
  card: HTMLElement;
  video: HTMLVideoElement | null;
  seen: number; // the moment of the video on the cloth now
  index: number;
  texture: WebGLTexture | null;
  loading: boolean;
  left: number; // in the row, unscrolled
  width: number;
  height: number;
  active: boolean;
  p: Float32Array;
  q: Float32Array; // one step ago
  hanger: number; // where its top really is, on screen
  yaw: number;
  turning: number;
  pleat: number;
  opacity: number;
};

export function hangCloth(rail: HTMLElement, canvas: HTMLCanvasElement) {
  if (prefersReducedMotion()) return () => {};
  const controller = new AbortController();
  const { signal } = controller;
  const garments: Garment[] = [...rail.querySelectorAll<HTMLElement>(".card")].map((card, index) => ({
    card, video: card.querySelector("video"), seen: -1, index, texture: null, loading: false, left: 0, width: 0, height: 0, active: false,
    p: new Float32Array(POINTS * 3), q: new Float32Array(POINTS * 3),
    hanger: 0, yaw: 0, turning: 0, pleat: 0, opacity: 1,
  }));
  const vertices = new Float32Array(POINTS * 8);
  const pins = new Float32Array(ACROSS * 2); // x and z along the top edge
  let gl: WebGL2RenderingContext | null = null;
  let at: Record<string, WebGLUniformLocation | null> = {};
  let stop: (() => void) | null = null;
  let disposed = false;
  let top = 0; // of the cards, inside the canvas
  let view = 0; // width of the row on screen
  let scroll = rail.scrollLeft;
  let clock = 0;
  let carry = 0;
  let idle = 0;
  let calm = 0; // 0 to 1, easing the last half pixel out before the swap
  let centre = 0; // the garment being moved; the others follow it along the rail
  let gripped: Garment | null = null; // the last one taken in hand
  let held = false;
  let grip = 0; // how firmly, 0 to 1
  const hand = { u: 0, v: 0, x: 0, y: 0 }; // where on the garment, and where on screen

  const measure = () => {
    const box = rail.getBoundingClientRect();
    view = box.width;
    const px = Math.min(window.devicePixelRatio || 1, 2);
    for (const garment of garments) {
      const card = garment.card.getBoundingClientRect();
      garment.left = card.left - box.left + rail.scrollLeft;
      garment.width = garment.card.offsetWidth;
      garment.height = garment.card.offsetHeight;
      if (!garment.index) top = card.top - box.top + ABOVE;
    }
    const height = box.height + ABOVE + BELOW;
    canvas.style.top = `${rail.offsetTop - ABOVE}px`;
    canvas.style.height = `${height}px`;
    const [w, h] = [Math.round(view * px), Math.round(height * px)];
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
  };

  /** Cut to what the card shows, at the size it shows it, off the main thread. */
  const stitch = async (garment: Garment) => {
    if (!gl || garment.loading || !garment.width) return;
    let image = garment.card.querySelector("img");
    if (garment.video) {
      // Its poster to begin with: the film itself is laid over it as it plays.
      if (garment.texture) return;
      garment.loading = true;
      image = new Image();
      image.src = garment.video.poster;
      await image.decode().catch(() => {});
      garment.loading = false;
      if (disposed) return;
    }
    if (!image?.complete || !image.naturalWidth) return;
    garment.loading = true;
    const { naturalWidth: iw, naturalHeight: ih } = image;
    const fit = Math.max(garment.width / iw, garment.height / ih); // object-fit: cover, from the top
    const [sw, sh] = [garment.width / fit, garment.height / fit];
    const px = Math.min(window.devicePixelRatio || 1, 2);
    const bitmap = await createImageBitmap(image, (iw - sw) / 2, 0, sw, sh, {
      resizeWidth: Math.round(garment.width * px),
      resizeHeight: Math.round(garment.height * px),
      resizeQuality: "high",
    }).catch(() => null);
    garment.loading = false;
    if (!bitmap || disposed || !gl) return;
    gl.deleteTexture(garment.texture);
    garment.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, garment.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    bitmap.close();
  };

  /** The frame a video is showing now. These are square, like their cards. */
  const film = (garment: Garment) => {
    const { video } = garment;
    if (!gl || !video || video.readyState < 2 || video.currentTime === garment.seen) return;
    garment.seen = video.currentTime;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
  };

  /** Everything the first drag would otherwise wait for, a little at a time. */
  const prepare = async () => {
    const context = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: true });
    if (!context) return;
    const program = context.createProgram()!;
    for (const [type, source] of [[context.VERTEX_SHADER, VERTEX], [context.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = context.createShader(type)!;
      context.shaderSource(shader, source);
      context.compileShader(shader);
      context.attachShader(program, shader);
    }
    ["place", "uv", "normal"].forEach((name, i) => context.bindAttribLocation(program, i, name));
    if (!(await linked(context, program)) || disposed) return;
    context.useProgram(program);
    at = Object.fromEntries(["size", "layer", "opacity"].map((name) => [name, context.getUniformLocation(program, name)]));
    context.bindBuffer(context.ARRAY_BUFFER, context.createBuffer());
    context.bufferData(context.ARRAY_BUFFER, vertices.byteLength, context.DYNAMIC_DRAW);
    [3, 2, 3].forEach((count, i) => {
      context.enableVertexAttribArray(i);
      context.vertexAttribPointer(i, count, context.FLOAT, false, 32, [0, 12, 20][i]);
    });
    const faces: number[] = [];
    for (let j = 0; j < ROWS; j++)
      for (let i = 0; i < COLS; i++) {
        const a = j * ACROSS + i;
        faces.push(a, a + 1, a + ACROSS, a + 1, a + ACROSS + 1, a + ACROSS);
      }
    context.bindBuffer(context.ELEMENT_ARRAY_BUFFER, context.createBuffer());
    context.bufferData(context.ELEMENT_ARRAY_BUFFER, new Uint16Array(faces), context.STATIC_DRAW);
    context.enable(context.DEPTH_TEST);
    context.depthFunc(context.LEQUAL);
    context.enable(context.BLEND);
    context.blendFunc(context.ONE, context.ONE_MINUS_SRC_ALPHA);
    gl = context;
    measure();
    await stitchAll();
    if (disposed || stop) return;
    // Drawn once, all but unseen: the driver finishes compiling on first use.
    canvas.style.opacity = "0.003";
    canvas.style.visibility = "visible";
    if (garments[0].texture) {
      place(garments[0]);
      render();
      garments[0].active = false;
    }
    setTimeout(() => stop || rest(), 200);
  };
  const stitchAll = async () => {
    for (const garment of garments) {
      if (disposed) return;
      await stitch(garment);
      await new Promise((resolve) => setTimeout(resolve, 24));
    }
  };

  /** Hanging straight, wherever the row is. */
  const place = (garment: Garment) => {
    const { p, q, width, height } = garment;
    garment.hanger = garment.left - scroll;
    garment.yaw = garment.turning = garment.pleat = 0;
    for (let j = 0, n = 0; j <= ROWS; j++)
      for (let i = 0; i <= COLS; i++, n += 3) {
        p[n] = garment.hanger + (i / COLS) * width;
        p[n + 1] = top + (j / ROWS) * height;
        p[n + 2] = 0;
      }
    q.set(p);
    garment.active = true;
  };

  const pull = (p: Float32Array, a: number, b: number, length: number, firm: number, slack: number, pinned: boolean) => {
    const dx = p[b] - p[a];
    const dy = p[b + 1] - p[a + 1];
    const dz = p[b + 2] - p[a + 2];
    const far = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
    // Cloth will not stretch, but it does not mind being pushed together.
    const fix = ((far - length) / far) * (far > length ? firm : slack);
    const mine = pinned ? 0 : fix / 2;
    const theirs = fix - mine;
    p[a] += dx * mine;
    p[a + 1] += dy * mine;
    p[a + 2] += dz * mine;
    p[b] -= dx * theirs;
    p[b + 1] -= dy * theirs;
    p[b + 2] -= dz * theirs;
  };

  /** One step of one garment. Returns how far it still is from hanging straight. */
  const simulate = (garment: Garment, goal: number) => {
    const { p, q, width, height, index } = garment;
    const own = 1 + (((index * 37) % 11) / 11 - 0.5) * 0.3; // no two swing alike

    // Hangers further from the hand hear about it later, so the row bunches up and spreads.
    const away = Math.min(4, Math.abs(index - centre));
    const before = garment.hanger;
    const free = away ? approach(garment.hanger, goal, STEP * 1000, 9 * away) : goal;
    const lag = width * 0.08;
    garment.hanger = goal + Math.max(-lag, Math.min(lag, free - goal));
    const speed = (garment.hanger - before) / STEP;
    const lean = Math.max(-TURN, Math.min(TURN, speed * 0.0001));
    garment.turning += ((lean - garment.yaw) * 95 * own - garment.turning * 7.5) * STEP;
    garment.yaw += garment.turning * STEP;
    garment.pleat = approach(garment.pleat, Math.min(PLEAT, Math.abs(speed) * 0.005), STEP * 1000, 110);
    const [cos, sin] = [Math.cos(garment.yaw), Math.sin(garment.yaw)];
    const gather = 1 - (garment.pleat / PLEAT) * 0.025;
    const middle = garment.hanger + width / 2;
    for (let i = 0; i <= COLS; i++) {
      const u = i / COLS - 0.5;
      const fold = garment.pleat * Math.sin(u * 17 + index * 1.7) * (1 - 2 * Math.abs(u) * 0.3);
      pins[i * 2] = middle + u * width * gather * cos - fold * sin;
      pins[i * 2 + 1] = u * width * gather * sin + fold * cos;
    }

    const keep = Math.exp(-(DRAG + Math.min(7, idle * 3.2)) * STEP);
    const gust = Math.min(2000, Math.abs(speed)) * WIND;
    const along = (garment.hanger - before) * (1 - LAG); // most of the way it simply goes along
    const dt2 = STEP * STEP;
    let off = 0;
    for (let j = 0, n = 0; j <= ROWS; j++) {
      const down = j / ROWS;
      const y = top + down * height;
      for (let i = 0; i <= COLS; i++, n += 3) {
        const x = pins[i * 2];
        const z = pins[i * 2 + 1];
        if (!j) {
          q[n] = p[n]; q[n + 1] = p[n + 1]; q[n + 2] = p[n + 2];
          p[n] = x; p[n + 1] = y; p[n + 2] = z;
          continue;
        }
        p[n] += along;
        q[n] += along;
        const px = p[n];
        const py = p[n + 1];
        const pz = p[n + 2];
        const wind = gust * down * Math.sin((i / COLS) * 6.5 + down * 5 - clock * 11 + index * 2.1);
        p[n] += (px - q[n]) * keep + (x - px) * SWAY * own * dt2;
        p[n + 1] += (py - q[n + 1]) * keep + (y - py) * SWAY * own * dt2;
        p[n + 2] += (pz - q[n + 2]) * keep + ((z - pz) * FOLD + wind) * dt2;
        q[n] = px; q[n + 1] = py; q[n + 2] = pz;
        // Whatever happens on the rail, it never swings out further than this.
        const length = down * height;
        p[n] = Math.max(x - length * 0.24, Math.min(x + length * 0.24, p[n]));
        p[n + 1] = Math.max(top + length * 0.92, p[n + 1]);
        p[n + 2] = Math.max(z - length * 0.15, Math.min(z + length * 0.15, p[n + 2]));
        off = Math.max(off, Math.abs(x - px), Math.abs(y - py), Math.abs(z - pz) * 0.4, Math.abs(p[n] - px) * 30);
      }
    }

    if (garment === gripped && grip > 0.01) pinch(garment);

    const across = width / COLS;
    const tall = height / ROWS;
    const slant = Math.hypot(across, tall);
    for (let pass = 0; pass < PASSES; pass++) {
      for (let j = 0; j <= ROWS; j++)
        for (let i = 0; i <= COLS; i++) {
          const a = (j * ACROSS + i) * 3;
          if (j < ROWS) pull(p, a, a + ACROSS * 3, tall, 1, 0.5, !j);
          if (j && i < COLS) pull(p, a, a + 3, across, 0.9, 0.25, false);
          if (j < ROWS && i < COLS) {
            pull(p, a, a + (ACROSS + 1) * 3, slant, 0.22, 0.05, !j);
            pull(p, a + 3, a + ACROSS * 3, slant, 0.22, 0.05, !j);
          }
        }
    }
    return Math.max(off, Math.abs(garment.hanger - goal), Math.abs(garment.yaw) * 200, garment.pleat * 3);
  };

  /** The hand: a patch of cloth pinched towards us, following the cursor. */
  const pinch = ({ p, width, height, hanger }: Garment) => {
    const homeX = hanger + hand.u * width;
    const homeY = top + hand.v * height;
    const far = Math.hypot(hand.x - homeX, hand.y - homeY);
    const soft = far ? (REACH * Math.tanh(far / REACH)) / far : 0;
    const [tx, ty] = [homeX + (hand.x - homeX) * soft, homeY + (hand.y - homeY) * soft];
    for (let j = 1; j <= ROWS; j++)
      for (let i = 0; i <= COLS; i++) {
        const [dx, dy] = [(i / COLS - hand.u) * width, (j / ROWS - hand.v) * height];
        const near = Math.exp(-(dx * dx + dy * dy) / 2600) * grip;
        if (near < 0.02) continue;
        const n = (j * ACROSS + i) * 3;
        p[n] += (tx + dx * 0.94 - p[n]) * near * 0.5;
        p[n + 1] += (ty + dy * 0.94 - p[n + 1]) * near * 0.5;
        p[n + 2] += (18 * near - p[n + 2]) * near * 0.4;
      }
  };

  const render = () => {
    if (!gl) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(at.size, view, canvas.height / (canvas.width / view));
    const shown = garments.filter((g) => g.active && g.texture && g.card.style.visibility !== "hidden");
    // The one in hand on top, then outwards.
    shown.sort((a, b) => Math.abs(b.index - centre) - Math.abs(a.index - centre));
    shown.forEach((garment, layer) => {
      const { p, width, height } = garment;
      const straight = garment.left - scroll;
      const eye = garment.hanger + width / 2;
      const still = calm * calm * (3 - 2 * calm);
      for (let j = 0, n = 0, m = 0; j <= ROWS; j++)
        for (let i = 0; i <= COLS; i++, n += 3, m += 8) {
          const near = DEPTH / (DEPTH - Math.min(300, p[n + 2]));
          const x = eye + (p[n] - eye) * near;
          const y = top + (p[n + 1] - top) * near;
          vertices[m] = x + (straight + (i / COLS) * width - x) * still;
          vertices[m + 1] = y + (top + (j / ROWS) * height - y) * still;
          vertices[m + 2] = p[n + 2];
          vertices[m + 3] = i / COLS;
          vertices[m + 4] = j / ROWS;
          // Facing: across the neighbours left and right, and above and below.
          const l = i ? n - 3 : n;
          const r = i < COLS ? n + 3 : n;
          const u = j ? n - ACROSS * 3 : n;
          const d = j < ROWS ? n + ACROSS * 3 : n;
          const ax = p[r] - p[l];
          const ay = p[r + 1] - p[l + 1];
          const az = p[r + 2] - p[l + 2];
          const bx = p[d] - p[u];
          const by = p[d + 1] - p[u + 1];
          const bz = p[d + 2] - p[u + 2];
          const nx = ay * bz - az * by;
          const ny = az * bx - ax * bz;
          const nz = ax * by - ay * bx;
          const size = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
          vertices[m + 5] = (nx / size) * (1 - still);
          vertices[m + 6] = (ny / size) * (1 - still);
          vertices[m + 7] = nz / size;
        }
      gl!.uniform1f(at.layer, layer);
      gl!.uniform1f(at.opacity, garment.opacity);
      gl!.bindTexture(gl!.TEXTURE_2D, garment.texture);
      film(garment);
      gl!.bufferSubData(gl!.ARRAY_BUFFER, 0, vertices);
      gl!.drawElements(gl!.TRIANGLES, COLS * ROWS * 6, gl!.UNSIGNED_SHORT, 0);
    });
  };

  /** Back to the real pictures. */
  const rest = () => {
    stop?.();
    stop = null;
    canvas.style.visibility = "hidden";
    canvas.style.opacity = "";
    delete rail.dataset.cloth;
    for (const garment of garments) {
      garment.active = false;
      delete garment.card.dataset.cloth;
    }
  };

  const wake = () => {
    idle = 0;
    calm = 0;
    if (stop || !gl || document.querySelector("dialog[open]")) return;
    const now = rail.scrollLeft;
    measure();
    if (!held) {
      // Moved by a wheel, a key or a finger: everything follows the middle of the row.
      const middle = now + view / 2;
      const gap = (g: Garment) => Math.abs(g.left + g.width / 2 - middle);
      centre = garments.reduce((a, b) => (gap(b) < gap(a) ? b : a)).index;
    }
    rail.dataset.cloth = "true"; // no more dimming of neighbours
    canvas.style.opacity = "";
    canvas.style.visibility = "visible";
    carry = 0;
    stop = loop(frame);
  };

  const frame = (_: number, delta: number) => {
    const goal = rail.scrollLeft;
    if (Math.abs(goal - scroll) > view) {
      scroll = goal; // too far to be a movement: simply be there
      for (const garment of garments) if (garment.active) place(garment);
    }
    const from = scroll;
    const most = (RUSH * Math.max(delta, 1)) / 1000;
    const to = held ? goal : from + Math.max(-most, Math.min(most, goal - from));
    for (const garment of garments) {
      const x = garment.left - to;
      const near = x < view + garment.width && x > -2 * garment.width;
      if (near && !garment.active && garment.texture) {
        garment.opacity = parseFloat(getComputedStyle(garment.card).opacity);
        // A project under the cursor is shaded: start from there too.
        const shade = garment.video && getComputedStyle(garment.video.parentElement!, "::after").opacity;
        if (shade) garment.opacity *= 1 - parseFloat(shade);
        place(garment); // where it was before this frame's movement, so it feels the tug
        garment.card.dataset.cloth = "true";
      } else if (!near && garment.active) {
        garment.active = false;
        delete garment.card.dataset.cloth;
      } else if (near && !garment.texture) void stitch(garment);
      garment.opacity = approach(garment.opacity, 1, delta, 70);
    }
    if (Math.abs(to - from) > 0.4 || held) idle = calm = 0;
    else idle += delta / 1000;

    carry += delta / 1000;
    const steps = Math.floor(carry / STEP);
    carry -= steps * STEP;
    let off = steps ? 0 : 99; // how far the most restless one is from rest
    for (let k = 1; k <= steps; k++) {
      clock += STEP;
      grip = approach(grip, held ? 1 : 0, STEP * 1000, held ? 45 : 70);
      const now = from + ((to - from) * k) / steps;
      for (const garment of garments) {
        if (garment.active) off = Math.max(off, simulate(garment, garment.left - now));
      }
    }
    if (steps) scroll = to;
    if (scroll !== goal) idle = 0;
    if (idle > 0.15 && (off < 1.6 || idle > 4 || calm)) calm = Math.min(1, calm + delta / 160);
    render();
    if (calm === 1) rest();
  };

  rail.addEventListener("scroll", wake, { signal, passive: true });
  rail.addEventListener("pointerdown", (event) => {
    const card = (event.target as Element).closest(".card");
    const garment = garments.find((g) => g.card === card);
    if (!garment) return;
    centre = garment.index;
    if (event.pointerType !== "mouse" || event.button) return;
    const box = garment.card.getBoundingClientRect();
    hand.u = (event.clientX - box.left) / box.width;
    hand.v = (event.clientY - box.top) / box.height;
    gripped = garment;
  }, { signal });
  rail.addEventListener("pointermove", (event) => {
    if (!rail.dataset.dragging || !(event.buttons & 1) || !gripped) return;
    const box = rail.getBoundingClientRect();
    hand.x = event.clientX - box.left;
    hand.y = event.clientY - box.top + ABOVE;
    held = true;
    wake();
  }, { signal });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    rail.addEventListener(type, () => (held = false), { signal });
  }

  let timer = setTimeout(() => void prepare(), 900);
  let width = rail.clientWidth;
  const observer = new ResizeObserver(() => {
    if (rail.clientWidth === width || !gl) return;
    width = rail.clientWidth;
    rest();
    measure();
    clearTimeout(timer);
    timer = setTimeout(() => void stitchAll(), 400); // cut again at the new size
  });
  observer.observe(rail);

  return () => {
    disposed = true;
    clearTimeout(timer);
    observer.disconnect();
    controller.abort();
    rest();
    garments.forEach(({ texture }) => gl?.deleteTexture(texture));
  };
}
