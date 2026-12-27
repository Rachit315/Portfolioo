// Turns the pages of a booklet like paper. The sheet in hand is bent around a roller
// that travels across the page: flat before it, curled over it, face down behind it.
// All the bending is done by the graphics card, and only while a page is moving; at
// rest the ordinary pictures are on screen and this draws nothing.

import { linked } from "./gl";
import { loop } from "./motion";

const COLS = 90;
const ROWS = 36;
const TILT = 0.24; // radians: a turn starts from the bottom corner
const PEEK_TILT = 0.72;
const PULL = 6.8; // how briskly a page let go of turns, per s
const HURRY = 15; // the same, with more turns waiting
const FOLLOW = 45; // ms the paper trails the hand by

const VERTEX = `#version 300 es
in vec2 uv;
uniform vec2 view, origin, size, dir;
uniform float axis, radius, sheet;
out vec2 at;
const float PI = 3.14159265;
void main() {
  at = uv;
  vec2 p = uv * size;
  float d = dot(p - vec2(axis, size.y * 0.5), dir);
  float z = 0.0;
  if (sheet > 0.5 && d > 0.0) {
    float bend = min(d / radius, PI);
    float along = bend < PI ? radius * sin(bend) : PI * radius - d;
    z = radius * (1.0 - cos(bend));
    p += dir * (along - d);
  }
  vec2 q = origin + p - view * 0.5;
  q *= 2600.0 / (2600.0 - z); // nearer the eye, a little larger
  gl_Position = vec4(q.x / view.x * 2.0, -q.y / view.y * 2.0, 0.5 - z / 2000.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D picture;
uniform vec2 size, dir;
uniform float axis, radius, sheet, lift;
out vec4 color;
const float PI = 3.14159265;
void main() {
  vec2 p = at * size;
  float d = dot(p - vec2(axis, size.y * 0.5), dir);
  if (sheet < 0.5) { // the shadow on the page below
    float a = d > 0.0 ? 0.42 * exp(-max(d - radius, 0.0) / (radius * 1.1)) * lift : 0.0;
    color = vec4(0.0, 0.0, 0.0, a);
    return;
  }
  vec3 c = texture(picture, at).rgb;
  float bend = clamp(d / radius, 0.0, PI);
  if (gl_FrontFacing) {
    float s = sin(min(bend, PI * 0.5));
    c *= 1.0 - 0.34 * s * s;
    // The part already turned hovers over this one: shade around its edge.
    vec2 over = p + dir * (PI * radius - 2.0 * min(d, 0.0));
    vec2 out2 = max(max(-over, over - size), 0.0);
    c *= 1.0 - 0.3 * lift * (1.0 - s) * exp(-length(out2) / (radius * 0.9));
  } else {
    vec3 paper = vec3(0.955, 0.95, 0.94);
    c = mix(paper, c, 0.1); // the print shows through, faintly
    float t = clamp((bend - PI * 0.5) / (PI * 0.5), 0.0, 1.0);
    c *= mix(0.66, 1.0, smoothstep(0.0, 0.75, t)) - 0.05 * smoothstep(0.75, 1.0, t);
  }
  color = vec4(c, 1.0);
}`;

type Options = {
  canvas: HTMLCanvasElement; // covers the screen
  sheet: HTMLElement; // where the page lies
  count: number;
  picture: (index: number) => HTMLImageElement | null;
  /** Put this page on screen, under the one in hand. */
  onShow: (index: number) => void;
  /** The page the reader is on, or on the way to. */
  onPage: (index: number) => void;
};

export type Book = ReturnType<typeof openBook>;

