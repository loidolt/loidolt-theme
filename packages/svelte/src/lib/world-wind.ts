/** The wind: one source for the whole world, so that everything in it moves the same way. */

/** As a weather report gives it. Speeds are in metres per second. */
export interface WindReport {
  speed: number;
  /** The strongest gusts. Without it they are a little above the speed. */
  gusts?: number;
  /** Where it comes from, in degrees clockwise from north. East is +x and north is −z. */
  from: number;
}

export interface Wind {
  /** The way it blows, one unit long. */
  readonly x: number;
  readonly z: number;
  /** Steady speed, which follows the report over some seconds. */
  readonly speed: number;
  /** The angle it is turning to, or already has. */
  readonly to: number;
  /** What a gust adds right now where the camera is. */
  readonly gust: number;
}

/** Moving air at one place, in metres per second along the world's axes. */
export interface Air {
  x: number;
  y: number;
  z: number;
}

const BREEZE: WindReport = { speed: 4, gusts: 7, from: 250 };
/** Units of the world that a gust travels in a second, for each metre per second. */
const PACE = 0.9;
/** How close together the gusts are along the wind, and slower ones that group them. */
const WAVES = [0.105, 0.041] as const;

const smoothstep = (from: number, to: number, value: number) => {
  const along = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return along * along * (3 - 2 * along);
};
const TURN = 2 * Math.PI;

/** How much of a full gust there is at a point of the world, 0–1: the same as `WIND` below. */
function patch(x: number, z: number, wayX: number, wayZ: number, phase: readonly number[]) {
  const along = x * wayX + z * wayZ;
  const across = z * wayX - x * wayZ;
  const front = 0.5 + 0.5 * Math.sin(along * WAVES[0] - phase[0] + 1.6 * Math.sin(across * 0.06));
  const group = 0.5 + 0.5 * Math.sin(along * WAVES[1] - phase[1] + 1.3 * Math.sin(across * 0.047));
  return smoothstep(0.18, 0.8, front * (0.35 + 0.65 * group));
}

/** For shaders: spread `wind.uniforms` into the material's own. */
export const WIND = /* glsl */ `
  // The way it blows along x and z, its steady speed, and what a full gust adds to that.
  uniform vec4 windFlow;
  // The way the gusts lie. They don't turn with the wind, or far ones would race over the world.
  uniform vec2 windGrain;
  // How far the gusts have come, twice, and how far whatever flutters has.
  uniform vec3 windPhase;
  float gustAt(vec2 p) {
    float along = dot(p, windGrain);
    float across = p.y * windGrain.x - p.x * windGrain.y;
    float front = 0.5 + 0.5 * sin(along * ${WAVES[0]} - windPhase.x + 1.6 * sin(across * 0.06));
    float group = 0.5 + 0.5 * sin(along * ${WAVES[1]} - windPhase.y + 1.3 * sin(across * 0.047));
    return smoothstep(0.18, 0.8, front * (0.35 + 0.65 * group));
  }
`;

/** With `calm`, it leans on things but nothing moves. */
export function createWind(THREE: any, calm = false) {
  const uniforms = {
    windFlow: { value: new THREE.Vector4(1, 0, 0, 0) },
    windGrain: { value: new THREE.Vector2(1, 0) },
    windPhase: { value: new THREE.Vector3() },
    /** How far the air has moved, for what drifts along with it. */
    windDrift: { value: new THREE.Vector2() },
  };
  const now = { x: 1, z: 0, speed: 0, gust: 0, to: 0 };
  /** The way the gusts lie, and how much of them there is: they fade before they lie anew. */
  const grain = { angle: 0, x: 1, z: 0, much: 1 };
  const phase = [0, 0];
  let [angle, extra, flutter] = [0, 0, 0];
  const goal = { angle: 0, speed: 0, extra: 0 };

  function apply() {
    now.x = Math.cos(angle);
    now.z = Math.sin(angle);
    uniforms.windFlow.value.set(now.x, now.z, now.speed, calm ? 0 : extra * grain.much);
    uniforms.windGrain.value.set(grain.x, grain.z);
    uniforms.windPhase.value.set(phase[0], phase[1], flutter);
  }

  function lie(at: number) {
    Object.assign(grain, { angle: at, x: Math.cos(at), z: Math.sin(at) });
  }

  /** Takes a new report. It comes about by itself, or `atOnce`. */
  function set({ speed, gusts, from }: WindReport, atOnce = calm) {
    goal.speed = Math.max(0, speed);
    // Even steady wind is never quite steady.
    goal.extra = Math.max((gusts ?? 0) - goal.speed, goal.speed * 0.2);
    goal.angle = (from * Math.PI) / 180 + Math.PI / 2;
    now.to = goal.angle;
    if (!atOnce) return;
    now.speed = goal.speed;
    extra = goal.extra;
    angle = goal.angle;
    lie(angle);
    apply();
  }

  /** Extra speed at a point, in metres per second. */
  const gustAt = (x: number, z: number) =>
    calm ? 0 : extra * grain.much * patch(x, z, grain.x, grain.z, phase);

  /**
   * All of the wind at a point, gusts included. Higher up it blows harder, by up to two fifths,
   * and it also goes up and down there, more so when it is gusty.
   */
  function airAt(x: number, z: number, height = 0): Air {
    const up = Math.max(0, height);
    const speed = (now.speed + gustAt(x, z)) * (1 + 0.4 * (1 - Math.exp(-up / 8)));
    const along = x * grain.x + z * grain.z;
    const across = z * grain.x - x * grain.z;
    const rise =
      Math.sin(along * WAVES[0] * 2 - phase[0] * 2 + across * 0.09) * 0.6 +
      Math.sin(along * WAVES[1] * 3 - phase[1] * 3 - across * 0.13) * 0.4;
    const restless = calm ? 0 : (extra * 0.3 + now.speed * 0.04) * Math.min(1, up / 3);
    return { x: now.x * speed, y: rise * restless, z: now.z * speed };
  }

  function update(seconds: number, eye: { x: number; z: number }) {
    if (calm) return;
    const share = 1 - Math.exp(-seconds / 4);
    now.speed += (goal.speed - now.speed) * share;
    extra += (goal.extra - extra) * share;
    const turn = (((goal.angle - angle) % TURN) + TURN * 1.5) % TURN;
    angle += (turn - Math.PI) * share;
    const off = Math.abs(Math.sin((goal.angle - grain.angle) / 2)) * 2;
    if (off > 0.1) {
      grain.much = Math.max(0, grain.much - seconds / 2);
      if (grain.much === 0) lie(goal.angle);
    } else grain.much = Math.min(1, grain.much + seconds / 2);
    const travel = (now.speed + extra * 0.5) * PACE * seconds;
    WAVES.forEach((wave, at) => (phase[at] = (phase[at] + travel * wave) % TURN));
    apply();
    now.gust = gustAt(eye.x, eye.z);
    // Things flutter faster the harder it blows. A multiple of a turn, so that parts of it fit.
    flutter = (flutter + (1.2 + (now.speed + now.gust) * 0.42) * seconds) % (TURN * 40);
    uniforms.windPhase.value.z = flutter;
    uniforms.windDrift.value.x += now.x * travel;
    uniforms.windDrift.value.y += now.z * travel;
  }

  set(BREEZE, true);
  function setCalm(next: boolean) {
    calm = next;
    apply();
  }

  return { setCalm, now: now as Wind, uniforms, set, update, gustAt, airAt };
}

export type WorldWind = ReturnType<typeof createWind>;
