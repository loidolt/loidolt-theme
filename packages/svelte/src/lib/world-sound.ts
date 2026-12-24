/** What there is to hear in the world, and how it becomes sound. The sounds: `world-voices.ts`. */
import type { WorldVehicle } from './types.js';
import { RATE, REVS, voice, type Call, type Loop } from './world-voices.js';

/** The world as someone hears it from where they look at it. */
export interface Heard {
  /** Of the ear over the water, in units of the world. */
  height: number;
  /** Metres a second, with what a gust adds. */
  wind: number;
  /** 0 to 1. */
  rain: number;
  snow: number;
  snowCover: number;
  /** How dark it is, 0 to 1. */
  night: number;
  /** 0 to 11. */
  month: number;
  /** How close the nearest bank is, 0 to 1. */
  shore: number;
  /** The nearest fire: how close, 0 to 1, and on which side, −1 to 1. */
  fire: { close: number; side: number };
  /** What someone steers. */
  vehicle: WorldVehicle | null;
  /** Its speed in units a second, its power, −1 to 1, and its height over the water. */
  speed: number;
  power: number;
  aloft: number;
  /** How hard it leans on its sails, how far they are up, and how much they flap: 0 to 1. */
  strain: number;
  hoist: number;
  flutter: number;
  stall: boolean;
  /** How hard it came down on the water since the last time, 0 to 1. */
  slam: number;
  /** Lightning was seen since the last time. */
  flash: boolean;
}

/** How loud a loop is, how fast it plays, and up to which pitch it is let through. */
export interface Part {
  loud: number;
  rate?: number;
  /** Hertz. */
  tone?: number;
  side?: number;
}
export type Mix = Record<Exclude<Loop, 'rush'> | 'gale' | 'spray', Part>;

const between = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
/** 0 up to `from`, 1 past `to`, or the other way round. */
const rise = (value: number, from: number, to: number) => between((value - from) / (to - from));

/** The propeller sets the pace: past this much power the engine turns no faster, only harder. */
const GOVERNED = 0.75;
/** Turns a minute that the plane's engine is after. */
export const revsFor = (power: number) =>
  REVS[0] + (REVS[2] - REVS[0]) * between(power / GOVERNED) ** 0.7;

/**
 * How loud everything is. `revs` is how fast the plane's engine turns; 0 is off.
 */
export function mixOf(heard: Heard, revs = 0): Mix {
  const { height, wind, rain, shore, fire, vehicle, speed, power, aloft } = heard;
  const sailing = vehicle === 'boat';
  const flying = vehicle === 'plane';
  const fast = Math.abs(speed);
  /** Water is only heard from close by. */
  const low = Math.exp(-Math.max(0, height - 4) / 22);
  const afloat = vehicle ? 1 - rise(aloft, 0, 1.2) : 0;
  const rough = 0.55 + rise(wind, 2, 16) * 0.75;
  const [slow, middle, quick] = REVS;
  const upper = revs > middle;
  const along = upper ? rise(revs, middle, quick) : rise(revs, slow, middle);
  /** Two loops that fade into each other, together always as loud. */
  const [going, coming] = [Math.cos((along * Math.PI) / 2), Math.sin((along * Math.PI) / 2)];
  const roar = revs > 0 ? 0.26 + 0.42 * between(power) + 0.1 * rise(revs, slow, quick) : 0;
  const catching = rise(revs, 0, slow);
  const engine = (loud: number, made: number): Part => ({
    loud: loud * roar * catching,
    rate: Math.max(0.02, revs / made),
    tone: 1100 + 3600 * between(power) + 600 * along,
  });
  // Past an airplane the air rushes with the square of its speed.
  const slip = flying ? rise(fast, 4, 30) ** 2 : 0;
  const luff = sailing ? heard.flutter * heard.hoist : 0;
  return {
    lapping: { loud: 0.5 * low * (0.55 + shore * 0.45) * (1 - rise(fast, 1, 9) * 0.6) },
    wash: { loud: 0.36 * low * rough * (0.4 + shore * 0.6) + 0.03 },
    gale: {
      loud: 0.04 + rise(wind, 1, 24) * 0.55 + slip * 0.4 + (heard.stall ? 0.2 : 0),
      tone: 240 + wind * 34 + slip * 900 + Math.max(0, height) * 1.2,
    },
    spray: {
      loud: afloat * rise(fast, 0.6, sailing ? 10 : 16) ** 1.3 * (sailing ? 0.3 : 0.4),
      tone: 700 + fast * 130,
    },
    rain: { loud: rain ** 0.8 * 0.6 },
    fire: { loud: fire.close ** 1.5 * (1 - rain * 0.7), side: fire.side * 0.7 },
    crickets: {
      loud:
        heard.month >= 4 && heard.month <= 9
          ? 0.1 *
            shore *
            rise(heard.night, 0.45, 0.9) *
            rise(wind, 9, 4) *
            rise(rain + heard.snowCover, 0.2, 0) *
            rise(height, 60, 15)
          : 0,
    },
    putter: {
      loud: sailing ? rise(Math.abs(power), 0.03, 0.25) * (0.34 + 0.22 * Math.abs(power)) : 0,
      rate: 0.72 + Math.abs(power) * 0.7,
      tone: 700 + Math.abs(power) * 900,
    },
    flap: {
      loud: luff * (0.5 + rise(wind, 2, 16) * 1.3),
      rate: 0.8 + rise(wind, 2, 18) * 0.5,
      tone: 900 + wind * 160,
    },
    idle: engine(upper ? 0 : going, slow),
    cruise: engine(upper ? going : coming, middle),
    full: engine(upper ? coming : 0, quick),
  };
}

