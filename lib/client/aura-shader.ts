// Super Saiyan 2 aura. Flames are noise carried along streamlines that follow a
// teardrop silhouette, so every lick rises, narrows and bends towards the tip.
// Three sheets at different speeds give it depth: bright rims, translucent core.

export const AURA_WIDTH = 360; // design px
export const AURA_HEIGHT = 460;
export const BOLTS = 3;
export const BOLT_POINTS = 12;

export const AURA_SHADER = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform float flow, power, burst;
uniform vec2 size;  // visible canvas, design px
uniform float drop; // how far the figure sits below the tile, design px
uniform vec2 bolt[${BOLTS * BOLT_POINTS}];
uniform vec3 boltLife;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  return noise(p) * 0.58 + noise(p * 2.03 + 17.1) * 0.28 + noise(p * 4.1 + 5.7) * 0.14;
}

// x: signed depth into the flame sheet (0 at its edge, about 1 at the core)
// y: the streak pattern inside it
vec2 sheet(vec2 p, float W, float H, float licks, float speed, float seed) {
  float s = clamp(p.y / H, 0.0, 1.0);
  float w = W * (0.70 + 0.30 * smoothstep(0.0, 0.34, s)) * pow(1.0 - s, 0.52) + 2.0;
  float sway = (noise(vec2(p.y * 0.010 - flow * speed * 0.8, seed)) - 0.5) * 34.0 * s;
  float u = (p.x - sway) / w;
  vec2 q = vec2(u * licks + seed * 7.3, p.y * 0.0105 - flow * speed);
  q.x += (noise(q * vec2(0.9, 1.6) + 31.0) - 0.5) * 0.9;
  float n = fbm(q);
  float reach = mix(0.62, 1.25, smoothstep(0.02, 0.75, s));
  float depth = 1.0 - abs(u) + (n - 0.56) * reach * 1.5;
  depth -= smoothstep(0.72, 1.0, p.y / H) * 0.9 + max(p.y / H - 0.94, 0.0) * 14.0;
  float streak = noise(vec2(q.x * 2.6, q.y * 1.3 + 9.0));
  return vec2(depth, streak);
}

void paint(inout vec3 rgb, inout float a, vec2 d, float soft, float core, vec3 edge, vec3 hot, float gain) {
  float body = smoothstep(0.0, soft, d.x);
  float hollow = mix(1.0, core * (0.35 + 1.3 * d.y * d.y), smoothstep(soft * 0.9, soft * 0.9 + 0.62, d.x));
  float k = body * hollow * gain;
  vec3 tint = mix(edge, hot, smoothstep(0.02, soft * 1.5 + 0.12, d.x));
  rgb = rgb * (1.0 - k * 0.45) + tint * k;
  a = a + (1.0 - a) * k * 0.72;
}

float segment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 0.001), 0.0, 1.0));
}

