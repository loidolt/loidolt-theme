/** What the wind moves by itself: trees, cloth and smoke. All of it happens on the graphics chip. */

import type { Quality } from './world-quality.js';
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

/** Banks of mist that drift over the water with the wind, on days with fog. */
export function createMist(THREE: any, wind: WorldWind, quality: Quality) {
  const count = { low: 8, medium: 16, high: 26 }[quality];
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
      new Float32Array(Array.from({ length: count * 3 }, () => Math.random())),
      3
    )
  );
  geometry.instanceCount = count;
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
      geometry.instanceCount = Math.min(count, { low: 8, medium: 16, high: 26 }[next]);
    },
  };
}
