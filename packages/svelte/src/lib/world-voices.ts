/**
 * What the world sounds like, worked out as samples. Nothing is a recording: there is nothing to
 * download, and no licence to keep to. Loops run on into their own beginning without a seam.
 */

import { createBreather } from './breather.js';

/** Samples a second. More than the highest of these sounds needs, and less to work out than usual. */
export const RATE = 24_000;
/** All of this takes a while on a phone, so the page gets its turn in between. */
const breathe = createBreather();
const TURN = 2 * Math.PI;

type Random = () => number;
/** A repeatable stream of 0–1 values, so that a sound is the same every time. */
function randomFrom(seed: number): Random {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const silence = (seconds: number) => new Float32Array(Math.round(seconds * RATE));
async function noise(seconds: number, random: Random) {
  await breathe();
  return silence(seconds).map(() => random() * 2 - 1);
}

type Pass = 'low' | 'high' | 'band';
/**
 * Lets part of the pitches through. It goes over a loop twice, so that it starts as it ends. The
 * formulas are those of the Audio EQ Cookbook, by Robert Bristow-Johnson.
 */
async function pass(samples: Float32Array, kind: Pass, pitch: number, sharp = 0.7, loops = true) {
  const angle = (TURN * pitch) / RATE;
  const [cos, alpha] = [Math.cos(angle), Math.sin(angle) / (2 * sharp)];
  const edge = kind === 'low' ? (1 - cos) / 2 : kind === 'high' ? (1 + cos) / 2 : alpha;
  const middle = kind === 'low' ? 1 - cos : kind === 'high' ? -(1 + cos) : 0;
  const last = kind === 'band' ? -alpha : edge;
  const whole = 1 + alpha;
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  const made = new Float32Array(samples.length);
  for (let round = loops ? 0 : 1; round < 2; round += 1) {
    await breathe();
    for (let at = 0; at < samples.length; at += 1) {
      const x = samples[at];
      const y = (edge * x + middle * x1 + last * x2 + 2 * cos * y1 - (1 - alpha) * y2) / whole;
      [x2, x1, y2, y1] = [x1, x, y1, y];
      made[at] = y;
    }
  }
  return made;
}

/** Adds a sound of its own to a loop. What reaches past the end goes on at the beginning. */
function add(
  to: Float32Array,
  at: number,
  seconds: number,
  sound: (time: number, along: number) => number
) {
  const start = Math.round(at * RATE);
  const count = Math.round(seconds * RATE);
  for (let index = 0; index < count; index += 1) {
    to[(start + index) % to.length] += sound(index / RATE, index / count);
  }
}

function mix(...parts: Array<[Float32Array, number]>) {
  const made = new Float32Array(parts[0][0].length);
  for (const [samples, much] of parts) {
    for (let at = 0; at < made.length; at += 1) made[at] += (samples[at] ?? 0) * much;
  }
  return made;
}

/** Brings a sound to a common loudness, as far as its loudest moment allows. */
function level(samples: Float32Array, loud = 0.14) {
  let [sum, most] = [0, 1e-9];
  for (const each of samples) {
    sum += each * each;
    most = Math.max(most, Math.abs(each));
  }
  const by = Math.min(loud / Math.sqrt(sum / samples.length || 1), 0.95 / most);
  return samples.map((each) => each * by);
}

/** Up and down over a loop, never the same twice in it: 0 to 1. */
function ebb(count: number, random: Random, waves: number[]) {
  const each = waves.map((wave) => [wave, random() * TURN] as const);
  // Slow enough to be worked out at a few points, with straight lines between them.
  const steps = 1024;
  const points = Array.from({ length: steps + 1 }, (_, at) =>
    each.reduce((sum, [wave, phase]) => sum + Math.sin((at / steps) * TURN * wave + phase), 0)
  );
  return (at: number) => {
    const along = ((((at % count) + count) % count) / count) * steps;
    const from = Math.floor(along);
    const value = points[from] + (points[from + 1] - points[from]) * (along - from);
    return 0.5 + (0.5 / waves.length) * value;
  };
}

/** How a struck or blown thing dies away: quick to come, slow to go. */
const fade = (time: number, attack: number, decay: number) =>
  Math.min(1, time / attack) * Math.exp(-time / decay);
/** In and out over its length, for what is sung. */
const swell = (along: number, soft = 0.15) =>
  Math.sin((Math.PI / 2) * Math.min(1, along / soft, (1 - along) / soft)) ** 2;

/** A sound over open water comes back from the shores, later and duller. */
async function echo(samples: Float32Array, seconds: number, much: number, random: Random) {
  const made = new Float32Array(samples.length + Math.round(seconds * RATE));
  made.set(samples);
  const dull = await pass(samples, 'low', 1800, 0.7, false);
  const count = 26;
  for (let index = 0; index < count; index += 1) {
    const late = 0.05 + ((index + random()) / count) ** 1.4 * (seconds - 0.05);
    const loud = much * Math.exp((-3.2 * late) / seconds) * (random() < 0.5 ? -1 : 1);
    const start = Math.round(late * RATE);
    await breathe();
    for (let at = 0; at < dull.length && start + at < made.length; at += 1) {
      made[start + at] += dull[at] * loud;
    }
  }
  return made;
}

/** Tones that are sung one after another: when, how long, and the pitch along the way. */
interface Note {
  at: number;
  long: number;
  pitch: (along: number) => number;
  loud?: number;
  /** How much of each multiple of the pitch there is. */
  tones: number[];
  soft?: number;
}
function sing(seconds: number, notes: Note[]) {
  const made = silence(seconds);
  for (const { at, long, pitch, loud = 1, tones, soft } of notes) {
    let phase = 0;
    add(made, at, long, (_, along) => {
      phase += (TURN * pitch(along)) / RATE;
      const voice = tones.reduce((sum, much, over) => sum + much * Math.sin(phase * (over + 1)), 0);
      return voice * swell(along, soft) * loud;
    });
  }
  return made;
}

// ---------- Water, wind and weather ----------

/** A bubble rings as it rises, a little higher towards the end. That is what water sounds like. */
function bubble(to: Float32Array, at: number, pitch: number, loud: number) {
  const decay = 9 / pitch + 0.006;
  let phase = 0;
  add(to, at, decay * 5, (time) => {
    phase += (TURN * pitch * (1 + time * 5)) / RATE;
    return Math.sin(phase) * fade(time, 0.0015, decay) * loud;
  });
}

/** Small waves against a hull or a bank. */
async function lapping() {
  const random = randomFrom(11);
  const long = 11;
  const drops = silence(long);
  for (let at = random() * 0.4; at < long; at += 0.35 + random() * 0.9) {
    await breathe();
    // Each little wave is a handful of bubbles, from large to small.
    const count = 3 + Math.floor(random() * 9);
    const deep = 260 + random() * 240;
    for (let index = 0; index < count; index += 1) {
      const pitch = deep * (1 + (index / count) * 1.6 + random() * 0.7);
      bubble(drops, at + index * 0.03 + random() * 0.05, pitch, (0.3 + random() * 0.7) ** 2);
    }
  }
  const rush = await pass(await pass(await noise(long, random), 'low', 700), 'high', 160);
  const slowly = ebb(rush.length, random, [5, 8, 13]);
  return mix([drops, 1], [rush.map((each, at) => each * slowly(at) ** 2), 0.5]);
}

/** The lake as a whole, or a wave that runs up a beach. */
async function wash() {
  const random = randomFrom(23);
  const long = 11;
  const low = await pass(await pass(await noise(long, random), 'low', 420), 'high', 70);
  const high = await pass(await pass(await noise(long, random), 'low', 2600), 'high', 700);
  const waves = ebb(low.length, random, [2, 3, 5]);
  return mix(
    [low.map((each, at) => each * (0.35 + waves(at))), 1.6],
    // The foam comes with the crest and is gone before the next one.
    [high.map((each, at) => each * waves(at - RATE * 0.35) ** 3), 0.5]
  );
}

/** Air that rushes: the stage gives it its pitch. It is also spray along a hull. */
const rush = () => noise(7, randomFrom(31));

async function rain() {
  const random = randomFrom(43);
  const long = 6;
  const drops = silence(long);
  for (let index = 0; index < 900; index += 1) {
    await breathe();
    const at = random() * long;
    const loud = random() ** 3;
    if (random() < 0.3) bubble(drops, at, 900 + random() * 2400, loud * 0.5);
    else add(drops, at, 0.005, (time) => (random() * 2 - 1) * fade(time, 0.0003, 0.0012) * loud);
  }
  return mix([drops, 1], [await pass(await noise(long, random), 'high', 1400), 0.05]);
}

async function thunder() {
  const random = randomFrom(59);
  const long = 8;
  const rolls = Array.from({ length: 9 }, (_, index) => ({
    at: 0.15 + index * 0.55 + random() * 0.4,
    loud: (0.4 + random() * 0.6) * Math.exp(-index * 0.28),
  }));
  const hiss = await noise(long, random);
  // No sudden crack: it comes from far off, and nobody should be startled.
  const deep = await pass(await pass(hiss, 'low', 95, 0.7, false), 'low', 160, 0.7, false);
  const rough = await pass(hiss, 'low', 420, 0.7, false);
  return mix([deep, 3], [rough, 0.35]).map((each, at) => {
    const time = at / RATE;
    const loud = rolls.reduce(
      (sum, roll) => sum + (time > roll.at ? roll.loud * fade(time - roll.at, 0.22, 0.75) : 0),
      0
    );
    return each * loud * Math.min(1, (long - time) / 1.5);
  });
}

async function fire() {
  const random = randomFrom(61);
  const long = 7;
  const snaps = silence(long);
  for (let at = 0; at < long; at += 0.015 + random() ** 3 * 0.42) {
    const loud = 0.06 + random() ** 4 * 0.6;
    const pitch = 700 + random() * 2600;
    add(snaps, at, 0.02, (time) => {
      const ring = Math.sin(TURN * pitch * time) * 0.5 + (random() * 2 - 1);
      return ring * fade(time, 0.0002, 0.0018 + loud * 0.004) * loud;
    });
  }
  const breath = await pass(await pass(await noise(long, random), 'low', 260), 'high', 60);
  const flicker = ebb(breath.length, random, [9, 17, 31]);
  return mix([snaps, 1], [breath.map((each, at) => each * (0.4 + flicker(at))), 0.35]);
}

// ---------- The plane ----------

/** Turns a minute that the engine's loops were made at. In between, they are played faster. */
export const REVS = [620, 1350, 2200] as const;
const CYLINDERS = 7;

/**
 * A seven-cylinder radial, as in the Cessna 195. Every cylinder fires once in two turns, and each
 * sounds a little different at the end of the exhaust, which gives such an engine its gallop. The
 * two blades of the propeller pass twice a turn.
 */
async function engine(revs: number) {
  const random = randomFrom(71);
  const cycle = 120 / revs;
  const cycles = Math.round(2.6 / cycle);
  const long = cycles * cycle;
  const slow = 1 - (revs - REVS[0]) / (REVS[2] - REVS[0]);
  const own = Array.from({ length: CYLINDERS }, () => ({
    loud: 0.72 + random() * 0.5,
    late: (random() - 0.5) * 0.1,
    pitch: 0.92 + random() * 0.16,
  }));
  const shots = silence(long);
  for (let round = 0; round < cycles; round += 1) {
    await breathe();
    for (let index = 0; index < CYLINDERS; index += 1) {
      const { loud, late, pitch } = own[index];
      // The slower it turns, the less evenly it runs.
      const uneven = (random() - 0.5) * 0.14 * slow;
      const at = (round + (index + 0.2 + late + uneven) / CYLINDERS) * cycle;
      const strong = loud * (1 - random() * (0.12 + 0.3 * slow));
      add(shots, at, 0.06, (time) => {
        const thump = Math.sin(TURN * 92 * pitch * time) * fade(time, 0.001, 0.017);
        const bark = Math.sin(TURN * 235 * pitch * time) * fade(time, 0.0006, 0.009);
        const rasp = (random() * 2 - 1) * fade(time, 0.0004, 0.0045);
        return (thump + bark * 0.7 + rasp * (0.55 - slow * 0.25)) * strong;
      });
    }
  }
  const blades = silence(long);
  const whirl = await pass(await pass(await noise(long, random), 'low', 1500), 'high', 180);
  for (let at = 0; at < blades.length; at += 1) {
    const phase = ((at / RATE / cycle) * 4 * TURN) % (TURN * 4);
    const thrum = Math.sin(phase) + 0.5 * Math.sin(phase * 2) + 0.28 * Math.sin(phase * 3);
    blades[at] = thrum * 0.3 + whirl[at] * (0.5 + 0.5 * Math.sin(phase)) ** 3 * 1.6;
  }
  return mix([await pass(shots, 'low', 3600), 1], [blades, 0.5 - slow * 0.32]);
}

/** The electric starter, before the engine catches. */
async function starter() {
  const random = randomFrom(83);
  const made = silence(1.1);
  let phase = 0;
  const grit = await pass(await noise(1.1, random), 'band', 1900, 1.2, false);
  return made.map((_, at) => {
    const time = at / RATE;
    // It labours each time a cylinder is squeezed.
    const load = 0.5 + 0.5 * Math.sin(TURN * 7 * time);
    phase += (TURN * (210 + 70 * Math.min(1, time * 3) - load * 38)) / RATE;
    const whine = Math.sin(phase) + 0.6 * Math.sin(phase * 2) + 0.4 * Math.sin(phase * 5);
    return (whine * 0.35 + grit[at] * 0.6) * (0.6 + load * 0.4) * swell(time / 1.1, 0.12);
  });
}

// ---------- The boat ----------

/** The revolutions of the boat's small diesel that its loop was made at. */
async function putter() {
  const random = randomFrom(97);
  const beat = 0.085;
  const beats = 24;
  const made = silence(beat * beats);
  for (let index = 0; index < beats; index += 1) {
    const loud = (index % 2 ? 0.78 : 1) * (0.88 + random() * 0.24);
    add(made, index * beat, 0.09, (time) => {
      const thud = Math.sin(TURN * 74 * time) * fade(time, 0.003, 0.03);
      const knock = Math.sin(TURN * 310 * time) * fade(time, 0.0008, 0.006);
      return (thud + knock * 0.5 + (random() * 2 - 1) * fade(time, 0.001, 0.012) * 0.3) * loud;
    });
  }
  return await pass(made, 'low', 1500);
}

/** Sails that the wind doesn't fill. */
async function flap() {
  const random = randomFrom(101);
  const long = 5;
  const made = silence(long);
  for (let at = 0; at < long; at += 0.085 + random() * 0.13) {
    const loud = 0.25 + random() ** 2 * 0.75;
    const crisp = 0.002 + random() * 0.006;
    add(made, at, 0.12, (time) => (random() * 2 - 1) * fade(time, crisp, 0.022) * loud);
  }
  return mix(
    [await pass(await pass(made, 'low', 1300), 'high', 140), 1],
    [await pass(made, 'low', 180), 0.9]
  );
}

/** Wood and rope under strain: they stick and slip, faster and faster. */
async function creak() {
  const random = randomFrom(113);
  const made = silence(0.9);
  for (let at = 0.02; at < 0.72; at += 1 / (34 + at * 85 + random() * 22)) {
    const loud = Math.sin((Math.PI * at) / 0.76) * (0.6 + random() * 0.4);
    add(made, at, 0.03, (time) => {
      const wood = Math.sin(TURN * 390 * time) + 0.7 * Math.sin(TURN * 870 * time);
      return (wood + 0.4 * Math.sin(TURN * 1630 * time)) * fade(time, 0.0004, 0.005) * loud;
    });
  }
  return await pass(made, 'low', 2200, 0.7, false);
}

async function splash() {
  const random = randomFrom(127);
  const long = 1.6;
  const spray = await pass(await noise(long, random), 'high', 500, 0.7, false);
  const body = await pass(await noise(long, random), 'low', 380, 0.7, false);
  const drops = silence(long);
  for (let index = 0; index < 46; index += 1) {
    const at = 0.08 + random() ** 1.6 * 1.1;
    bubble(drops, at, 380 + random() * 1500, (1 - at / 1.4) * random() * 0.5);
  }
  return drops.map((each, at) => {
    const time = at / RATE;
    const over = Math.min(1, (long - time) / 0.2);
    const wet = spray[at] * fade(time, 0.03, 0.3) * 0.5 + body[at] * fade(time, 0.008, 0.16) * 2;
    return (each + wet) * over;
  });
}

// ---------- Animals. All of them live by lakes in the mountains of Colorado, or pass there. ----------

/** Mountain chickadee: a high whistle and two or three lower ones. */
const chickadee = () => {
  const bee = (at: number): Note => ({
    ...{ at, long: 0.3, loud: 0.85, tones: [1, 0.03], soft: 0.2 },
    pitch: (along) => 3560 - along * 40,
  });
  const fee: Note = { at: 0, long: 0.36, pitch: (a) => 4080 - a * 90, tones: [1, 0.03], soft: 0.2 };
  return echo(sing(1.35, [fee, bee(0.42), bee(0.79)]), 0.7, 0.12, randomFrom(131));
};

/** Gull: a few cries that rise fast and fall slowly. */
const gull = () => {
  const cry = (at: number, long: number, high: number, loud: number): Note => ({
    ...{ at, long, loud, tones: [0.5, 1, 0.8, 0.5, 0.3, 0.14], soft: 0.16 },
    pitch: (along) => high * (along < 0.22 ? 0.72 + (along / 0.22) * 0.28 : 1.09 - along * 0.41),
  });
  const cries = [cry(0, 0.5, 860, 0.7), cry(0.62, 0.34, 940, 1), cry(1.05, 0.3, 920, 0.9)];
  return echo(sing(1.8, [...cries, cry(1.44, 0.3, 880, 0.65)]), 1.1, 0.16, randomFrom(137));
};

/** The wail of a common loon, which carries across a whole lake. */
const loon = () => {
  const ease = (from: number, to: number, along: number) =>
    from + (to - from) * (0.5 - Math.cos(Math.PI * Math.min(1, Math.max(0, along))) / 2);
  const wail: Note = {
    ...{ at: 0, long: 2.5, tones: [1, 0.16, 0.05], soft: 0.14 },
    pitch: (along) =>
      along < 0.55 ? ease(690, 1010, (along - 0.2) / 0.12) : ease(1010, 760, (along - 0.76) / 0.12),
  };
  return echo(sing(2.6, [wail]), 2.6, 0.34, randomFrom(139));
};

/** Great horned owl: a short stammer and two long hoots. */
const owl = () => {
  const hoot = (at: number, long: number, loud = 1): Note => ({
    ...{ at, long, loud, tones: [1, 0.12, 0.04], soft: 0.3 },
    pitch: (along) => 318 + Math.sin(Math.PI * along) * 14,
  });
  const hoots = [hoot(0, 0.38), hoot(0.62, 0.15, 0.7), hoot(0.83, 0.17, 0.8)];
  return echo(sing(2.8, [...hoots, hoot(1.38, 0.42), hoot(2.15, 0.44)]), 1.4, 0.2, randomFrom(149));
};

function crickets() {
  const long = 6;
  const made = silence(long);
  // Each keeps its own time, and all of them come out even over the loop.
  for (const [chirps, pitch, loud, off] of [
    [13, 4350, 1, 0],
    [11, 4620, 0.6, 0.21],
    [15, 4180, 0.45, 0.13],
  ]) {
    for (let chirp = 0; chirp < chirps; chirp += 1) {
      for (let pulse = 0; pulse < 3; pulse += 1) {
        const at = off + (chirp / chirps) * long + pulse * 0.034;
        add(made, at, 0.022, (time, along) => Math.sin(TURN * pitch * time) * swell(along) * loud);
      }
    }
  }
  return made;
}

/** What goes on for as long as there is a reason for it. */
export const LOOPS = {
  lapping,
  wash,
  rush,
  rain,
  fire,
  crickets,
  putter,
  flap,
  idle: () => engine(REVS[0]),
  cruise: () => engine(REVS[1]),
  full: () => engine(REVS[2]),
};
/** What is heard once. */
export const CALLS = { thunder, starter, creak, splash, chickadee, gull, loon, owl };

export type Loop = keyof typeof LOOPS;
export type Call = keyof typeof CALLS;

/** The samples of one of them, all about as loud as each other. */
export async function voice(name: Loop | Call): Promise<Float32Array<ArrayBuffer>> {
  const made = await (name in LOOPS ? LOOPS[name as Loop]() : CALLS[name as Call]());
  await breathe();
  return level(made) as Float32Array<ArrayBuffer>;
}
