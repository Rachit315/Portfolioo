import type { CustomEffectState } from "@figma/expressive-components";

// First pass of the chrome effect: draws the word into the texture that the
// Figma shader then turns into metal. Drawing it here, rather than passing DOM
// children, keeps the effect working in browsers without HTML-in-Canvas.

const BLIT = `
struct VsOut { @builtin(position) position: vec4f, @location(0) uv: vec2f };
@group(0) @binding(0) var samp: sampler;
@group(0) @binding(1) var tex: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> VsOut {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var out: VsOut;
  out.position = vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0);
  out.uv = uv;
  return out;
}
@fragment fn fs(in: VsOut) -> @location(0) vec4f {
  return textureSampleLevel(tex, samp, in.uv, 0.0);
}`;

type State = {
  pipeline: GPURenderPipeline;
  sampler: GPUSampler;
  texture?: GPUTexture;
  bindGroup?: GPUBindGroup;
  canvas?: HTMLCanvasElement;
  drawn?: string;
};

/** Tracking and bleed are in text heights. Bleed is spare canvas left and right for the bevel. */
export type Lettering = { weight: number; tracking: number; bleed?: number };
export const NAME_LETTERING: Lettering = { weight: 600, tracking: -0.04 };

function setFont(ctx: CanvasRenderingContext2D, size: number, { weight, tracking }: Lettering) {
  // In the design the 280px text sits in a box exactly 280px tall.
  ctx.font = `${weight} ${size}px "Britti Sans"`;
  ctx.letterSpacing = `${tracking * size}px`;
}

/** Kerned x position and width of every letter, for text of the given size. */
export function measureLetters(text: string, size: number, lettering = NAME_LETTERING) {
  const ctx = document.createElement("canvas").getContext("2d")!;
  setFont(ctx, size, lettering);
  return [...text].map((char, i) => {
    const width = ctx.measureText(char).width;
    return { x: ctx.measureText(text.slice(0, i + 1)).width - width, width: width - lettering.tracking * size };
  });
}

/**
 * `visible` holds 0 to 1 per letter. The metal shader keeps whatever is more
 * than half opaque after blurring, so fading a letter makes its chrome melt away.
 */
function drawText(
  canvas: HTMLCanvasElement,
  text: string,
  visible: ArrayLike<number>,
  lift: ArrayLike<number>,
  lettering: Lettering,
) {
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, width, height);
  setFont(ctx, height, lettering);
  ctx.fillStyle = "#fff";
  const m = ctx.measureText(text);
  const baseline =
    (height - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent;
  measureLetters(text, height, lettering).forEach(({ x }, i) => {
    if (visible[i] <= 0) return;
    ctx.globalAlpha = 0.35 + 0.65 * visible[i];
    ctx.fillText(text[i], x + (lettering.bleed ?? 0) * height, baseline + lift[i] * height);
  });
  ctx.globalAlpha = 1;
}

export function createTextSource(
  text: string,
  visible: ArrayLike<number>,
  lift: ArrayLike<number>, // how far below its place each letter sits, in text heights
  lettering = NAME_LETTERING,
) {
  return {
    setup(device: GPUDevice, frame: CustomEffectState) {
      const module = device.createShaderModule({ code: BLIT });
      frame.state.pipeline = device.createRenderPipeline({
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: { module, entryPoint: "fs", targets: [{ format: frame.gpu.format }] },
      });
      frame.state.sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
    },
    render(device: GPUDevice, frame: CustomEffectState) {
      const { output } = frame;
      if (!output) return;
      const state = frame.state as unknown as State;
      const { width, height } = output;

      if (state.texture?.width !== width || state.texture?.height !== height) {
        state.texture?.destroy();
        state.texture = device.createTexture({
          size: [width, height],
          format: "rgba8unorm",
          usage:
            GPUTextureUsage.TEXTURE_BINDING |
            GPUTextureUsage.COPY_DST |
            GPUTextureUsage.RENDER_ATTACHMENT,
        });
        state.canvas = document.createElement("canvas");
        state.canvas.width = width;
        state.canvas.height = height;
        state.drawn = undefined;
        state.bindGroup = device.createBindGroup({
          layout: state.pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: state.sampler },
            { binding: 1, resource: state.texture.createView() },
          ],
        });
      }

      const drawn = Array.from(visible, (v, i) => `${v.toFixed(3)}/${lift[i].toFixed(4)}`).join();
      if (state.drawn !== drawn) {
        state.drawn = drawn;
        drawText(state.canvas!, text, visible, lift, lettering);
        device.queue.copyExternalImageToTexture(
          { source: state.canvas! },
          { texture: state.texture!, premultipliedAlpha: true },
          [width, height],
        );
      }

      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          { view: output.createView(), loadOp: "clear", clearValue: [0, 0, 0, 0], storeOp: "store" },
        ],
      });
      pass.setPipeline(state.pipeline);
      pass.setBindGroup(0, state.bindGroup!);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
  };
}
