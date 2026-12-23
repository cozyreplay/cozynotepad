/**
 * Ambient sound, made from noise with the Web Audio API: there are no audio files
 * to ship or for the CSP to allow. Each scene is a steady bed of filtered noise
 * plus single sounds (drops, crackles) at random moments.
 */

export type Ambience = "off" | "rain" | "fire" | "storm-fire";

export interface Ambient {
  /** Starts, switches or stops the scene, and sets its volume (0 to 1). */
  set(kind: Ambience, volume: number): void;
  /** Browsers only start audio after a click or key press; call this from one. */
  resume(): void;
  close(): void;
}

/** A playing scene. */
interface Scene {
  /** Fades out and releases everything. */
  stop(): void;
}

/** Loudest the master output goes, so that full volume is still gentle. */
const MAX_GAIN = 0.5;

/** The slider is perceptual, so it is squared to get a gain. */
const gainFor = (volume: number) => MAX_GAIN * Math.min(1, Math.max(0, volume)) ** 2;

const FADE = 0.4;

type Color = "white" | "pink" | "brown";

function noise(ctx: AudioContext, seconds: number, color: Color) {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    if (color === "pink") {
      // Paul Kellet's filter: equal energy per octave, so softer on top than white.
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    } else if (color === "brown") {
      // Integrated white noise: a deep rumble rather than a hiss.
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    } else {
      data[i] = white;
    }
  }
  return buffer;
}

const between = (low: number, high: number) => low + Math.random() * (high - low);

/** Everything a scene needs, and the means to clean up after it. */
function toolkit(ctx: AudioContext, out: AudioNode) {
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const nodes: AudioNode[] = [];
  const white = noise(ctx, 4, "white");
  let stopped = false;

  /** A looping noise bed through a chain of filters. */
  function bed(buffer: AudioBuffer, filters: BiquadFilterNode[], level: number) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = level;
    let node: AudioNode = source;
    for (const filter of filters) {
      node.connect(filter);
      node = filter;
    }
    node.connect(gain).connect(out);
    source.start(0, Math.random() * buffer.duration);
    nodes.push(source, gain, ...filters);
    return gain;
  }

  function filter(type: BiquadFilterType, frequency: number, q = 0.7) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = q;
    return f;
  }

  /** A short burst of filtered noise that dies away quickly. */
  function burst(frequency: number, q: number, peak: number, decay: number) {
    const t = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = white;
    const band = filter("bandpass", frequency, q);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peak, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    source.connect(band).connect(gain).connect(out);
    source.start(t, Math.random() * (white.duration - decay * 2), decay * 2);
  }

  /** A water drop: a short sine blip that rises a little in pitch. */
  function drop(frequency: number, peak: number, decay: number) {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(frequency, t);
    osc.frequency.exponentialRampToValueAtTime(frequency * 1.6, t + decay);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + decay + 0.02);
  }

  /** Runs `sound` now and again after each delay it returns, in milliseconds. */
  function repeat(sound: () => number) {
    const tick = () => {
      if (stopped) return;
      timers.delete(timer);
      timer = setTimeout(tick, sound());
      timers.add(timer);
    };
    let timer = setTimeout(tick, 0);
    timers.add(timer);
  }

  /** Runs `task` once after `ms`, unless the scene has stopped by then. */
  function later(task: () => void, ms: number) {
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!stopped) task();
    }, ms);
    timers.add(timer);
  }

  function stop() {
    stopped = true;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    // Sounds already scheduled die away by themselves; the rest is released after the fade.
    setTimeout(() => {
      for (const node of nodes) {
        if (node instanceof AudioBufferSourceNode) node.stop();
        node.disconnect();
      }
      out.disconnect();
    }, FADE * 1000 + 100);
  }

  return { bed, filter, burst, drop, repeat, later, stop };
}

