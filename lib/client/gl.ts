const VERTEX = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Waits for a link without ever blocking on the driver. Resolves false if it failed. */
export async function linked(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  gl.linkProgram(program);
  while (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) {
    if (gl.isContextLost()) return false;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  return Boolean(gl.getProgramParameter(program, gl.LINK_STATUS));
}

export type Quad = NonNullable<Awaited<ReturnType<typeof createQuad>>>;

/**
 * A full-canvas fragment shader, or null when WebGL2 is unavailable. Compiling can
 * take most of a second on a first visit, so nothing here waits on the driver:
 * the status is only read once the background compile reports it has finished.
 */
export async function createQuad(canvas: HTMLCanvasElement, fragment: string) {
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false });
  if (!gl) return null;

  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  if (!(await linked(gl, program))) {
    console.error(gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());

  const locations = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
    return locations.get(name)!;
  };

  return {
    set(name: string, ...v: number[]) {
      if (v.length === 1) gl.uniform1f(at(name), v[0]);
      else if (v.length === 2) gl.uniform2f(at(name), v[0], v[1]);
      else gl.uniform3f(at(name), v[0], v[1], v[2]);
    },
    points(name: string, values: Float32Array) {
      gl.uniform2fv(at(name), values);
    },
    texture(name: string, unit: number, source: TexImageSource, mipmaps = false) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
      );
      if (mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
      gl.uniform1i(at(name), unit);
    },
    draw(width: number, height: number) {
      gl.viewport(0, 0, width, height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

export const loadImage = async (src: string) => {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
};
