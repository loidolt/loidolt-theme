/** The sky, and what the time and the weather do to the light on everything under it. */
import {
  AIR,
  AIR_UNIFORMS,
  LAMPLIGHT,
  LAMPS,
  lightOf,
  NOISE,
  SWEEPS,
  type Conditions,
} from './world-air.js';
import type { Quality } from './world-quality.js';
import { reachMap } from './world-reach.js';
import type { WorldLocation } from './types.js';

export { NOISE } from './world-air.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
type Place = Pick<WorldLocation, 'latitude' | 'longitude'>;

/** A place and a day for a world that is nowhere in particular: as much night as day, and a moon. */
export const NOWHERE: Place = { latitude: 40, longitude: 0 };
const SOME_DAY = Date.UTC(2026, 8, 25, 12);

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** When the sun rises and sets around a moment, by the sunrise equation. Good to a few minutes. */
export function sunTimes(time: number, latitude: number, longitude: number) {
  const noon2000 = Date.UTC(2000, 0, 1, 12);
  const cycle = Math.round((time - noon2000) / DAY + longitude / 360);
  return [-1, 0, 1].map((off) => {
    const day = cycle + off - longitude / 360;
    const anomaly = radians((357.5291 + 0.98560028 * day) % 360);
    const centre = 1.9148 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly);
    const along = radians(((anomaly * 180) / Math.PI + centre + 282.9372) % 360);
    const noon = day + 0.0053 * Math.sin(anomaly) - 0.0069 * Math.sin(2 * along);
    const tilt = Math.asin(Math.sin(along) * Math.sin(radians(23.4397)));
    const reach =
      (Math.sin(radians(-0.833)) - Math.sin(radians(latitude)) * Math.sin(tilt)) /
      (Math.cos(radians(latitude)) * Math.cos(tilt));
    // Near the poles, a day without a sunrise still gets a moment of one.
    const half = Math.acos(Math.min(0.999, Math.max(-0.999, reach))) / (2 * Math.PI);
    return {
      rise: noon2000 + (noon - half) * DAY,
      set: noon2000 + (noon + half) * DAY,
    };
  });
}

/** The times of day to look at, each where it falls on a day at a place. */
export const TIMES: Array<{ name: string; at: (day: { rise: number; set: number }) => number }> = [
  { name: 'Morning', at: ({ rise }) => rise + 40 * MINUTE },
  { name: 'Noon', at: ({ rise, set }) => (rise + set) / 2 },
  { name: 'Late afternoon', at: ({ set }) => set - 80 * MINUTE },
  { name: 'Sunset', at: ({ set }) => set - 6 * MINUTE },
  { name: 'Night', at: ({ set }) => set + 4 * HOUR },
];

/** The first of those times that is still to come. */
export function nextTime(after: number, { latitude, longitude }: Place) {
  return sunTimes(after, latitude, longitude)
    .flatMap((day) => TIMES.map(({ name, at }) => ({ name, time: at(day) })))
    .find(({ time }) => time > after + 5 * MINUTE)!;
}

/** The moment someone arrives at nowhere: late afternoon in a light theme, night in a dark one. */
export function arrival(scheme: 'light' | 'dark'): number {
  const today = sunTimes(SOME_DAY, NOWHERE.latitude, NOWHERE.longitude)[1];
  return TIMES[scheme === 'dark' ? 4 : 2].at(today) - (scheme === 'dark' ? 0 : 40 * MINUTE);
}

const DETAIL = {
  low: { AIR_DETAIL: 0, AIR_LAMPS: 2 },
  medium: { AIR_DETAIL: 1, AIR_LAMPS: 4 },
  high: { AIR_DETAIL: 2, AIR_LAMPS: LAMPS },
} as const;

