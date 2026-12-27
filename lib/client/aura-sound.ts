// Charging sound: a CC0 recording for the ignition whine, a seamless loop cut
// from a second CC0 recording, CC0 electric crackle, and a synthesised
// fluttering roar underneath.
// Credits: public/sounds/CREDITS.md

import { soundOutput } from "./sound";

// Rachit's own clip. Set to "" to go back to the public-domain mix below.
const OWN_RECORDING = "/sounds/aura.mp3";
// Its shape: near silence, a burst for about a second, then a steady hum.
const OWN = { start: 0.14, loopStart: 2.2, loopEnd: 9.5, fade: 0.6, gain: 3.4 };

const LOOP_FROM = 2.35;
const LOOP_LENGTH = 1.25;
const LOOP_FADE = 0.4;

export class AuraSound {
  private ctx?: AudioContext;
  private master?: GainNode;
  private buffers?: Promise<
    Record<"start" | "loop" | "roar" | "crackle", AudioBuffer> | { own: AudioBuffer }
  >;
  private live: AudioScheduledSourceNode[] = [];
  private wanted = false;
  /** Called when audio becomes available, however long the device takes to wake. */
  onAvailable?: () => void;
  private run = 0;

  private files?: Promise<ArrayBuffer[]>;

  /** Downloads the recordings early so the first hover is not late. */
  preload() {
    this.files ??= Promise.all(
      [
        ...(OWN_RECORDING
          ? [OWN_RECORDING]
          : ["/sounds/charge-start.mp3", "/sounds/charge-loop.mp3", "/sounds/crackle-loop.wav"]),
      ].map(async (url) =>
        (await fetch(url)).arrayBuffer(),
      ),
    );
    return this.files;
  }

  private async load(ctx: AudioContext) {
    const files = await this.preload();
    const decoded = await Promise.all(files.map((file) => ctx.decodeAudioData(file.slice(0))));
    if (OWN_RECORDING) return { own: this.blendLoop(decoded[0]) };
    const [start, raw, crackle] = decoded;
    return { start, loop: this.seamless(ctx, raw), roar: this.roar(ctx), crackle };
  }

  /** Blends the lead-in to the loop point into the loop's tail, so the jump back is inaudible. */
  private blendLoop(buffer: AudioBuffer) {
    const rate = buffer.sampleRate;
    const fade = Math.floor(OWN.fade * rate);
    const tail = Math.floor(OWN.loopEnd * rate) - fade;
    const lead = Math.floor(OWN.loopStart * rate) - fade;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < fade; i++) {
        const t = ((i / fade) * Math.PI) / 2;
        data[tail + i] = data[tail + i] * Math.cos(t) + data[lead + i] * Math.sin(t);
      }
    }
    return buffer;
  }

  /** Crossfades the tail of the section into its head so the loop has no click. */
  private seamless(ctx: AudioContext, source: AudioBuffer) {
    const rate = source.sampleRate;
    const from = Math.floor(LOOP_FROM * rate);
    const length = Math.floor(LOOP_LENGTH * rate);
    const fade = Math.floor(LOOP_FADE * rate);
    const out = ctx.createBuffer(source.numberOfChannels, length, rate);
    for (let c = 0; c < source.numberOfChannels; c++) {
      const a = source.getChannelData(c);
      const b = out.getChannelData(c);
      for (let i = 0; i < length; i++) {
        const t = i / fade;
        b[i] =
          t < 1
            ? a[from + i] * Math.sin((t * Math.PI) / 2) +
              a[from + length + i] * Math.cos((t * Math.PI) / 2)
            : a[from + i];
      }
    }
    return out;
  }

  /** Two seconds of brown noise. */
  private roar(ctx: AudioContext) {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      data[i] = last * 3.5;
    }
    const fade = 4000;
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * t + data[length - fade + i] * (1 - t);
    }
    return buffer;
  }

  private wake = () => {
    if (this.ctx?.state === "running") this.onAvailable?.();
  };

  private open() {
    if (!this.ctx) {
      // Shared with every other sound, so the site's one switch covers this too.
      const { context, output } = soundOutput();
      this.ctx = context;
      context.addEventListener("statechange", this.wake);
      const limiter = this.ctx.createDynamicsCompressor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(limiter).connect(output);
      this.buffers = this.load(this.ctx);
    }
    return this.ctx;
  }

  /** True once the browser lets this page make sound. */
  async unlock() {
    if (!("AudioContext" in window)) return false;
    const ctx = this.open();
    // While blocked, resume() stays pending instead of failing, so cap the wait.
    await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 120))]);
    return ctx.state === "running";
  }

  /** Resolves true once audible; false while the browser still blocks audio. */
  async start() {
    this.wanted = true;
    const run = ++this.run;
    if (!(await this.unlock())) return false;
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return false;
    const buffers = await this.buffers!;
    // Left again, or a newer start took over, while loading.
    if (!this.wanted || run !== this.run) return true;

    this.live.forEach((node) => node.stop());
    this.live = [];
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(0.75, now, 0.015);

    const play = (buffer: AudioBuffer, gain: number, looped: boolean) => {
      const node = ctx.createBufferSource();
      const level = ctx.createGain();
      node.buffer = buffer;
      node.loop = looped;
      level.gain.value = gain;
      node.connect(level);
      node.start(now);
      this.live.push(node);
      return { node, level };
    };

    if ("own" in buffers) {
      const node = ctx.createBufferSource();
      const level = ctx.createGain();
      node.buffer = buffers.own;
      node.loop = true;
      node.loopStart = OWN.loopStart;
      node.loopEnd = OWN.loopEnd;
      level.gain.value = OWN.gain;
      node.connect(level).connect(master);
      node.start(now, OWN.start);
      this.live.push(node);
      return true;
    }
    const { start, loop, roar, crackle } = buffers;

    play(start, 4.5, false).level.connect(master);

    const body = play(loop, 0.01, true);
    body.level.gain.setTargetAtTime(2.4, now, 0.5);
    body.node.playbackRate.setValueAtTime(0.85, now);
    body.node.playbackRate.linearRampToValueAtTime(1.12, now + 3);
    body.level.connect(master);

    const sparks = play(crackle, 0.01, true);
    sparks.level.gain.setTargetAtTime(0.32, now + 0.15, 0.25);
    sparks.level.connect(master);

    // Flame flutter: the roar opens and closes about eleven times a second.
    const flame = play(roar, 0.55, true);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.linearRampToValueAtTime(950, now + 1.6);
    const flutter = ctx.createOscillator();
    const depth = ctx.createGain();
    flutter.type = "triangle";
    flutter.frequency.value = 11;
    depth.gain.value = 0.3;
    flutter.connect(depth).connect(flame.level.gain);
    flutter.start(now);
    this.live.push(flutter);
    flame.level.connect(filter).connect(master);
    return true;
  }

  stop() {
    this.wanted = false;
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0, now, 0.12);
    this.live.forEach((node) => node.stop(now + 0.8));
    this.live = [];
  }

  dispose() {
    this.stop();
    this.ctx?.removeEventListener("statechange", this.wake);
    this.ctx = undefined;
  }
}
