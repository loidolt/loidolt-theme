import { REACH, type Shore, type Shores } from './world-shore.js';

/** The wind, as far as water cares: where it blows to, and how hard in metres a second. */
export interface Breeze {
  x: number;
  z: number;
  speed: number;
}

/**
 * Length and height of each wave in a light breeze, and how far it runs off the wind. Few, so a
 * boat rides them well; no two lengths fit into each other, so they never repeat.
 */
const TRAINS = [
  { length: 23, height: 0.155, turn: -0.42 },
  { length: 14.3, height: 0.11, turn: 0.55 },
  { length: 8.7, height: 0.066, turn: -0.12 },
  { length: 5.6, height: 0.038, turn: 0.85 },
  { length: 3.7, height: 0.021, turn: -0.7 },
  { length: 2.4, height: 0.011, turn: 0.3 },
];
export const COUNT = TRAINS.length;
/** Gravity in world units: the boat is 2.8 of them long, and would be ten metres. */
const GRAVITY = 2.8;
/** How far water moves sideways towards a crest, which is what makes crests narrow. */
const PEAK = 1.45;
/** The surf: length of its waves, and their pace. */
const SURF = { wave: (2 * Math.PI) / 3.4, pace: 1.75, height: 0.15 };

/** How much bigger the waves are than in a light breeze. Never too big for a small boat. */
export const strengthOf = (speed: number) => Math.min(2.3, 0.45 + Math.max(0, speed) / 8);

const smoothstep = (from: number, to: number, value: number) => {
  const along = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return along * along * (3 - 2 * along);
};

export interface Waves {
  /** Lets the wind work on the water. The waves stay as they are at `near` when it turns. */
  update(seconds: number, wind: Breeze, near: { x: number; z: number }): void;
  /** Height of the water, the same as in the shader. */
  heightAt(x: number, z: number): number;
  /** Direction along x and z and height of each wave, and where in its turn it is. */
  readonly trains: Float32Array<ArrayBuffer>;
  readonly strength: number;
  readonly surf: number;
  /** Direction the waves run in. */
  readonly heading: number;
}

/** Waves that grow with the wind, run at the pace their length gives them, and break on shores. */
export function createWaves(shores: Shores): Waves {
  const trains = new Float32Array(COUNT * 4);
  let strength = 0;
  let heading = 0;
  let sheltered = NaN;
  let surf = 0;
  let started = false;

  function update(seconds: number, wind: Breeze, near: { x: number; z: number }) {
    const blows = Math.hypot(wind.x, wind.z) > 0.01;
    const wanted = strengthOf(wind.speed);
    if (!started) {
      strength = wanted;
      if (blows) heading = Math.atan2(wind.z, wind.x);
    }
    // Waves take a while to build, and longer to turn.
    strength += (wanted - strength) * (1 - Math.exp(-seconds / 5));
    if (blows) {
      const off = Math.atan2(wind.z, wind.x) - heading;
      const way = Math.atan2(Math.sin(off), Math.cos(off));
      heading += way * (1 - Math.exp(-seconds / 9));
    }
    const stretch = 0.84 + strength * 0.16;
    TRAINS.forEach((train, index) => {
      const at = index * 4;
      const wave = (2 * Math.PI) / (train.length * stretch);
      const x = Math.cos(heading + train.turn) * wave;
      const z = Math.sin(heading + train.turn) * wave;
      let turn = trains[at + 3] + Math.sqrt(GRAVITY * wave) * seconds;
      if (started) turn += (x - trains[at]) * near.x + (z - trains[at + 1]) * near.z;
      else turn = index * 2.1;
      trains[at] = x;
      trains[at + 1] = z;
      trains[at + 2] = train.height * strength;
      trains[at + 3] = turn % (2 * Math.PI);
    });
    surf = (surf + SURF.pace * seconds) % (2 * Math.PI);
    started = true;
    if (!(Math.abs(heading - sheltered) < 0.09)) {
      sheltered = heading;
      shores.shelter(Math.cos(heading), Math.sin(heading));
    }
  }

  const shore: Shore = { distance: 0, outX: 0, outZ: 0, lee: 0 };
  function heightAt(x: number, z: number) {
    const { distance, lee } = shores.at(x, z, shore);
    const open = smoothstep(0.5, REACH - 1, distance) * (1 - lee * 0.6);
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

  // Distance to land, direction away from it, and how sheltered it is.
  vec4 shoreAt(vec2 p) {
    vec2 at = (p - square.xy) / square.z + 0.5;
    vec4 found = texture2D(shores, at);
    vec2 inside = step(vec2(0.0), at) * step(at, vec2(1.0));
    found = mix(vec4(1.0, 0.5, 0.5, 0.0), found, inside.x * inside.y);
    return vec4(found.x * ${f(REACH)}, found.yz * 2.0 - 1.0, found.w);
  }
  float openAt(vec4 shore) {
    return smoothstep(0.5, ${f(REACH - 1)}, shore.x) * (1.0 - shore.w * 0.6);
  }
  // Moves a point of the resting water, and gives its slope and how much it is squeezed together.
  void swell(vec2 p, float open, out vec3 moved, out vec2 slope, out float pinch) {
    moved = vec3(0.0);
    slope = vec2(0.0);
    pinch = 0.0;
    for (int index = 0; index < ${COUNT}; index += 1) {
      vec4 train = trains[index];
      float turn = dot(train.xy, p) - train.w;
      vec2 tip = vec2(sin(turn), cos(turn)) * train.z;
      float wave = length(train.xy);
      moved += vec3(train.x / wave * tip.y * ${f(PEAK)}, tip.x, train.y / wave * tip.y * ${f(PEAK)});
      slope += train.xy * tip.y;
      pinch += wave * tip.x;
    }
    moved *= open;
    pinch *= open * ${f(PEAK)};
    slope *= open / max(0.35, 1.0 - pinch);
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
