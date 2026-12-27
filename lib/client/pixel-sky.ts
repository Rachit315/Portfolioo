// Rebuilds /assets/sky-cells.webp, the sky at one pixel a cell, as live pixel art. The picture is four flat colours
// on a 168 x 356 grid (5 px per cell), so it can be read back exactly, split
// into layers, and dithered again every frame while the clouds move.

export const SOURCE = { width: 168, height: 356, cell: 5 };

const DEEP = 0;
const MID = 1;
const LIGHT = 2;
const DARK = 3;
const PALETTE = [
  [0x21, 0x3a, 0xa8],
  [0x4a, 0x7d, 0xcb],
  [0xc4, 0xd2, 0xde],
  [0x33, 0x33, 0x4a],
];
const { width: W, height: H } = SOURCE;
const CLOUD_PERIOD = 214; // cells before the cloud bank comes round again
const HAZE_FROM = 292; // below this row, light pixels are horizon haze

/** Light cells that never move: the horizon haze and the sunlit edge of the pole. */
const isFixedLight = (x: number, y: number) => y >= HAZE_FROM || (y >= 268 && x >= 84 && x <= 102);

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const NOISE = 64;
const lattice = Float32Array.from({ length: NOISE * NOISE }, (_, i) => hash(i % NOISE, (i / NOISE) | 0));
function noise(x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const m = NOISE - 1;
  const a = (yi & m) * NOISE;
  const b = ((yi + 1) & m) * NOISE;
  const x0 = xi & m;
  const x1 = (xi + 1) & m;
  const top = lattice[a + x0] + (lattice[a + x1] - lattice[a + x0]) * u;
  const low = lattice[b + x0] + (lattice[b + x1] - lattice[b + x0]) * u;
  return top + (low - top) * v;
}

/** Mean of `value` over a box, counting only cells where `weight` is set. */
function boxMean(value: Float32Array, weight: Float32Array, radius: number) {
  const sum = (source: (i: number) => number) => {
    const table = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) {
      let run = 0;
      for (let x = 0; x < W; x++) {
        run += source(y * W + x);
        table[(y + 1) * (W + 1) + x + 1] = table[y * (W + 1) + x + 1] + run;
      }
    }
    return table;
  };
  const values = sum((i) => value[i] * weight[i]);
  const weights = sum((i) => weight[i]);
  const out = new Float32Array(W * H).fill(-1);
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - radius) * (W + 1);
    const y1 = Math.min(H, y + radius + 1) * (W + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(W, x + radius + 1);
      const area = (t: Float64Array) => t[y1 + x1] - t[y1 + x0] - t[y0 + x1] + t[y0 + x0];
      const w = area(weights);
      if (w > 0.5) out[y * W + x] = area(values) / w;
    }
  }
  return out;
}

export type SkyLayers = ReturnType<typeof readLayers>;

export function readLayers(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);

  const cells = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const at = (y * canvas.width + x) * 4;
      let best = Infinity;
      PALETTE.forEach(([r, g, b], index) => {
        const d = (data[at] - r) ** 2 + (data[at + 1] - g) ** 2 + (data[at + 2] - b) ** 2;
        if (d < best) {
          best = d;
          cells[y * W + x] = index;
        }
      });
    }
  }

  const is = (test: (cell: number, x: number, y: number) => boolean) =>
    Float32Array.from(cells, (cell, i) => (test(cell, i % W, (i / W) | 0) ? 1 : 0));
  const all = new Float32Array(W * H).fill(1);

  // Cloud: fill the gaps the pole and wires cut through it, so it can slide out
  // from behind them.
  const light = is((cell, x, y) => cell === LIGHT && !isFixedLight(x, y));
  const notDark = is((cell) => cell !== DARK);
  const around = boxMean(light, notDark, 6);
  const solid = light.map((v, i) => (cells[i] === DARK && !isFixedLight(i % W, (i / W) | 0) ? +(around[i] > 0.55) : v));
  const cloud = boxMean(solid, all, 1);

  // Sky: how much mid blue each area holds, ignoring whatever stands in front.
  const mid = is((cell) => cell === MID);
  const open = is((cell) => cell === MID || cell === DEEP);
  const fine = boxMean(mid, open, 2);
  const wide = boxMean(mid, open, 9);
  const widest = boxMean(mid, open, 45);
  const sky = fine.map((v, i) => {
    const covered = around[i] > 0.4;
    if (!covered && v >= 0) return v;
    return wide[i] >= 0 && !covered ? wide[i] : Math.max(0, widest[i]);
  });

  const haze = boxMean(is((cell, x, y) => cell === LIGHT && isFixedLight(x, y)), all, 1);
  // Deep-blue dashes inside a solid mid-blue area are the thin cables.
  const cable = Uint8Array.from(cells, (cell, i) => (cell === DEEP && wide[i] > 0.72 ? 1 : 0));
  const dark = Uint8Array.from(cells, (cell) => (cell === DARK ? 1 : 0));
  return { cloud, sky, haze, cable, dark };
}

