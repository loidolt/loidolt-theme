/** What the wind moves by itself: trees, cloth and smoke. All of it happens on the graphics chip. */

import type { Quality } from './world-quality.js';
import { breeze } from './world-sail.js';
import { WIND, type WorldWind } from './world-wind.js';

/** Adds the wind to one of three's own materials, moving `transformed`. */
function blow(material: any, wind: WorldWind, name: string, code: string, uniforms: object = {}) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: any, renderer: any) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, wind.uniforms, uniforms);
    const extra = Object.keys(uniforms).map((each) => `uniform float ${each};`);
    shader.vertexShader = `${WIND}\n${extra.join('\n')}\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\n{${code}}`
    );
  };
  // three tells programs apart by the text of the function above, which is always the same.
  material.customProgramCacheKey = () => `${key}|${name}`;
  return material;
}

/** Instanced trees that bend from the ground up, each in its own time. */
export const sway = (material: any, wind: WorldWind) =>
  blow(
    material,
    wind,
    'sway',
    /* glsl */ `
      vec2 foot = (modelMatrix * instanceMatrix[3]).xz;
      float air = windFlow.z + windFlow.w * gustAt(foot);
      float own = dot(foot, vec2(1.7, 2.3));
      float lean = air / (air + 22.0) * 0.55;
      float rock = air / (air + 9.0) * 0.075;
      vec2 off = windFlow.xy * (lean + rock * sin(windPhase.z * 1.5 + own))
        + vec2(-windFlow.y, windFlow.x) * rock * 0.6 * sin(windPhase.z * 1.15 + own * 1.7);
      float up = max(transformed.y, 0.0);
      vec3 push = vec3(off.x, -dot(off, off) * 0.4, off.y) * up * up * 0.62;
      // From the world into the tree's own directions.
      transformed += transpose(mat3(instanceMatrix)) * push / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);`
  );

/**
 * Cloth that is held at x = 0 and streams along x. Turn what holds it with `stream`. With a
 * `pull` it goes by that wind instead, such as on a boat that makes its own.
 */
export const cloth = (material: any, wind: WorldWind, pull?: { value: number }) =>
  blow(
    material,
    wind,
    pull ? 'cloth-pull' : 'cloth',
    /* glsl */ `
      vec2 held = modelMatrix[3].xz;
      float air = ${pull ? 'pull' : 'windFlow.z + windFlow.w * gustAt(held)'};
      float along = transformed.x;
      // It hangs in still air and stands out in a fresh breeze.
      float hang = mix(1.25, 0.04, smoothstep(0.5, 9.0, air)) + 0.05 * sin(windPhase.z * 0.8 + held.x);
      float beat = windPhase.z * 2.5 + held.x + held.y;
      float wave = sin(along * 5.5 - beat) * (0.03 + 0.13 * smoothstep(1.0, 12.0, air));
      transformed.x = along * cos(hang) + transformed.y * sin(hang) * min(along * 2.0, 1.0) * 0.5;
      transformed.y -= along * sin(hang) - sin(along * 4.0 - beat * 0.8) * 0.06 * along * smoothstep(5.0, 14.0, air);
      transformed.z += wave * min(along * 1.6, 1.0);`,
    pull ? { pull } : {}
  );

/** Angle about y for something whose x should point down the wind. */
export const stream = (x: number, z: number) => -Math.atan2(z, x);

const PUFFS = 15;