type Animal = Extract<Call, 'chickadee' | 'gull' | 'loon' | 'owl'>;
/** How likely each animal is to be heard, 0 to 1. */
export function wildlifeOf(heard: Heard): Record<Animal, number> {
  const { wind, rain, snow, snowCover, night, month, shore, height } = heard;
  const dry = rise(rain + snow, 0.35, 0.1);
  const near = rise(height, 70, 20);
  const day = rise(night, 0.6, 0.25);
  // Nobody hears them over an engine.
  const quiet = heard.vehicle === 'plane' ? 0 : heard.vehicle === 'boat' && heard.power ? 0.5 : 1;
  const all = dry * near * quiet;
  return {
    chickadee: all * day * rise(shore, 0.1, 0.6) * rise(wind, 10, 5),
    gull: all * day * rise(wind, 14, 9),
    // They leave for the winter, when lakes freeze.
    loon: all * rise(night, 0.2, 0.5) * rise(wind, 9, 5) * (month < 2 || snowCover > 0.5 ? 0 : 1),
    owl: all * rise(night, 0.5, 0.9) * rise(shore, 0.1, 0.6) * rise(wind, 9, 5),
  };
}
/** Seconds from one call to the next, at least and at most, and how loud it is. */
const CALLING: Record<Animal, [number, number, number]> = {
  chickadee: [9, 26, 0.2],
  gull: [14, 40, 0.15],
  loon: [28, 80, 0.34],
  owl: [24, 70, 0.34],
};

const LOOPING: Record<keyof Mix, Loop> = {
  ...{ lapping: 'lapping', wash: 'wash', gale: 'rush', spray: 'rush', rain: 'rain', fire: 'fire' },
  ...{ crickets: 'crickets', putter: 'putter', flap: 'flap' },
  ...{ idle: 'idle', cruise: 'cruise', full: 'full' },
};
/** They run in step, so that one can fade into the next without a stumble. */
const ENGINE = ['idle', 'cruise', 'full'] as const;
const MASTER = 1.1;
/** Milliseconds from one look at the world to the next. In between, everything glides. */
const TICK = 60;
/** Seconds a loop goes on unheard before it is put away. */
const REST = 4;
/** Seconds the starter turns before the engine catches. */
const CATCHES = 0.95;

interface Layer {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  pan: StereoPannerNode;
  unheard: number;
}

export interface WorldSound {
  /** Call it while someone presses something: browsers allow no sound before that. */
  wake(): void;
  /** Whether someone wants to hear anything. */
  setOn(on: boolean): void;
  /** Falls silent for as long as they look at something else. */
  setQuiet(quiet: boolean): void;
  destroy(): void;
}