function rain(ctx: AudioContext, out: AudioNode): Scene {
  const kit = toolkit(ctx, out);
  // Pink noise, not white: white noise through a high-pass is static. This is the
  // steady patter, with most of its energy in the mids.
  const patter = kit.bed(
    noise(ctx, 8, "pink"),
    [kit.filter("highpass", 350), kit.filter("lowpass", 3800)],
    0.55,
  );
  // A fuller, softer body underneath, as of rain on a roof and the ground.
  const body = kit.bed(noise(ctx, 8, "pink"), [kit.filter("lowpass", 900)], 0.35);
  // Rain comes in gusts: the beds swell and ease slowly.
  kit.repeat(() => {
    const swell = between(0.8, 1.15);
    patter.gain.setTargetAtTime(0.55 * swell, ctx.currentTime, 1.2);
    body.gain.setTargetAtTime(0.35 * swell, ctx.currentTime, 1.2);
    return between(1500, 3500);
  });
  // Drops hitting a window or puddle, at all pitches and strengths.
  kit.repeat(() => {
    kit.drop(between(700, 2600), between(0.02, 0.1), between(0.02, 0.06));
    return between(40, 260);
  });
  return { stop: kit.stop };
}

/** The low roar of flames under a layer of crackles; `storm` makes it a thundery rumble. */
function fire(ctx: AudioContext, out: AudioNode, storm: boolean): Scene {
  const kit = toolkit(ctx, out);
  const roarLevel = storm ? 0.75 : 0.22;
  const roar = kit.bed(noise(ctx, 8, "brown"), [kit.filter("lowpass", storm ? 420 : 300)], roarLevel);
  kit.repeat(() => {
    roar.gain.setTargetAtTime(roarLevel * between(0.7, 1.25), ctx.currentTime, 0.6);
    return between(700, 1800);
  });
  if (storm) {
    // A thin hiss of burning.
    kit.bed(noise(ctx, 6, "white"), [kit.filter("highpass", 3500), kit.filter("lowpass", 9000)], 0.02);
  } else {
    // The soft, flickering rustle of a living fire.
    const flutter = kit.bed(noise(ctx, 6, "pink"), [kit.filter("bandpass", 1100, 0.6)], 0.05);
    kit.repeat(() => {
      flutter.gain.setTargetAtTime(between(0.01, 0.09), ctx.currentTime, 0.12);
      return between(120, 500);
    });
  }
  // Crackles and pops, sometimes in a run.
  kit.repeat(() => {
    const pops = Math.random() < 0.25 ? Math.ceil(between(2, 5)) : 1;
    for (let i = 0; i < pops; i++) {
      kit.later(
        () => {
          kit.burst(between(700, 4500), between(1, 4), between(0.15, 0.6), between(0.008, 0.045));
          if (!storm) {
            // Wood has a body: a little thump under each snap, and a big pop now and then.
            kit.burst(between(150, 400), 1, between(0.2, 0.5), between(0.03, 0.08));
            if (Math.random() < 0.08) kit.burst(between(1500, 3000), 1.5, 0.9, between(0.05, 0.12));
          }
        },
        i * between(15, 60),
      );
    }
    return storm ? between(60, 900) : between(90, 700);
  });
  return { stop: kit.stop };
}

const SCENES: Record<Exclude<Ambience, "off">, (ctx: AudioContext, out: AudioNode) => Scene> = {
  rain,
  fire: (ctx, out) => fire(ctx, out, false),
  "storm-fire": (ctx, out) => fire(ctx, out, true),
};

export function createAmbient(): Ambient {
  // Made on first use, as a context that is never played should not exist.
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let playing: { kind: Ambience; scene: Scene; fade: GainNode } | null = null;
  let volume = 0;

  function stopScene() {
    if (!playing || !ctx) return;
    const { scene, fade } = playing;
    fade.gain.setTargetAtTime(0, ctx.currentTime, FADE / 4);
    scene.stop();
    playing = null;
  }

  return {
    set(kind, level) {
      volume = level;
      if (kind === "off") {
        stopScene();
        return;
      }
      if (!ctx) {
        ctx = new AudioContext();
        master = ctx.createGain();
        master.connect(ctx.destination);
      }
      master!.gain.setTargetAtTime(gainFor(volume), ctx.currentTime, 0.05);
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      if (playing?.kind === kind) return;
      stopScene();
      // Each scene has its own fader, so switching crossfades.
      const fade = ctx.createGain();
      fade.gain.value = 0;
      fade.gain.setTargetAtTime(1, ctx.currentTime, FADE / 4);
      fade.connect(master!);
      playing = { kind, scene: SCENES[kind](ctx, fade), fade };
    },
    resume() {
      if (ctx?.state === "suspended") void ctx.resume().catch(() => {});
    },
    close() {
      stopScene();
      const closing = ctx;
      ctx = master = null;
      // Let the fade finish.
      if (closing) setTimeout(() => void closing.close().catch(() => {}), FADE * 1000 + 200);
    },
  };
}