void main() {
  vec2 p = vec2((uv.x - 0.5) * size.x, uv.y * size.y + drop);
  float grow = mix(0.30, 1.0, power) * (1.0 + burst * 0.10);
  float wide = mix(0.72, 1.0, power) * (1.0 + burst * 0.16);

  vec3 rgb = vec3(0.0);
  float a = 0.0;

  // Light thrown on the surroundings.
  float s = clamp(p.y / (345.0 * grow), 0.0, 1.0);
  float hull = 122.0 * wide * pow(1.0 - s, 0.5) + 6.0;
  float away = max(abs(p.x) - hull * 0.8, 0.0);
  float halo = exp(-away / 26.0) * (1.0 - smoothstep(0.75, 1.0, s)) * power;
  rgb += vec3(1.0, 0.62, 0.10) * halo * 0.34;
  a += halo * 0.12;

  paint(rgb, a, sheet(p, 138.0 * wide, 348.0 * grow, 2.1, 1.05, 1.0), 0.34, 0.22,
        vec3(1.0, 0.50, 0.04), vec3(1.0, 0.76, 0.16), 0.72);
  paint(rgb, a, sheet(p, 126.0 * wide, 326.0 * grow, 2.7, 1.45, 4.0), 0.20, 0.20,
        vec3(1.0, 0.70, 0.08), vec3(1.0, 0.92, 0.42), 0.88);
  paint(rgb, a, sheet(p, 110.0 * wide, 296.0 * grow, 3.3, 1.95, 8.0), 0.15, 0.24,
        vec3(1.0, 0.86, 0.30), vec3(1.0, 0.99, 0.84), 0.80);

  // Sparks: tiny, soft, quick.
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 g = vec2(p.x / 30.0 + fi * 0.5, p.y / 46.0 - flow * (1.7 + fi * 0.6));
    vec2 id = floor(g);
    float h = hash(id + fi * 19.0);
    vec2 at = vec2(0.25 + 0.5 * hash(id + 3.0), 0.5);
    vec2 r = (fract(g) - at) * vec2(30.0, 46.0) * vec2(1.0, 0.45);
    float glow = exp(-dot(r, r) / 1.6) + 0.22 * exp(-dot(r, r) / 14.0);
    rgb += vec3(1.0, 0.90, 0.55) * glow * step(0.72, h) * power * exp(-away / 16.0) * (1.0 - smoothstep(0.6, 0.95, s));
  }

  // Electricity: jagged paths come from the CPU, the glow happens here.
  for (int b = 0; b < ${BOLTS}; b++) {
    float life = boltLife[b];
    if (life <= 0.0) continue;
    float d = 1e3;
    float thick = 1.0;
    for (int i = 0; i < ${BOLT_POINTS - 1}; i++) {
      int k = b * ${BOLT_POINTS} + i;
      float seg = segment(p, bolt[k], bolt[k + 1]);
      if (seg < d) {
        d = seg;
        thick = 1.0 - 0.75 * abs(float(i) / ${BOLT_POINTS - 2}.0 * 2.0 - 1.0);
      }
    }
    float line = smoothstep(1.5 * thick + 0.5, 0.35 * thick, d);
    float glow = exp(-d / 3.2) * 0.75 + exp(-d / 13.0) * 0.28;
    rgb = mix(rgb, vec3(0.93, 0.99, 1.0), line * life);
    rgb += vec3(0.22, 0.58, 1.0) * glow * life;
    a = max(a, max(line, glow * 0.5) * life);
  }

  rgb *= 1.0 + burst * 0.55;
  float edge = smoothstep(0.0, 34.0, size.x * 0.5 - abs(p.x)) * smoothstep(0.0, 40.0, size.y + drop - p.y);
  color = vec4(rgb, clamp(a, 0.0, 1.0)) * edge;
}`;

/** A jagged path hugging one side of the figure, by midpoint displacement. */
export function strike(points: Float32Array, index: number) {
  const side = Math.random() < 0.5 ? -1 : 1;
  const y = 40 + Math.random() * 190;
  const length = 70 + Math.random() * 90;
  const outX = side * (72 + Math.random() * 42);
  const path: [number, number][] = [
    [outX, y],
    [outX * (0.75 + Math.random() * 0.5), y + length],
  ];
  let jitter = length * 0.24;
  while (path.length < BOLT_POINTS) {
    for (let i = path.length - 1; i > 0 && path.length < BOLT_POINTS; i--) {
      const [ax, ay] = path[i - 1];
      const [bx, by] = path[i];
      path.splice(i, 0, [
        (ax + bx) / 2 + (Math.random() - 0.5) * 2 * jitter,
        (ay + by) / 2 + (Math.random() - 0.5) * jitter * 0.7,
      ]);
    }
    jitter *= 0.6;
  }
  path.forEach(([px, py], i) => {
    points[(index * BOLT_POINTS + i) * 2] = px;
    points[(index * BOLT_POINTS + i) * 2 + 1] = py;
  });
}