/** Mixes the sounds of the world into an output. `step` moves on; whoever calls it keeps time. */
export function createMixer(context: BaseAudioContext, random = Math.random) {
  const master = context.createGain();
  master.gain.value = 0;
  // Many things at once, such as a storm on takeoff, are held back instead of distorted.
  const limit = context.createDynamicsCompressor();
  limit.threshold.value = -14;
  limit.ratio.value = 6;
  limit.attack.value = 0.01;
  limit.release.value = 0.3;
  master.connect(limit).connect(context.destination);

  const buffers = new Map<Loop | Call, AudioBuffer>();
  /** One is worked out after the other, and the page gets its turn in between. */
  let working: Promise<unknown> = Promise.resolve();
  const wanted = new Map<Loop | Call, Promise<AudioBuffer>>();
  function prepare(name: Loop | Call): Promise<AudioBuffer> {
    let made = wanted.get(name);
    if (!made) {
      made = working.then(async () => {
        const samples = await voice(name);
        const buffer = context.createBuffer(1, samples.length, RATE);
        buffer.copyToChannel(samples, 0);
        buffers.set(name, buffer);
        return buffer;
      });
      wanted.set(name, made);
      working = made;
    }
    return made;
  }

  const layers = new Map<keyof Mix, Layer>();
  function open(name: keyof Mix, { rate = 1, tone = 16_000 }: Part, buffer: AudioBuffer): Layer {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = rate;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = name === 'gale' ? 1.6 : 0.5;
    filter.frequency.value = tone;
    const gain = context.createGain();
    gain.gain.value = 0;
    const pan = context.createStereoPanner();
    source.connect(filter).connect(gain).connect(pan).connect(master);
    // Two that share their samples must not be heard as one.
    source.start(0, name === 'spray' ? 3 : 0);
    const layer = { source, filter, gain, pan, unheard: 0 };
    layers.set(name, layer);
    return layer;
  }
  function close(name: keyof Mix) {
    const layer = layers.get(name);
    layer?.source.stop();
    layer?.pan.disconnect();
    layers.delete(name);
  }

  async function call(
    name: Call,
    loud: number,
    { side = 0, rate = 1, late = 0, dull = 16_000 } = {}
  ) {
    if (loud < 0.005) return;
    const buffer = buffers.get(name) ?? (await prepare(name));
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const filter = context.createBiquadFilter();
    filter.frequency.value = dull;
    const gain = context.createGain();
    gain.gain.value = loud;
    const pan = context.createStereoPanner();
    pan.pan.value = between(side, -1, 1);
    source.connect(filter).connect(gain).connect(pan).connect(master);
    source.start(context.currentTime + late);
    source.onended = () => pan.disconnect();
  }

  let revs = 0;
  /** Seconds since someone boarded the plane, or none when nobody is on it. */
  let boarded: number | null = null;
  let strain = 0;
  let creaks = 3;
  let wet = 0;
  const waits = Object.fromEntries(
    Object.entries(CALLING).map(([name, [least]]) => [name, least * (0.3 + random())])
  ) as Record<Animal, number>;

  function turnEngine(heard: Heard, seconds: number) {
    if (heard.vehicle !== 'plane') {
      boarded = null;
      revs = revs < 60 ? 0 : revs * Math.exp(-seconds / 0.55);
      return;
    }
    if (boarded === null) {
      boarded = 0;
      if (revs === 0 && heard.aloft < 0.3) void call('starter', 0.3);
      else boarded = CATCHES;
    }
    const before = boarded;
    boarded += seconds;
    if (boarded < CATCHES) return;
    // It catches with a burst, and then settles.
    if (before < CATCHES && revs === 0) revs = 380;
    const burst = 420 * Math.exp(-(boarded - CATCHES) / 0.7);
    const wanted = revsFor(heard.power) + burst;
    revs += (wanted - revs) * (1 - Math.exp(-seconds / (wanted > revs ? 0.32 : 0.6)));
  }

  function step(heard: Heard, seconds: number) {
    const now = context.currentTime;
    turnEngine(heard, seconds);
    const mix = mixOf(heard, revs);
    const names = Object.keys(mix) as Array<keyof Mix>;
    // Ready by the time that the starter has done its work.
    if (boarded !== null) for (const name of ENGINE) void prepare(name);
    const parts = ENGINE.map((name) => buffers.get(name));
    if (revs > 0 && !layers.has('idle') && parts.every(Boolean)) {
      ENGINE.forEach((name, at) => open(name, mix[name], parts[at]!));
    }
    for (const name of names) {
      const { loud, rate = 1, tone = 16_000, side = 0 } = mix[name];
      const isEngine = (ENGINE as readonly string[]).includes(name);
      let layer = layers.get(name);
      if (!layer) {
        if (isEngine || loud < 0.004) continue;
        const buffer = buffers.get(LOOPING[name]);
        if (!buffer) {
          void prepare(LOOPING[name]);
          continue;
        }
        layer = open(name, mix[name], buffer);
      }
      const soon = isEngine || name === 'flap' ? 0.05 : 0.25;
      layer.gain.gain.setTargetAtTime(loud, now, soon);
      layer.filter.frequency.setTargetAtTime(between(tone, 80, 15_000), now, soon);
      layer.source.playbackRate.setTargetAtTime(rate, now, 0.05);
      layer.pan.pan.setTargetAtTime(between(side, -1, 1), now, 0.2);
      const heardStill = isEngine ? revs > 0 : loud >= 0.004;
      layer.unheard = heardStill ? 0 : layer.unheard + seconds;
      if (layer.unheard > REST) close(name);
    }

    wet = Math.max(0, wet - seconds);
    if (heard.slam > 0.12 && wet === 0) {
      void call('splash', between(heard.slam) * 0.5, { rate: 1.15 - between(heard.slam) * 0.35 });
      wet = 0.7;
    }
    // The boat creaks when it leans over further, and now and then while it leans.
    const more = Math.abs(heard.strain - strain);
    strain += (heard.strain - strain) * (1 - Math.exp(-seconds / 0.8));
    creaks -= heard.vehicle === 'boat' ? seconds * (0.15 + heard.strain * 0.6 + more * 6) : 0;
    if (creaks < 0) {
      void call('creak', 0.05 + heard.strain * 0.09, {
        rate: 0.7 + random() * 0.6,
        side: random() - 0.5,
      });
      creaks = 1.6 + random() * 3;
    }
    if (heard.flash) {
      // The longer it takes, the further away it was.
      const late = 1.2 + random() * 3;
      const [side, dull] = [random() * 1.2 - 0.6, 1500 - late * 260];
      void call('thunder', 1.1 - late * 0.15, { late, side, dull, rate: 0.85 + random() * 0.3 });
    }
    for (const [name, likely] of Object.entries(wildlifeOf(heard)) as Array<[Animal, number]>) {
      if (likely < 0.05) continue;
      waits[name] -= seconds * likely;
      if (waits[name] > 0) continue;
      const [least, most, loud] = CALLING[name];
      waits[name] = least + random() * (most - least);
      const far = random();
      void call(name, loud * likely * (1 - far * 0.65), {
        side: random() * 1.6 - 0.8,
        rate: 0.95 + random() * 0.1,
        dull: 9000 - far * 5500,
      });
    }
  }

  return {
    step,
    prepare,
    /** Fades to a share of full loudness, in about so many seconds. */
    fade(to: number, seconds: number) {
      const { gain } = master;
      gain.cancelScheduledValues(context.currentTime);
      gain.setTargetAtTime(to * MASTER, context.currentTime, seconds / 3);
    },
    /** Which loops are running, to test it. */
    running: () => [...layers.keys()],
  };
}

