import { REACH, type Shore, type Shores } from './world-shore.js';

/** The wind, as far as water cares: where it blows to, and how hard in metres a second. */
export interface Breeze {
  x: number;
  z: number;
  speed: number;
  /** The angle it is turning to, if that is known before it gets there. */
  to?: number;
}

/**
 * Length and height of each wave in a light breeze, and how far it runs off the wind. The water is
 * a mountain lake: the wind has no long way over it, so waves stay low and short. Few, so a
 * boat rides them well; no two lengths fit into each other, so they never repeat. They run off to
 * both sides alike, the long ones least: what one sees of them all together runs with the wind.
 */
const TRAINS = [
  { length: 16.4, height: 0.082, turn: -0.14 },
  { length: 10.3, height: 0.06, turn: 0.2 },
  { length: 6.4, height: 0.038, turn: -0.3 },
  { length: 4.3, height: 0.024, turn: 0.38 },
  { length: 2.9, height: 0.014, turn: -0.45 },
  { length: 2, height: 0.008, turn: 0.3 },
];
export const COUNT = TRAINS.length;
/** Gravity in world units: the boat is 2.8 of them long, and would be ten metres. */
const GRAVITY = 2.8;
/** How far water moves sideways towards a crest, which is what makes crests narrow. */
const PEAK = 1.45;
/** The surf: length of its waves, and their pace. */
const SURF = { wave: (2 * Math.PI) / 2.6, pace: 1.6, height: 0.075 };

/** Seconds for a wave to die down when the wind has turned, and for its successor to build. */
const FADE = { out: 3, in: 4 };
/** Big ones and small ones take turns at that, two at a time, so that the sea never lies flat. */
const ORDER = [0, 3, 1, 4, 2, 5];
/** What a wave puts up with before that: how far off the wind it is, and off its length. */
const LOOSE = { turn: 0.12, length: 0.1 };

/**
 * How much bigger the waves are than in a light breeze: next to nothing without wind, and as many
 * times higher as it blows harder. Never too big for a small boat.
 */
export const strengthOf = (speed: number) => Math.min(2.2, 0.06 + Math.max(0, speed) * 0.17);
/** How much longer they are. Little wind makes short waves, which are slow as well. */
const stretchOf = (speed: number) => Math.min(1.35, Math.max(0.6, Math.sqrt(speed / 6)));

/** A round lake. */
export interface Basin {
  x: number;
  z: number;
  radius: number;
}
/** How high waves are where the wind first meets the lake, and how they build across it. */
const GROWTH = { least: 0.45, more: 0.6, most: 1.1 };

const smoothstep = (from: number, to: number, value: number) => {
  const along = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return along * along * (3 - 2 * along);
};

/** The shortest way from one angle to another. */
export const between = (to: number, from: number) =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));

export interface Waves {
  /** Lets the wind work on the water. */
  update(seconds: number, wind: Breeze): void;
  /** Height of the water, the same as in the shader. */
  heightAt(x: number, z: number): number;
  /** Direction along x and z and height of each wave, and where in its turn it is. */
  readonly trains: Float32Array<ArrayBuffer>;
  readonly strength: number;
  readonly surf: number;
  /** Direction the wind has worked in of late. */
  readonly heading: number;
}