/** Smoke from chimneys: one draw for all of them. */
export function createSmoke(
  THREE: any,
  wind: WorldWind,
  time: { value: number },
  fog: { near: number; far: number },
  chimneys: Array<{ x: number; y: number; z: number }>
) {
  const points = chimneys.flatMap(({ x, y, z }) => Array.from({ length: PUFFS }, () => [x, y, z]));
  const uniforms = {
    ...wind.uniforms,
    time,
    tint: { value: new THREE.Color() },
    /** Height of the picture in pixels. */
    tall: { value: 1 },
    sight: { value: new THREE.Vector2(1, 2) },
  };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  geometry.setAttribute(
    'turn',
    new THREE.Float32BufferAttribute(
      points.map((_, index) => (index % PUFFS) / PUFFS + Math.floor(index / PUFFS) * 0.37),
      1
    )
  );
  const smoke = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float turn;
        uniform float time, tall;
        uniform vec2 sight;
        varying float thick;
        ${WIND}
        void main() {
          float along = time / 7.0 + turn;
          float age = fract(along);
          float own = fract(sin(floor(along) * 12.9 + turn * 78.2) * 437.5);
          float air = windFlow.z + windFlow.w * gustAt(position.xz) * 0.6;
          float blown = air / (air + 11.0);
          vec3 at = position;
          at.xz += windFlow.xy * blown * 12.0 * pow(age, 1.2);
          at.xz += vec2(-windFlow.y, windFlow.x) * (own - 0.5) * age * 1.5;
          at.y += (3.4 - 2.6 * blown) * pow(age, 0.75) + (own - 0.5) * age * 0.7;
          vec4 seen = viewMatrix * vec4(at, 1.0);
          gl_Position = projectionMatrix * seen;
          float size = 0.24 + age * (1.0 + own * 0.5);
          gl_PointSize = size * projectionMatrix[1][1] * tall * 0.5 / gl_Position.w;
          thick = smoothstep(0.0, 0.08, age) * pow(1.0 - age, 1.4) * mix(0.9, 0.62, blown)
            * (1.0 - smoothstep(sight.x, sight.y, -seen.z));
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 tint;
        varying float thick;
        void main() {
          vec2 at = gl_PointCoord * 2.0 - 1.0;
          float round = 1.0 - smoothstep(0.55, 1.0, length(at));
          // Lit from above, in two tones like everything else.
          gl_FragColor = vec4(tint * mix(0.84, 1.06, step(at.y, 0.1)), round * thick);
          #include <colorspace_fragment>
        }`,
    })
  );
  smoke.frustumCulled = false;
  smoke.raycast = () => {};
  return {
    smoke,
    /** Takes on the light there is, and the size of the picture. */
    update(light: { air: any; horizon: any }, pixels: number) {
      uniforms.tint.value.copy(light.air).lerp(light.horizon, 0.45).multiplyScalar(1.1);
      uniforms.tall.value = pixels;
      uniforms.sight.value.set(fog.near, fog.far);
    },
  };
}

/** Side of the square around the camera that mist drifts in. */
const FIELD = 110;
const BANKS: Record<Quality, number> = { low: 8, medium: 16, high: 26 };

/** Banks of mist that drift over the water with the wind, on days with fog. */
export function createMist(THREE: any, wind: WorldWind, quality: Quality) {
  const uniforms = {
    ...wind.uniforms,
    eye: { value: new THREE.Vector3() },
    tint: { value: new THREE.Color() },
    strength: { value: 0 },
  };
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute(
    'seed',
    new THREE.InstancedBufferAttribute(
      new Float32Array(Array.from({ length: BANKS.high * 3 }, () => Math.random())),
      3
    )
  );
  geometry.instanceCount = BANKS[quality];
  const mist = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 seed;
        uniform vec2 windDrift;
        uniform vec3 eye;
        varying vec2 at;
        varying float thick;
        void main() {
          at = position.xy;
          vec2 own = windDrift * (0.5 + seed.z * 0.3);
          vec2 place = mod(seed.xy * ${FIELD.toFixed(1)} + own - eye.xz, ${FIELD.toFixed(1)}) - ${(FIELD / 2).toFixed(1)};
          float away = length(place);
          // Gone before it comes too close, and at the edge where it comes back in.
          thick = smoothstep(9.0, 22.0, away) * (1.0 - smoothstep(${(FIELD * 0.34).toFixed(1)}, ${(FIELD * 0.5).toFixed(1)}, away));
          vec4 seen = viewMatrix * vec4(place.x + eye.x, 1.3 + seed.z * 1.6, place.y + eye.z, 1.0);
          seen.xy += position.xy * vec2(9.0 + seed.z * 7.0, 1.5 + seed.x * 1.5);
          gl_Position = projectionMatrix * seen;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 tint;
        uniform float strength;
        varying vec2 at;
        varying float thick;
        void main() {
          float round = max(0.0, 1.0 - dot(at, at));
          gl_FragColor = vec4(tint, round * round * thick * strength);
          #include <colorspace_fragment>
        }`,
    })
  );
  mist.frustumCulled = false;
  mist.renderOrder = 1;
  mist.raycast = () => {};
  mist.visible = false;
  return {
    mist,
    update(
      light: { horizon: any; air: any },
      fog: number,
      speed: number,
      eye: { x: number; y: number; z: number }
    ) {
      // A strong wind tears it apart.
      uniforms.strength.value = Math.min(1, fog * 1.2) * 0.5 * (1 - Math.min(0.6, speed / 40));
      mist.visible = fog > 0.05;
      uniforms.eye.value.set(eye.x, eye.y, eye.z);
      uniforms.tint.value.copy(light.horizon).lerp(light.air, 0.25).multiplyScalar(1.08);
    },
    setQuality(next: Quality) {
      geometry.instanceCount = BANKS[next];
    },
  };
}