/** Plays the world to whoever looks at it. `hear` is asked many times a second. */
export function createWorldSound(hear: () => Heard | null, on = true): WorldSound {
  let context: AudioContext | null = null;
  let mixer: ReturnType<typeof createMixer> | null = null;
  let ticking: ReturnType<typeof setInterval> | undefined;
  let sleeping: ReturnType<typeof setTimeout> | undefined;
  let quiet = false;
  let last = 0;

  const wanted = () => on && !quiet && !document.hidden;
  function tick() {
    const time = performance.now();
    const seconds = Math.min(0.25, (time - last) / 1000);
    last = time;
    // The browser has not let it start yet, or a phone call has stopped it.
    if (context?.state !== 'running') return;
    const heard = hear();
    if (heard) mixer!.step(heard, seconds);
  }
  /** Plays, or fades away and then lets the device rest. */
  function apply() {
    if (!context || !mixer) return;
    clearTimeout(sleeping);
    if (wanted()) {
      void context.resume().catch(() => {});
      mixer.fade(1, 2.4);
      last = performance.now();
      ticking ??= setInterval(tick, TICK);
      return;
    }
    mixer.fade(0, 0.4);
    // A page in the background gets no more timers that are on time.
    const stop = () => {
      clearInterval(ticking);
      ticking = undefined;
      void context?.suspend().catch(() => {});
    };
    if (document.hidden) stop();
    else sleeping = setTimeout(stop, 700);
  }
  document.addEventListener('visibilitychange', apply);

  return {
    wake() {
      if (!wanted()) return;
      if (!context) {
        try {
          context = new AudioContext({ latencyHint: 'balanced' });
        } catch {
          // Then the world is just silent.
          return;
        }
        mixer = createMixer(context);
        apply();
      } else if (context.state !== 'running') void context.resume().catch(() => {});
    },
    setOn(next) {
      if (on === next) return;
      on = next;
      apply();
    },
    setQuiet(next) {
      if (quiet === next) return;
      quiet = next;
      apply();
    },
    destroy() {
      clearInterval(ticking);
      clearTimeout(sleeping);
      document.removeEventListener('visibilitychange', apply);
      void context?.close().catch(() => {});
      context = null;
    },
  };
}