export function createSky(THREE: any, quality: Quality = 'high') {
  const now = {
    zenith: new THREE.Color(),
    horizon: new THREE.Color(),
    glow: new THREE.Color(),
    belt: new THREE.Color(),
    /** Colour of the sun, or of the moon at night. */
    sun: new THREE.Color(),
    air: new THREE.Color(),
    deep: new THREE.Color(),
    shallow: new THREE.Color(),
    /** Toward whichever of them gives the light. */
    direction: new THREE.Vector3(0, 1, 0),
    strength: 1,
    fill: 1,
    sight: 150,
    lamps: 0,
    haze: 0.3,
    /** How far shadows stand out, 0–1. */
    contrast: 1,
  };
  /** Shared with everything that includes `AIR`: change the values, never the objects. */
  const uniforms = {
    zenith: { value: now.zenith },
    horizon: { value: now.horizon },
    /** The horizon on the sun's side, and across from it. */
    glowing: { value: now.glow },
    belt: { value: now.belt },
    sun: { value: now.sun },
    direction: { value: now.direction },
    /** Toward the sun itself, also when it is down. */
    sunward: { value: new THREE.Vector3(0, 1, 0) },
    moonward: { value: new THREE.Vector3(0, 1, 0) },
    moonLit: { value: 1 },
    /** 1 in the dead of night. */
    night: { value: 0 },
    /** How much of the sun or moon itself comes through. */
    risen: { value: 1 },
    time: { value: 0 },
    cloud: { value: 0 },
    /** How much light the shadow of a cloud takes away. */
    shade: { value: 0 },
    haze: { value: 0.3 },
    /** How much fog there is between everything, the sky included. */
    murk: { value: 0 },
    storm: { value: 0 },
    /** How far the wind has carried the clouds. */
    blown: { value: new THREE.Vector2() },
    /** Lightning, somewhere in the clouds. */
    flash: { value: 0 },
    /** Where haze begins, and where there is little else. */
    clear: { value: 60 },
    sight: { value: 200 },
    /** The lamps: how bright all of them are, and the nearest ones with how wide they shine. */
    glow: { value: 0 },
    warm: { value: new THREE.Color(0xffb45c) },
    lights: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) },
    /** How far each of them gets, then the lighthouses, and the same for the boat. */
    lampReach: { value: reachMap(THREE, 1) },
    boatReach: { value: reachMap(THREE, 1) },
    /** Which of the lamps hangs on the boat; -1 for none. */
    lantern: { value: -1 },
    /** Where the boat's lamp or the plane's is, as x and z, and which way it shines. */
    beam: { value: new THREE.Vector4(0, 0, 1, 0) },
    /** How high it is, and how much it rises on its way out. */
    beamTilt: { value: new THREE.Vector2(1.9, -0.06) },
    beamGlow: { value: 0 },
    /** Lighthouses: where their lamp is, and the angle it has turned to. */
    sweeps: { value: Array.from({ length: SWEEPS }, () => new THREE.Vector4()) },
  };
  const defines: Record<string, number> = { ...DETAIL[quality] };

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(700, 32, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms,
      defines,
      vertexShader: /* glsl */ `
        varying vec3 look;
        void main() {
          look = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          // As far away as anything can be, so that it is only drawn where nothing else is.
          gl_Position.z = gl_Position.w * 0.999999;
        }`,
      fragmentShader: /* glsl */ `
        ${AIR_UNIFORMS}
        uniform vec3 moonward;
        uniform float moonLit, flash, storm;
        varying vec3 look;
        ${NOISE}
        ${AIR}
        // Far mountains with straight edges, like cut paper.
        float ridge(float around, float seed, float steps) {
          // A whole number of them, so that the last one meets the first.
          float all = floor(steps * 6.2832);
          float at = around / 6.2832 * all;
          float from = floor(at);
          float a = hash(vec2(mod(from, all), seed));
          float b = hash(vec2(mod(from + 1.0, all), seed));
          return mix(a, b, fract(at));
        }
        float puffs(vec2 at) {
          float sum = noise(at) * 0.6 + noise(at * vec2(2.7, 2.3) - blown * 0.7) * 0.4;
          #if AIR_DETAIL > 1
            sum += (noise(at * vec2(6.1, 5.3) - blown * 1.6) - 0.5) * 0.2;
          #endif
          return sum;
        }
        float stars(vec3 ray) {
          vec3 a = abs(ray);
          vec2 face = a.y > max(a.x, a.z) ? ray.xz / a.y : a.x > a.z ? ray.yz / a.x + 7.0 : ray.xy / a.z + 17.0;
          vec2 grid = face * 46.0;
          vec2 cell = floor(grid);
          float seed = hash(cell);
          // Most are faint, a few are bright, and all of them stand still enough to look at.
          float bright = pow(max(seed - 0.86, 0.0) / 0.14, 3.0);
          vec2 heart = vec2(hash(cell + 3.7), hash(cell + 9.2)) * 0.6 + 0.2;
          float size = 0.05 + bright * 0.07;
          float star = fall(size * 0.35, size, length(fract(grid) - heart)) * (0.25 + bright) * step(0.86, seed);
          return star * (0.82 + 0.18 * sin(time * (1.0 + seed * 3.0) + seed * 90.0));
        }
        void main() {
          vec3 ray = normalize(look);
          float up = max(ray.y, 0.0);
          vec3 foot = skyAt(vec3(ray.x, 0.0, ray.z));
          vec3 colour = skyAt(ray);

          float bank = 0.0;
          float thick = 0.0;
          vec3 veil = vec3(0.0);
          if (cloud > 0.01 && up > 0.012) {
            vec2 lie = ray.xz / (up + 0.15);
            vec2 at = lie * vec2(0.62, 1.4) - blown;
            float puff = puffs(at);
            // The more clouds there are, the wider the banks.
            float from = mix(0.74, 0.02, pow(cloud, 0.8));
            bank = smoothstep(from, from + 0.17, puff) * smoothstep(0.012, 0.11, up);
            thick = smoothstep(from, from + 0.5, puff);
            #if AIR_DETAIL > 0
              // Lit where there is less cloud on the way to the light.
              vec2 way = direction.xz / (direction.y + 0.15) - lie;
              way *= 0.3 / max(length(way), 0.3);
              float lit = clamp(0.55 - (puffs(at + way * vec2(0.62, 1.4)) - puff) * 2.6 - thick * 0.25, 0.0, 1.0);
            #else
              float lit = 1.0 - thick;
            #endif
            lit = floor(lit * 4.0 + 0.5) / 4.0 * 0.5 + lit * 0.5;
            float facing = max(dot(ray, direction), 0.0);
            vec3 under = mix(mix(zenith, foot, 0.42), zenith * 0.72, storm * 0.7);
            vec3 bright = mix(mix(foot, zenith, 0.12) * 1.06, sun, risen * mix(0.5, 0.16, night));
            veil = mix(under, bright, lit * mix(1.0, 0.35, smoothstep(0.6, 1.0, cloud)));
            // A rim of light around what stands before the sun or the moon.
            veil = mix(veil, mix(sun, vec3(1.0), 0.3), (1.0 - thick) * pow(facing, 10.0) * risen * 0.75);
            // Under a full cover, only the folds in it tell that it is made of clouds.
            veil *= 1.0 + (puff - 0.5) * 0.55 * smoothstep(0.55, 1.0, cloud);
            veil += vec3(0.62, 0.68, 0.8) * flash * (0.35 + 0.65 * smoothstep(0.35, 0.65, noise(lie * 0.4 + 3.0)));
          }

          if (night > 0.01 && up > 0.02) {
            float moonlight = risen * 0.45;
            float seen = night * smoothstep(0.02, 0.3, up) * (1.0 - moonlight) * (1.0 - haze * 0.5);
            colour += stars(ray) * seen * vec3(0.85, 0.93, 1.0);
            #if AIR_DETAIL > 1
              // The Milky Way.
              float across = dot(ray, normalize(vec3(0.62, 0.35, -0.7)));
              vec2 stream = vec2(ray.x * 2.0 + ray.z, ray.y * 2.4) * 3.0;
              float mist = exp(-across * across * 26.0) * (noise(stream) * 0.7 + noise(stream * 3.1) * 0.5);
              colour += vec3(0.055, 0.07, 0.1) * mist * seen;
            #endif
          }

          // The moon, lit from where the sun is.
          float toMoon = dot(ray, moonward);
          if (toMoon > 0.9985 && moonward.y > -0.05) {
            vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), moonward));
            vec3 top = cross(moonward, right);
            vec2 spot = vec2(dot(ray, right), dot(ray, top)) / 0.037;
            float out2 = dot(spot, spot);
            if (out2 < 1.0) {
              vec2 side = normalize(vec2(dot(sunward, right), dot(sunward, top)) + 0.0001);
              float facingUs = 2.0 * moonLit - 1.0;
              vec3 ball = vec3(spot, sqrt(1.0 - out2));
              float day = smoothstep(-0.03, 0.12, dot(ball, vec3(side * sqrt(max(1.0 - facingUs * facingUs, 0.0)), facingUs)));
              float seas = smoothstep(0.42, 0.62, noise(spot * 1.7 + 4.0) * 0.7 + noise(spot * 4.0) * 0.3);
              vec3 face = vec3(0.86, 0.9, 0.92) * (1.0 - seas * 0.24);
              float solid = smoothstep(1.0, 0.9, out2);
              vec3 lunar = mix(colour * 0.8 + vec3(0.012, 0.016, 0.022), face, day);
              colour = mix(colour, lunar, solid * mix(day * 0.4, 1.0, night));
            }
          }
          float toSun = dot(ray, sunward);
          float disc = smoothstep(0.99905, 0.99925, toSun) * (1.0 - night) * smoothstep(-0.035, 0.0, sunward.y);
          colour = mix(colour, mix(sun, vec3(1.0, 0.97, 0.88), 0.55), disc);
          colour = mix(colour, veil, bank * mix(0.88, 0.96, thick));

          float around = atan(ray.z, ray.x) + 3.1416;
          float far = ridge(around, 3.0, 5.0) * 0.082 + ridge(around, 5.0, 17.0) * 0.02 - 0.02;
          float near = ridge(around, 9.0, 3.0) * 0.062 + ridge(around, 11.0, 13.0) * 0.014 - 0.034;
          // From higher up, the edge of the sea lies lower, and so does all that stands behind it.
          float level = ray.y + max(cameraPosition.y, 0.0) / 1100.0;
          if (level < 0.1) {
            vec3 stone = mix(foot, zenith * 0.55, 0.45);
            // The last and first light of the day catches the peaks across from the sun.
            float across = max(-dot(normalize(ray.xz), normalize(sunward.xz)), 0.0) * (1.0 - night) * risen;
            float peak = smoothstep(0.035, 0.075, level + ridge(around, 7.0, 40.0) * 0.012);
            vec3 back = mix(mix(foot, stone, 0.5), mix(foot, mix(sun, vec3(1.0), 0.25), 0.35 + across * 0.5), peak * 0.62 * (1.0 - night * 0.7));
            back = mix(back, foot, haze * 0.45);
            vec3 front = mix(foot, stone, 0.8 - haze * 0.3);
            // Under a full cover they are little more than a shade in the clouds behind them.
            float sunk = smoothstep(0.5, 1.0, cloud) * 0.85;
            back = mix(back, colour * 0.9, sunk);
            front = mix(front, colour * 0.8, sunk);
            colour = mix(colour, back, step(level, far));
            colour = mix(colour, front, step(level, near));
            // Haze over their feet, and the exact colour of the haze where the sea ends.
            colour = mix(foot, colour, smoothstep(-0.004, 0.034 + haze * 0.02, level));
          }
          colour = mix(colour, skyAt(ray), murk);
          gl_FragColor = vec4(dither(colour), 1.0);
          #include <colorspace_fragment>
        }`,
    })
  );
  // After everything solid, which leaves little of it to be drawn.
  dome.renderOrder = 1;
  dome.frustumCulled = false;
  dome.raycast = () => {};

  /** Sets the light for what is overhead and the weather. */
  function set(conditions: Conditions) {
    const light = lightOf(conditions);
    for (const key of ['zenith', 'horizon', 'glow', 'belt', 'air', 'deep', 'shallow'] as const) {
      now[key].setRGB(...light[key]);
    }
    now.sun.setRGB(...light.key);
    now.direction.copy(light.from);
    for (const key of ['strength', 'fill', 'sight', 'lamps', 'haze', 'contrast'] as const) {
      now[key] = light[key];
    }
    uniforms.sunward.value.copy(conditions.sun);
    uniforms.moonward.value.copy(conditions.moon);
    uniforms.moonLit.value = conditions.moonLit;
    uniforms.night.value = light.night;
    uniforms.risen.value = light.risen;
    uniforms.cloud.value = light.cover;
    uniforms.shade.value = light.shade;
    uniforms.haze.value = light.haze;
    uniforms.murk.value = light.murk;
    uniforms.storm.value = conditions.thunder;
    uniforms.glow.value = light.lamps;
  }

  const dressed = new Set<any>();
  /**
   * Puts a material of three.js into this air: haze, the shadows of clouds and the light of lamps.
   * Anything else that changes its shader keeps working if it is set before this.
   */
  function dress(material: any) {
    if (dressed.has(material) || material.isShaderMaterial || material.isSpriteMaterial) return;
    dressed.add(material);
    const solid = Boolean(material.isMeshStandardMaterial);
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey?.();
    material.defines = { ...material.defines, ...defines };
    material.onBeforeCompile = (shader: any, renderer: any) => {
      before?.call(material, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 inAir;')
        .replace(
          '#include <fog_vertex>',
          `#include <fog_vertex>
          vec4 standing = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            standing = instanceMatrix * standing;
          #endif
          inAir = (modelMatrix * standing).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 inAir;${AIR_UNIFORMS}${NOISE}${AIR}${solid ? LAMPLIGHT : ''}`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          reflectedLight.directDiffuse *= cloudShade(inAir.xz);
          reflectedLight.directDiffuse += diffuseColor.rgb
            * lamplight(inAir, inverseTransformDirection(normal, viewMatrix));`
        )
        .replace(
          '#include <opaque_fragment>',
          '#include <opaque_fragment>\ngl_FragColor.rgb = hazed(gl_FragColor.rgb, inAir);'
        )
        .replace('#include <fog_fragment>', '');
    };
    material.customProgramCacheKey = () => `air|${solid}|${key ?? ''}`;
    material.needsUpdate = true;
  }
  /** `dress` for all there is on an object. */
  function dressAll(object: any) {
    object.traverse((part: any) => {
      for (const material of [part.material].flat()) if (material) dress(material);
    });
  }

  function setQuality(next: Quality) {
    Object.assign(defines, DETAIL[next]);
    dome.material.needsUpdate = true;
    for (const material of dressed) {
      Object.assign(material.defines, defines);
      material.needsUpdate = true;
    }
  }

  return { dome, now, uniforms, defines, set, dress, dressAll, setQuality };
}

export type Sky = ReturnType<typeof createSky>;
