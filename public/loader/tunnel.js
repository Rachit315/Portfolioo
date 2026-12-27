// The loading screen: a flight through the designs, slow at first, then faster, and out
// the other side as the page is ready. It runs in a worker with a canvas of its own, so
// the page starting up behind it cannot make it stutter. Where that is not possible the
// same file runs in the page.
(() => {
  const DESIGNS = 32; // /loader/1-260.webp and 1-400.webp, and so on
  const OUT_MS = 1050; // the last stretch, past the last of the cards
  const LEAD_MS = 260; // into it, when the page starts to follow
  const FAR = 7; // how deep the tunnel is, in distances from the eye to the screen
  const SLOW_FRAME = 21; // ms; a screen that keeps taking longer is drawn a little softer

  const clamp = (t) => Math.min(1, Math.max(0, t));
  const mix = (a, b, t) => a + (b - a) * t;

  // A card is four corners, turned and placed here. Its edges are smoothed as it is
  // coloured in, which costs far less than smoothing the whole picture four times over.
  const VERTEX = `#version 300 es
  in vec2 corner;
  uniform vec2 size, screen;
  uniform vec3 place;
  uniform mat3 turn;
  uniform float eye;
  out vec2 at;
  void main() {
    at = corner + 0.5;
    vec3 v = turn * vec3(corner * size, 0.0) + place;
    gl_Position = vec4(v.x * 2.0 / screen.x, -v.y * 2.0 / screen.y, 0.0, (eye - v.z) / eye);
  }`;
  const FRAGMENT = `#version 300 es
  precision mediump float;
  in highp vec2 at;
  uniform sampler2D picture;
  uniform float shade, alpha;
  out vec4 color;
  void main() {
    vec2 edge = min(at, 1.0 - at) / max(fwidth(at), vec2(1e-5));
    color = vec4(texture(picture, at).rgb * shade, 1.0) * alpha * clamp(min(edge.x, edge.y), 0.0, 1.0);
  }`;

  function tunnel(canvas, { least, plain, send, origin = "" }) {
    const gl = canvas.getContext("webgl2", {
      alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: "high-performance",
    });
    if (!gl) {
      // An old browser: nobody is kept waiting for what it cannot show.
      setTimeout(() => send("gone"));
      return { size() {}, goal() {} };
    }
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program); // compiles while the first pictures are on their way
    let to = null;
    const start = () => {
      gl.useProgram(program);
      to = Object.fromEntries(["size", "screen", "place", "turn", "eye", "shade", "alpha"].map((name) => [name, gl.getUniformLocation(program, name)]));
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
      const corner = gl.getAttribLocation(program, "corner");
      gl.enableVertexAttribArray(corner);
      gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    };

    let W = 0; // the screen
    let H = 0;
    let sharpness = 1; // of the drawing, against the screen
    let eye = 0;
    let tall = false;
    let cardW = 0;
    let cards = [];
    let designs = 0;
    const waiting = []; // decoded, not yet handed to the graphics card
    const pictures = []; // { texture, at }, in the order they came
    let asked = false;
    let settled = false; // every picture has come, or never will
    let goal = 0; // how much has really loaded
    let value = 0;
    let startedAt = 0;
    let last = 0;
    let outAt = 0;
    let left = false;
    let over = false;
    let id = 0;
    let flown = 0; // seconds in flight; a stall is not counted, so nothing jumps after one
    let slow = 0; // a running average of the time between frames

    /** Each card keeps its own place around the tunnel for the whole flight. */
    const deal = () => {
      const count = tall ? 22 : 30;
      const spread = [W * (tall ? 0.46 : 0.4), H * (tall ? 0.36 : 0.44)];
      return Array.from({ length: count }, (_, k) => ({
        k, offset: k / count, wide: 1 + ((k * 5) % 4) * 0.13, swing: 0.16 * Math.sin(k * 1.7), spread,
        lap: -1, x: 0, y: 0, turn: new Float32Array(9), t: 0, z: 0,
      }));
    };
    /** Where it hangs, and how it leans towards the middle. New on every lap. */
    const hang = (card, lap) => {
      card.lap = lap;
      const a = card.k * 2.39996 + lap;
      const [cx, sx] = [Math.cos(Math.sin(a) * 0.38), Math.sin(Math.sin(a) * 0.38)];
      const [cy, sy] = [Math.cos(-Math.cos(a) * 0.5), Math.sin(-Math.cos(a) * 0.5)];
      const [cz, sz] = [Math.cos(card.swing), Math.sin(card.swing)];
      card.x = Math.cos(a) * card.spread[0] * card.wide;
      card.y = Math.sin(a) * card.spread[1] * card.wide;
      card.turn.set([
        cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx,
        cx * sz, cx * cz, -sx,
        -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx,
      ]);
    };

    const upload = (bitmap) => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      gl.generateMipmap(gl.TEXTURE_2D); // most cards are far away, and small
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      bitmap.close();
      pictures.push({ texture, at: performance.now() });
    };

    const fetchAll = async () => {
      asked = true;
      const order = Array.from({ length: DESIGNS }, (_, i) => i + 1);
      for (let i = DESIGNS - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      const width = tall ? 260 : 400;
      const get = async (n, i) => {
        const response = await fetch(`${origin}/loader/${n}-${width}.webp`, { priority: i < 8 ? "high" : "low" });
        if (response.ok) waiting.push(await createImageBitmap(await response.blob()));
      };
      await Promise.allSettled(order.slice(0, designs).map(get));
      settled = true;
    };

    const fit = () => {
      canvas.width = Math.round(W * sharpness);
      canvas.height = Math.round(H * sharpness);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const finish = () => {
      if (over) return;
      over = true;
      cancelAnimationFrame(id);
      send("gone");
      gl.getExtension("WEBGL_lose_context")?.loseContext(); // gives its memory back now
    };

    /** Far to near, so near ones cover far ones. Whatever is off the screen is not drawn. */
    const draw = (now, age, travel, e) => {
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(to.screen, W, H);
      gl.uniform1f(to.eye, eye);
      gl.uniform2f(to.size, cardW, cardW * 1.25);
      for (const card of cards) {
        const way = card.offset + travel;
        const lap = Math.floor(way);
        card.t = way - lap; // 0 far away, 1 past us
        if (lap === card.lap) continue;
        // On the way out nobody new joins.
        if (e > 0) card.t = -1;
        else hang(card, lap);
      }
      cards.sort((a, b) => a.t - b.t);
      const whole = clamp(age / 500) * (plain ? 1 - e : 1);
      const reach = cardW * 0.82; // half a card, corner to corner
      for (const card of cards) {
        const { t } = card;
        if (t < 0) continue;
        const picture = pictures[(card.k * 7 + card.lap * 13) % designs] ?? (settled ? pictures[card.k % pictures.length] : null);
        if (!picture) continue;
        const alpha = clamp(t * 7) * clamp((1 - t) * 16) * clamp((now - picture.at) / 350) * whole;
        if (alpha < 0.004) continue;
        const z = mix(-FAR * eye, eye * 0.93, 1 - (1 - t) ** 1.15);
        const near = eye / (eye - z);
        if ((Math.abs(card.x) - reach) * near > W * 0.5 + 2 || (Math.abs(card.y) - reach) * near > H * 0.5 + 2) continue;
        gl.uniform3f(to.place, card.x, card.y, z);
        gl.uniformMatrix3fv(to.turn, true, card.turn);
        gl.uniform1f(to.shade, clamp(t * 2.1 + 0.08));
        gl.uniform1f(to.alpha, alpha);
        gl.bindTexture(gl.TEXTURE_2D, picture.texture);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    };

    const frame = (now) => {
      id = requestAnimationFrame(frame);
      if (waiting.length) upload(waiting.shift()); // one a frame, so none is felt
      if (!W || pictures.length < 4) {
        if (settled && !waiting.length && pictures.length < 4) finish(); // nothing to show
        return;
      }
      if (!to) start();
      if (!startedAt) startedAt = last = now;
      const step = now - last;
      const delta = Math.min(step, 60);
      last = now;
      const age = now - startedAt;
      flown += Math.min(step, 40) / 1000;

      // One long frame is somebody else's doing. Many in a row are ours.
      if (step < 100) slow = slow ? slow * 0.9 + step * 0.1 : step;
      if (slow > SLOW_FRAME && age > 700 && sharpness > 0.5 && !outAt) {
        sharpness *= 0.75;
        slow = 0;
        fit();
      }

      // Never ahead of its least time, never quite still, and only full once all is in.
      const ready = goal >= 100 && (settled || age > least + 4000);
      const pace = 100 * Math.min(1, age / least);
      const drift = 86 * (1 - Math.exp(-age / 4200));
      const target = Math.min(pace, ready ? 100 : Math.min(94, Math.max(goal * 0.94, drift)));
      value = Math.max(value, value + (target - value) * (1 - Math.exp(-delta / 160)));
      if (ready && pace === 100) value = Math.min(100, value + delta * 0.012);
      const p = value / 100;
      if (p === 1 && !outAt) {
        outAt = now;
      }

      const gone = outAt ? now - outAt : 0;
      const e = Math.min(1, gone / OUT_MS);
      if (outAt && !left && gone >= LEAD_MS) {
        left = true;
        send("leaving");
      }
      draw(now, age, plain ? 0.4 : flown * 0.105 + p ** 3 * 0.75 + e * e * 1.25, e);
      if (e === 1) finish();
    };
    id = requestAnimationFrame(frame);

    return {
      size(width, height) {
        [W, H] = [width, height];
        eye = Math.max(W, H) * 1.25;
        tall = H > W;
        cardW = Math.min(W, H) * (tall ? 0.4 : 0.36);
        cards = deal();
        if (!designs) designs = cards.length;
        fit();
        if (!asked) void fetchAll();
      },
      goal(next) {
        goal = Math.max(goal, next);
      },
    };
  }

  if (typeof document === "undefined") {
    let made;
    self.onmessage = ({ data }) => {
      if (data.canvas) made = tunnel(data.canvas, { ...data.options, send: (type) => self.postMessage({ type }) });
      if (data.size) made.size(...data.size);
      if (data.goal !== undefined) made.goal(data.goal);
    };
  } else {
    window.__tunnel = tunnel;
  }
})();