/** Side of the square around the boat that has streaks in it, and how far one runs before it is gone. */
const AROUND = 28;
const RUN = 24;
/** Pieces of a streak, and how many streaks there are at the most. */
const PIECES = 14;
const STREAKS: Record<Quality, number> = { low: 30, medium: 44, high: 60 };
/** Units a streak goes in a second for each metre per second, on the scale that the boat sails by. */
const HURRY = 1.7;
/** After this many runs a streak comes back to where it began. */
const ROUNDS = 64;

/** How much there is to see of a wind that the boat feels, 0–1: from a light breeze to a storm. */
export const windiness = (felt: number) => Math.min(1, Math.max(0, (felt - 3.8) / 7.2));

/**
 * The wind itself, for whoever sails: pale streaks over the water around the boat, that run the
 * way it blows. More wind makes them more, longer and faster, and a gust brightens those in it.
 */
export function createStreaks(THREE: any, wind: WorldWind, quality: Quality, calm = false) {
  let most = STREAKS[quality];
  const uniforms = {
    ...wind.uniforms,
    boat: { value: new THREE.Vector2() },
    tint: { value: new THREE.Color() },
    sight: { value: new THREE.Vector2(1, 2) },
    strength: { value: 0 },
    /** Runs since the start, how long a streak is, how many show, and whether they stand still. */
    runs: { value: 0 },
    extent: { value: 5 },
    many: { value: 0 },
    still: { value: calm ? 1 : 0 },
  };
  const geometry = new THREE.InstancedBufferGeometry();
  const points: number[] = [];
  const index: number[] = [];
  for (let piece = 0; piece <= PIECES; piece += 1) {
    points.push(piece / PIECES, -1, 0, piece / PIECES, 1, 0);
    const at = piece * 2;
    if (piece < PIECES) index.push(at, at + 2, at + 1, at + 1, at + 2, at + 3);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(index);
  // Spread evenly, so that a few of them never leave one side of the boat empty.
  const spread = [0.7549, 0.5698, 0.6181, 0.4142];
  geometry.setAttribute(
    'seed',
    new THREE.InstancedBufferAttribute(
      new Float32Array(
        Array.from({ length: STREAKS.high }, (_, streak) =>
          spread.map((step) => ((streak + 1) * step) % 1)
        ).flat()
      ),
      4
    )
  );
  geometry.setAttribute(
    'order',
    new THREE.InstancedBufferAttribute(
      new Float32Array(Array.from({ length: STREAKS.high }, (_, streak) => streak)),
      1
    )
  );
  geometry.instanceCount = 0;
  const streaks = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 seed;
        attribute float order;
        uniform vec2 boat, sight;
        uniform float runs, extent, many, still;
        varying float thick, across;
        ${WIND}
        // A slow bend, which stays where it is while the streak runs along it.
        vec3 lineAt(float along, vec3 from, vec2 side) {
          float bend = sin(along * 0.5 + seed.x * 40.0) * 0.6;
          float lift = sin(along * 0.42 + seed.y * 40.0) * 0.34;
          return from + vec3(windFlow.x * along + side.x * bend, lift, windFlow.y * along + side.y * bend);
        }
        void main() {
          across = position.y;
          float turn = runs + seed.z;
          float age = mix(fract(turn), 0.35 + seed.z * 0.3, still);
          float round = mod(floor(turn), ${ROUNDS.toFixed(1)}) * (1.0 - still);
          vec2 cell = fract(seed.xy + round * vec2(0.3819, 0.2360)) * ${AROUND.toFixed(1)};
          vec2 side = vec2(-windFlow.y, windFlow.x);
          // Laid out from the middle of its run, so that as many start upwind as end downwind.
          vec2 place = mod(cell - boat, ${AROUND.toFixed(1)}) - ${(AROUND / 2).toFixed(1)};
          vec3 from = vec3(place.x + boat.x, 0.9 + seed.w * seed.w * 4.2, place.y + boat.y);
          float along = (age - 0.5) * ${RUN.toFixed(1)} + (position.x - 0.5) * extent;
          vec3 at = lineAt(along, from, side);
          vec3 next = lineAt(along + 0.2, from, side);
          vec4 seen = viewMatrix * vec4(at, 1.0);
          vec4 ahead = viewMatrix * vec4(next, 1.0);
          gl_Position = projectionMatrix * seen;
          vec4 to = projectionMatrix * ahead;
          float wide = projectionMatrix[1][1] / projectionMatrix[0][0];
          vec2 way = to.xy / to.w - gl_Position.xy / gl_Position.w;
          way.x *= wide;
          way = normalize(way + vec2(1e-5, 0.0));
          // Thin behind and full in front, which says which way it goes even when it stands still.
          float body = pow(position.x, 1.3) * (1.0 - smoothstep(0.9, 1.0, position.x) * 0.75);
          float thin = max(0.055 * projectionMatrix[1][1] / gl_Position.w, 0.0028) * (0.35 + 0.65 * body);
          vec2 off = vec2(-way.y, way.x) * position.y * thin;
          gl_Position.xy += vec2(off.x / wide, off.y) * gl_Position.w;
          float gust = windFlow.w > 0.0 ? gustAt(at.xz) : 0.0;
          thick = body * mix(0.6, 1.0, gust)
            * smoothstep(0.0, 0.2, age) * (1.0 - smoothstep(0.75, 1.0, age))
            * (1.0 - smoothstep(${(AROUND * 0.36).toFixed(1)}, ${(AROUND * 0.5).toFixed(1)}, max(abs(place.x), abs(place.y))))
            * clamp(many - order, 0.0, 1.0)
            // Gone before it comes too close to the eye, and where the haze begins to hide things.
            * smoothstep(2.5, 6.0, -seen.z) * (1.0 - smoothstep(sight.x, sight.y, -seen.z));
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 tint;
        uniform float strength;
        varying float thick, across;
        void main() {
          gl_FragColor = vec4(tint, thick * strength * (1.0 - across * across));
          #include <colorspace_fragment>
        }`,
    })
  );
  streaks.frustumCulled = false;
  streaks.renderOrder = 2;
  streaks.raycast = () => {};
  streaks.visible = false;
  return {
    streaks,
    /** `shown` while someone is at the helm. They come and go within a second. */
    update(
      seconds: number,
      shown: boolean,
      boat: { x: number; z: number },
      light: { horizon: any; air: any },
      fog: { near: number; far: number }
    ) {
      const { strength, runs, extent, many } = uniforms;
      const goal = shown ? 0.85 : 0;
      strength.value = calm
        ? goal
        : strength.value +
          Math.sign(goal - strength.value) * Math.min(seconds, Math.abs(goal - strength.value));
      streaks.visible = strength.value > 0;
      if (!streaks.visible) return;
      const air = wind.airAt(boat.x, boat.z);
      const felt = breeze(Math.hypot(air.x, air.z));
      const much = windiness(felt);
      if (!calm) runs.value = (runs.value + (felt * HURRY * seconds) / RUN) % ROUNDS;
      // Gusts come and go at once, but the streaks take a moment to follow.
      const share = calm ? 1 : 1 - Math.exp(-seconds / 0.8);
      extent.value += (5 + much * 6 - extent.value) * share;
      many.value += (most * (0.5 + much * 0.5) - many.value) * share;
      geometry.instanceCount = Math.min(most, Math.ceil(many.value));
      uniforms.boat.value.set(boat.x, boat.z);
      uniforms.tint.value.copy(light.horizon).lerp(light.air, 0.3).multiplyScalar(1.6);
      // Never as dark as the water at night or under a storm.
      const { tint } = uniforms;
      tint.value.setRGB(tint.value.r + 0.12, tint.value.g + 0.15, tint.value.b + 0.17);
      uniforms.sight.value.set(fog.near, fog.far);
    },
    setQuality(next: Quality) {
      most = STREAKS[next];
    },
    setCalm(next: boolean) {
      calm = next;
      uniforms.still.value = next ? 1 : 0;
    },
  };
}