/** Without WebGL, or with `still`, pages change without turning. */
export function openBook({ canvas, sheet, count, picture, onShow, onPage }: Options, still: boolean) {
  const gl = still
    ? null
    : canvas.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "high-performance" });
  const at: Record<string, WebGLUniformLocation | null> = {};
  const textures = new Map<number, WebGLTexture | Promise<void>>();
  let live = false;
  let disposed = false;
  let page = 0; // lying open
  let goal = 0; // where the waiting turns lead
  // The sheet in motion is always the earlier of the two pages: it lies on top.
  let turning: { top: number; to: "over" | "back" | "hand" | "peek" } | null = null;
  let axis = 0;
  let speed = 0; // px per s
  let tilt = TILT;
  let wanted = 0; // the hand
  let stop: (() => void) | null = null;
  let settle = 0;
  let version = 0; // of the measurements
  let W = 1;
  let H = 1;
  let left = 0;
  let top = 0;
  let view = [1, 1];

  /** Compiled in the background. Until it is done, pages change without turning. */
  const setUp = async (gl: WebGL2RenderingContext) => {
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, "uv");
    if (!(await linked(gl, program)) || disposed) {
      if (!disposed && !gl.isContextLost()) console.error(gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);
    for (const name of ["view", "origin", "size", "dir", "axis", "radius", "sheet", "lift"]) {
      at[name] = gl.getUniformLocation(program, name);
    }
    const points = new Float32Array((COLS + 1) * (ROWS + 1) * 2);
    for (let y = 0, i = 0; y <= ROWS; y++) {
      for (let x = 0; x <= COLS; x++) {
        points[i++] = x / COLS;
        points[i++] = y / ROWS;
      }
    }
    const order = new Uint16Array(COLS * ROWS * 6);
    for (let y = 0, i = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++, i += 6) {
        const a = y * (COLS + 1) + x;
        const b = a + COLS + 1;
        order.set([a, b, a + 1, a + 1, b, b + 1], i);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    live = true;
  };

  const start = () => W + (H / 2) * Math.abs(Math.tan(tilt)); // lying flat
  const end = () => -left - W * 0.12; // gone past the edge of the screen
  const ready = (index: number) => live && !gl!.isContextLost() && textures.get(index) instanceof WebGLTexture;

  /** Uploads a page ahead of time, at exactly the size it is shown. */
  const load = (index: number) => {
    if (!gl || disposed || index < 0 || index >= count) return Promise.resolve();
    const known = textures.get(index);
    if (known) return known instanceof WebGLTexture ? Promise.resolve() : known;
    const mine = version;
    const work = (async () => {
      const image = picture(index);
      if (!image) throw new Error("not here yet");
      await image.decode();
      const width = Math.min(canvas.width / view[0], 2) * W;
      let bitmap: ImageBitmap | HTMLImageElement = image;
      try {
        bitmap = await createImageBitmap(image, {
          resizeWidth: Math.round(width),
          resizeHeight: Math.round((width * H) / W),
          resizeQuality: "high",
        });
      } catch {}
      if (disposed || mine !== version) return;
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if ("close" in bitmap) bitmap.close();
      textures.set(index, texture);
    })().catch(() => {
      if (mine === version) textures.delete(index); // asked for again next time
    });
    textures.set(index, work);
    return work;
  };

  /** Everything the next turn could need, whichever way it goes. */
  const prepare = async () => {
    for (const [index, texture] of textures) {
      if (Math.abs(index - page) > 2 && texture instanceof WebGLTexture) {
        gl!.deleteTexture(texture);
        textures.delete(index);
      }
    }
    for (const index of [page, page - 1, page + 1]) await load(index);
  };

  const measure = () => {
    const box = sheet.getBoundingClientRect();
    const px = Math.min(window.devicePixelRatio || 1, 2);
    W = box.width;
    H = box.height;
    left = box.left;
    top = box.top;
    view = [canvas.clientWidth, canvas.clientHeight];
    canvas.width = Math.round(view[0] * px);
    canvas.height = Math.round(view[1] * px);
    gl?.viewport(0, 0, canvas.width, canvas.height);
  };

  const draw = () => {
    if (!gl || !turning) return;
    const flat = start();
    const lifted = Math.max(0, flat - axis);
    const lean = tilt * Math.min(1, Math.max(0, axis / W)); // square to the page by the end
    const radius = W * (0.03 + 0.055 * Math.min(1, lifted / (W * 0.5)));
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, textures.get(turning.top) as WebGLTexture);
    gl.uniform2f(at.view, view[0], view[1]);
    gl.uniform2f(at.origin, left, top);
    gl.uniform2f(at.size, W, H);
    gl.uniform2f(at.dir, Math.cos(lean), Math.sin(lean));
    gl.uniform1f(at.axis, axis);
    gl.uniform1f(at.radius, radius);
    gl.uniform1f(at.lift, Math.min(1, lifted / (W * 0.08)));
    gl.enable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.uniform1f(at.sheet, 0);
    gl.drawElements(gl.TRIANGLES, COLS * ROWS * 6, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.uniform1f(at.sheet, 1);
    gl.drawElements(gl.TRIANGLES, COLS * ROWS * 6, gl.UNSIGNED_SHORT, 0);
  };

  const finish = (now: number) => {
    stop?.();
    stop = null;
    turning = null;
    page = now;
    onShow(page);
    // The picture gets two frames to appear before the sheet above it goes.
    settle = requestAnimationFrame(() => {
      settle = requestAnimationFrame(() => {
        canvas.style.visibility = "hidden";
        settle = 0;
      });
    });
    void prepare();
    if (goal !== page) void go();
  };

  const run = () => {
    stop ??= loop((_, delta) => {
      if (!turning) return;
      const dt = Math.min(delta, 34) / 1000;
      if (!dt) return; // a first frame can arrive with no time passed
      if (turning.to === "hand") {
        const before = axis;
        axis += (wanted - axis) * (1 - Math.exp((-dt * 1000) / FOLLOW));
        speed = speed * 0.6 + ((axis - before) / dt) * 0.4;
      } else {
        // A spring with no bounce, aimed a little past the end so it arrives moving.
        const target =
          turning.to === "over" ? end() - W * 0.3 : turning.to === "back" ? start() + W * 0.03 : start() - W * 0.1;
        const pull = goal !== (turning.to === "over" ? turning.top + 1 : turning.top) ? HURRY : PULL;
        if (turning.to === "over") tilt += (TILT - tilt) * (1 - Math.exp(-dt * 6));
        for (let i = 0; i < 4; i++) {
          speed += (pull * pull * (target - axis) - 2 * pull * speed) * (dt / 4);
          axis += speed * (dt / 4);
        }
        if (turning.to === "over" && axis <= end()) return finish(turning.top + 1);
        if (turning.to === "back" && axis >= start()) return finish(turning.top);
      }
      draw();
    });
  };

  /** Takes hold of a sheet that is lying flat, or already turned. */
  const lift = (sheetIndex: number, from: "flat" | "turned", lean: number) => {
    tilt = lean;
    turning = { top: sheetIndex, to: "hand" };
    axis = from === "flat" ? start() : end();
    speed = 0;
    cancelAnimationFrame(settle);
    settle = 0;
    draw();
    canvas.style.visibility = "visible";
    if (from === "flat") onShow(sheetIndex + 1); // seen only once the sheet above it lifts
    run();
  };

  /** Starts the next waiting turn. */
  let waiting = false;
  const go = async () => {
    if (waiting || disposed) return;
    if (turning) {
      // Changing one's mind halfway turns the same sheet back.
      if (turning.to !== "hand") turning.to = goal > turning.top ? "over" : "back";
      return;
    }
    if (goal === page) return;
    const forward = goal > page;
    const sheetIndex = forward ? page : page - 1;
    if (gl && !ready(sheetIndex)) {
      waiting = true;
      await Promise.race([load(sheetIndex), new Promise((done) => setTimeout(done, 900))]);
      waiting = false;
      if (disposed || turning) return;
    }
    if (!gl || !ready(sheetIndex)) return finish(goal);
    lift(sheetIndex, forward ? "flat" : "turned", TILT);
    turning!.to = forward ? "over" : "back";
  };

  const step = (by: 1 | -1) => {
    const next = Math.min(count - 1, Math.max(0, goal + by));
    if (next === goal || turning?.to === "hand") return;
    goal = next;
    onPage(goal);
    void go();
  };

  // A hand on the page. `x` and `y` are on screen.
  let grab: { x: number; y: number; last: number; time: number; pace: number } | null = null;
  const smooth = (t: number) => {
    const k = Math.min(1, Math.max(0, t));
    return k * k * (3 - 2 * k);
  };

  measure();
  void prepare();
  if (gl) void setUp(gl);

  return {
    step,
    /** The bottom corner lifts a little: there is more underneath. */
    peek(on: boolean) {
      if (!gl) return;
      if (on && !turning && !waiting && page < count - 1 && ready(page)) {
        lift(page, "flat", PEEK_TILT);
        turning!.to = "peek";
      } else if (!on && turning?.to === "peek") {
        turning.to = "back";
      }
    },
    /** Returns whether there is a page to turn that way. */
    grab(x: number, y: number, by: 1 | -1) {
      if (!gl || waiting) return false;
      if (turning && (turning.top !== page || turning.to === "over" || goal !== page || by < 0)) return false;
      const sheetIndex = by > 0 ? page : page - 1;
      if (sheetIndex < 0 || sheetIndex > count - 2) return false;
      if (!ready(sheetIndex)) return false;
      if (!turning) {
        const lean = (Math.min(1, Math.max(0, (y - top) / H)) - 0.5) * 0.6;
        lift(sheetIndex, by > 0 ? "flat" : "turned", by > 0 ? lean : TILT);
      }
      turning!.to = "hand";
      // Held somewhere on the page, however far out the finger is.
      grab = { x, y, last: x, time: performance.now(), pace: 0 };
      wanted = axis;
      return true;
    },
    drag(x: number) {
      if (!grab || !turning) return;
      const now = performance.now();
      const pace = (x - grab.last) / Math.max(1, now - grab.time);
      grab.pace = grab.pace * 0.5 + pace * 0.5;
      grab.last = x;
      grab.time = now;
      const p = x - left;
      if (turning.top === page) {
        const g = Math.min(W, grab.x - left);
        const pulled = grab.x - x;
        const under = (Math.min(p, g) + g - W * 0.2) / 2; // keeps the paper under the finger
        wanted = start() + (under - start()) * smooth(pulled / (W * 0.22));
      } else {
        wanted = end() + (p + W * 0.12 - end()) * smooth((x - grab.x) / (W * 0.22));
      }
    },
    release() {
      if (!grab || !turning) return;
      const { pace, time, x, last } = grab;
      grab = null;
      const flick = performance.now() - time < 90 ? pace : 0; // px per ms
      const forward = turning.top === page;
      const far = Math.abs(last - x) > W * 0.3;
      const turn = forward ? flick < -0.25 || (far && flick < 0.15) : flick > 0.25 || (far && flick > -0.15);
      goal = turn ? page + (forward ? 1 : -1) : page;
      onPage(goal);
      turning.to = forward === turn ? "over" : "back";
    },
    /** The screen changed size: whatever is in hand is put down. */
    resize() {
      version++;
      for (const texture of textures.values()) if (texture instanceof WebGLTexture) gl!.deleteTexture(texture);
      textures.clear();
      measure();
      grab = null;
      if (turning) finish(goal);
      else void prepare();
    },
    close() {
      disposed = true;
      stop?.();
      cancelAnimationFrame(settle);
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