/** Waves that grow with the wind, run at the pace their length gives them, and break on shores. */
export function createWaves(shores: Shores, lake?: Basin): Waves {
  const trains = new Float32Array(COUNT * 4);
  let strength = 0;
  let heading = 0;
  let sheltered = NaN;
  let surf = 0;
  let started = false;
  /** How each wave was born, and how much there is of it now, 0–1. */
  const lives = TRAINS.map(() => ({ heading: 0, stretch: 1, much: 1, leaving: false }));

  function update(seconds: number, wind: Breeze) {
    const blows = Math.hypot(wind.x, wind.z) > 0.01;
    const wanted = strengthOf(wind.speed);
    const now = Math.atan2(wind.z, wind.x);
    if (!started) {
      strength = wanted;
      if (blows) heading = now;
    }
    // Waves take a while to build, and longer to turn.
    strength += (wanted - strength) * (1 - Math.exp(-seconds / 5));
    if (blows) heading += between(now, heading) * (1 - Math.exp(-seconds / 9));

    // A wave keeps its direction and its length for as long as it lives. Turned or stretched in one
    // piece, the far parts of it would race over the sea.
    const toward = blows ? (wind.to ?? now) : heading;
    const stretch = stretchOf(wind.speed);
    let away = lives.filter(({ much }) => much < 1).length;
    for (const index of ORDER) {
      const life = lives[index];
      const stale =
        Math.abs(between(toward, life.heading)) > LOOSE.turn ||
        Math.abs(stretch / life.stretch - 1) > LOOSE.length;
      if (stale && life.much === 1 && away < 2) {
        life.leaving = true;
        away += 1;
      }
      if (life.leaving) life.much = Math.max(0, life.much - seconds / FADE.out);
      else life.much = Math.min(1, life.much + seconds / FADE.in);
      if (!started || (life.leaving && life.much === 0)) {
        Object.assign(life, { heading: toward, stretch, leaving: false });
      }
      const { length, height, turn } = TRAINS[index];
      const at = index * 4;
      const wave = (2 * Math.PI) / (length * life.stretch);
      trains[at] = Math.cos(life.heading + turn) * wave;
      trains[at + 1] = Math.sin(life.heading + turn) * wave;
      trains[at + 2] = height * strength * smoothstep(0, 1, life.much);
      const phase = started ? trains[at + 3] + Math.sqrt(GRAVITY * wave) * seconds : index * 2.1;
      trains[at + 3] = phase % (2 * Math.PI);
    }
    surf = (surf + SURF.pace * seconds) % (2 * Math.PI);
    started = true;
    if (!(Math.abs(heading - sheltered) < 0.09)) {
      sheltered = heading;
      shores.shelter(Math.cos(heading), Math.sin(heading));
    }
  }

  /** How far the waves have come by here, for all the open water the wind has had. */
  function grownAt(x: number, z: number) {
    if (!lake) return 1;
    const [offX, offZ] = [(x - lake.x) / lake.radius, (z - lake.z) / lake.radius];
    const along = offX * Math.cos(heading) + offZ * Math.sin(heading);
    const edge = Math.sqrt(Math.max(0, 1 - offX * offX - offZ * offZ + along * along));
    const fetch = Math.max(0, along + edge);
    return Math.min(GROWTH.most, GROWTH.least + GROWTH.more * Math.sqrt(fetch));
  }

  const shore: Shore = { distance: 0, outX: 0, outZ: 0, lee: 0 };
  function heightAt(x: number, z: number) {
    const { distance, lee } = shores.at(x, z, shore);
    const open = smoothstep(0.5, REACH - 1, distance) * (1 - lee * 0.6) * grownAt(x, z);
    // What stands here now came from a little beside it.
    let [fromX, fromZ] = [x, z];
    let height = 0;
    for (let round = 0; round < 3; round += 1) {
      let [asideX, asideZ] = [0, 0];
      height = 0;
      for (let at = 0; at < COUNT * 4; at += 4) {
        const [waveX, waveZ] = [trains[at], trains[at + 1]];
        const turn = waveX * fromX + waveZ * fromZ - trains[at + 3];
        const aside = (Math.cos(turn) * trains[at + 2] * PEAK) / Math.hypot(waveX, waveZ);
        asideX += waveX * aside;
        asideZ += waveZ * aside;
        height += Math.sin(turn) * trains[at + 2];
      }
      fromX = x - asideX * open;
      fromZ = z - asideZ * open;
    }
    // It never breaks along a whole shore at once.
    const patchy = 0.6 + 0.4 * Math.sin(x * 0.33 + z * 0.12) * Math.sin(z * 0.29 - x * 0.1);
    const swash =
      patchy *
      smoothstep(-0.6, 1.4, distance) *
      (1 - smoothstep(2.5, 7, distance)) *
      (1 - lee * 0.75);
    const turn =
      distance * SURF.wave + surf + Math.sin(x * 0.19) * 1.4 + Math.sin(z * 0.23 + 1) * 1.4;
    const crest = (0.5 + 0.5 * Math.sin(turn)) ** 3;
    return height * open + (crest - 0.31) * swash * SURF.height * Math.sqrt(strength);
  }

  return {
    update,
    heightAt,
    trains,
    get strength() {
      return strength;
    },
    get surf() {
      return surf;
    },
    get heading() {
      return heading;
    },
  };
}

const f = (value: number) => value.toFixed(5);