export type SkyView = {
  /** Output cells. */
  columns: number;
  rows: number;
  /** Source cells per output cell, and the source position of the top-left. */
  step: number;
  left: number;
  top: number;
};

export function paintSky(
  out: ImageData,
  layers: SkyLayers,
  view: SkyView,
  seconds: number,
  reveal: number,
  pointer: { x: number; y: number; on: number }, // output cells
) {
  const { columns, rows, step, left, top } = view;
  const pixels = new Uint32Array(out.data.buffer);
  const color = PALETTE.map(([r, g, b]) => (255 << 24) | (b << 16) | (g << 8) | r);
  // Whole-cell shifts: pixel art never sits between pixels.
  const near = Math.floor(seconds * 7);
  const far = Math.floor(seconds * 2.5);
  const reach = 16 / step;

  const sampleCloud = (x: number, y: number) => {
    const wrapped = ((x % CLOUD_PERIOD) + CLOUD_PERIOD) % CLOUD_PERIOD;
    if (wrapped >= W || y < 0 || y >= H) return 0;
    return layers.cloud[y * W + (wrapped | 0)];
  };

  for (let row = 0; row < rows; row++) {
    const sy = Math.min(H - 1, Math.max(0, Math.floor(top + (row + 0.5) * step)));
    for (let column = 0; column < columns; column++) {
      const sx = Math.min(W - 1, Math.max(0, Math.floor(left + (column + 0.5) * step)));
      const at = sy * W + sx;
      const threshold = BAYER[(row & 3) * 4 + (column & 3)];

      // Haze slides slowly through the dithered sky.
      let mid = layers.sky[at];
      const drift = noise(sx * 0.045 - seconds * 0.22, sy * 0.09 + seconds * 0.05);
      if (mid > 0.02 && mid < 0.98) mid += (drift - 0.5) * 0.42;
      mid += sampleCloud(sx * 1.7 - far + 60, Math.floor(sy * 1.9 - 70)) * 0.4;
      let cell = mid > threshold ? MID : DEEP;

      if (layers.haze[at] > threshold * 0.98) cell = LIGHT;
      if (layers.cable[at]) cell = DEEP;

      // The cloud keeps its shape but its edge boils a little as it travels.
      let body = sampleCloud(sx - near, sy);
      if (body > 0.02 || pointer.on > 0.02) {
        if (body > 0.02 && body < 0.98) {
          body += (noise((sx - near) * 0.35 + seconds * 0.5, sy * 0.35 - seconds * 0.35) - 0.5) * 0.7;
        }
        if (pointer.on > 0.02) {
          // The cursor blows a dithered hole in it.
          const d = Math.hypot(column - pointer.x, row - pointer.y) / reach;
          if (d < 1) body -= (1 - d) * 1.5 * pointer.on * threshold * 1.6;
        }
        if (body > 0.5) cell = LIGHT;
      }

      // Keep one-cell-wide wires even when several source cells share one output cell.
      if (layers.dark[at] || (step > 1.15 && sx + 1 < W && sy + 1 < H && layers.dark[at + W])) cell = DARK;

      if (reveal < 1) {
        const arrive = reveal * 1.6 - (1 - row / rows) * 0.6;
        if (arrive < threshold) cell = DEEP;
      }
      pixels[row * out.width + column] = color[cell];
    }
  }
}