/** The same waves for a shader. */
export const WAVES = /* glsl */ `
  uniform vec4 trains[${COUNT}];
  uniform vec3 square;
  uniform float strength, surf;
  uniform sampler2D shores;
  // The lake: its middle and radius, and the way the wind has worked on it of late.
  uniform vec3 lake;
  uniform vec2 heading;

  // Distance to land, direction away from it, and how sheltered it is.
  vec4 shoreAt(vec2 p) {
    vec2 at = (p - square.xy) / square.z + 0.5;
    vec4 found = texture2D(shores, at);
    vec2 inside = step(vec2(0.0), at) * step(at, vec2(1.0));
    found = mix(vec4(1.0, 0.5, 0.5, 0.0), found, inside.x * inside.y);
    return vec4(found.x * ${f(REACH)}, found.yz * 2.0 - 1.0, found.w);
  }
  // How far the waves have come by here, for all the open water the wind has had.
  float grownAt(vec2 p) {
    if (lake.z <= 0.0) return 1.0;
    vec2 off = (p - lake.xy) / lake.z;
    float along = dot(off, heading);
    float fetch = max(0.0, along + sqrt(max(0.0, 1.0 - dot(off, off) + along * along)));
    return min(${f(GROWTH.most)}, ${f(GROWTH.least)} + ${f(GROWTH.more)} * sqrt(fetch));
  }
  float openAt(vec4 shore, vec2 p) {
    return smoothstep(0.5, ${f(REACH - 1)}, shore.x) * (1.0 - shore.w * 0.6) * grownAt(p);
  }
  // Moves a point of the resting water. A wave that is short beside the gap to the next point is
  // left out: caught at too few places it turns into another one, which swims about with the eye.
  vec3 swell(vec2 p, float open, float gap) {
    vec3 moved = vec3(0.0);
    for (int index = 0; index < ${COUNT}; index += 1) {
      vec4 train = trains[index];
      float turn = dot(train.xy, p) - train.w;
      float wave = length(train.xy);
      vec2 tip = vec2(sin(turn), cos(turn)) * train.z * (1.0 - smoothstep(1.0, 1.9, gap * wave));
      moved += vec3(train.x / wave * tip.y * ${f(PEAK)}, tip.x, train.y / wave * tip.y * ${f(PEAK)});
    }
    return moved * open;
  }
  // Waves that run up the shore: height, slope away from land, crest from 0 to 1, and where they are.
  vec4 surfAt(vec2 p, vec4 shore) {
    float turn = shore.x * ${f(SURF.wave)} + surf + sin(p.x * 0.19) * 1.4 + sin(p.y * 0.23 + 1.0) * 1.4;
    float rise = 0.5 + 0.5 * sin(turn);
    float there = smoothstep(-0.6, 1.4, shore.x) * (1.0 - smoothstep(2.5, 7.0, shore.x)) * (1.0 - shore.w * 0.75);
    there *= 0.6 + 0.4 * sin(p.x * 0.33 + p.y * 0.12) * sin(p.y * 0.29 - p.x * 0.1);
    float tall = there * ${f(SURF.height)} * sqrt(strength);
    return vec4((rise * rise * rise - 0.31) * tall, 1.5 * rise * rise * cos(turn) * ${f(SURF.wave)} * tall, rise * there, turn);
  }
`;

/**
 * How the same waves lean, for each pixel: slope along x and z, and how much the water is squeezed
 * together. Define `TRAINS` as how many of them to work out, the longest first. Needs `WAVES`.
 */
export const SLOPES = /* glsl */ `
  vec3 swellLean(vec2 p, float open) {
    vec3 lean = vec3(0.0);
    // How far apart two pixels are on the water.
    vec2 right = dFdx(p);
    vec2 down = dFdy(p);
    for (int index = 0; index < TRAINS; index += 1) {
      vec4 train = trains[index];
      // Far away several waves share a pixel, and even each other out.
      float coarse = abs(dot(train.xy, right)) + abs(dot(train.xy, down));
      if (coarse > 2.4) continue;
      float turn = dot(train.xy, p) - train.w;
      float much = train.z * (1.0 - smoothstep(0.7, 2.4, coarse));
      lean += vec3(train.xy * cos(turn), length(train.xy) * sin(turn)) * much;
    }
    lean.z *= open * ${f(PEAK)};
    lean.xy *= open / max(0.35, 1.0 - lean.z);
    return lean;
  }
`;
