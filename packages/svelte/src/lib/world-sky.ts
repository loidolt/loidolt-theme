/** The sky, and what the hour and the weather do to everything under it. */
import { FAIR, type Weather } from './world-weather.js';

/** Light at one hour of the day. Colours are light, not paint, so they don't come from the theme. */
interface Light {
  hour: number;
  zenith: number;
  /** Also the colour of the fog, so that the sea runs into the sky. */
  horizon: number;
  sun: number;
  strength: number;
  /** Light from all around, and how much of it. */
  air: number;
  fill: number;
  deep: number;
  shallow: number;
  /** How far one can see, in world units. */
  sight: number;
  /** How much the lamps count, 0–1. */
  lamps: number;
}

const DAY: Light[] = [
  {
    hour: 0,
    zenith: 0x081019,
    horizon: 0x17303b,
    sun: 0x8fb4d6,
    strength: 0.75,
    air: 0x3d6475,
    fill: 0.8,
    deep: 0x071820,
    shallow: 0x143d44,
    sight: 105,
    lamps: 1,
  },
  {
    hour: 4.8,
    zenith: 0x16283a,
    horizon: 0x4a5a66,
    sun: 0x9fb8d0,
    strength: 0.5,
    air: 0x58788a,
    fill: 0.9,
    deep: 0x0c2530,
    shallow: 0x24525a,
    sight: 95,
    lamps: 0.9,
  },
  {
    hour: 6.6,
    zenith: 0x5f8494,
    horizon: 0xe3b590,
    sun: 0xffb877,
    strength: 2.1,
    air: 0xa9b3b0,
    fill: 1.25,
    deep: 0x1c4654,
    shallow: 0x4d8a88,
    sight: 130,
    lamps: 0.25,
  },
  {
    hour: 10,
    zenith: 0x5d95a6,
    horizon: 0xc3d3c9,
    sun: 0xfff0d2,
    strength: 2.7,
    air: 0xb5ccd0,
    fill: 1.35,
    deep: 0x1b5262,
    shallow: 0x58a197,
    sight: 190,
    lamps: 0,
  },
  {
    hour: 15,
    zenith: 0x5c91a0,
    horizon: 0xd6d3ba,
    sun: 0xffe7ba,
    strength: 2.7,
    air: 0xb5c6c4,
    fill: 1.3,
    deep: 0x1a4e5e,
    shallow: 0x559b92,
    sight: 190,
    lamps: 0,
  },
  {
    hour: 17.6,
    zenith: 0x57808d,
    horizon: 0xefbd88,
    sun: 0xffbe78,
    strength: 2.6,
    air: 0xacaea6,
    fill: 1.15,
    deep: 0x194552,
    shallow: 0x4c8a84,
    sight: 160,
    lamps: 0.15,
  },
  {
    hour: 19.2,
    zenith: 0x33445c,
    horizon: 0xd87a52,
    sun: 0xff7f49,
    strength: 1.7,
    air: 0x84808a,
    fill: 1,
    deep: 0x132f3d,
    shallow: 0x36656c,
    sight: 125,
    lamps: 0.7,
  },
  {
    hour: 20.8,
    zenith: 0x101d2b,
    horizon: 0x2f4654,
    sun: 0x8fb4d6,
    strength: 0.5,
    air: 0x4b6d7e,
    fill: 0.85,
    deep: 0x091e28,
    shallow: 0x1b474e,
    sight: 105,
    lamps: 1,
  },
];

const SUNRISE = 5.2;
const SUNSET = 19.9;

/** The hour someone arrives at: late afternoon in a light theme, night in a dark one. */
export const ARRIVAL = { light: 16.8, dark: 22 } as const;
/** Where the button for the time of day goes next. */
export const HOURS = [
  { name: 'Morning', hour: 7 },
  { name: 'Noon', hour: 12 },
  { name: 'Late afternoon', hour: 17.6 },
  { name: 'Sunset', hour: 19.3 },
  { name: 'Night', hour: 22 },
];

const mix = (a: number, b: number, along: number) => a + (b - a) * along;

const DAY_LENGTH = 86_400_000;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** When the sun rises and sets around a moment, by the sunrise equation. Good to a few minutes. */
export function sunTimes(time: number, latitude: number, longitude: number) {
  const noon2000 = Date.UTC(2000, 0, 1, 12);
  const cycle = Math.round((time - noon2000) / DAY_LENGTH + longitude / 360);
  return [-1, 0, 1].map((off) => {
    const day = cycle + off - longitude / 360;
    const anomaly = radians((357.5291 + 0.98560028 * day) % 360);
    const centre = 1.9148 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly);
    const along = radians((((anomaly * 180) / Math.PI + centre + 282.9372) % 360) + 0);
    const noon = day + 0.0053 * Math.sin(anomaly) - 0.0069 * Math.sin(2 * along);
    const tilt = Math.asin(Math.sin(along) * Math.sin(radians(23.4397)));
    const reach =
      (Math.sin(radians(-0.833)) - Math.sin(radians(latitude)) * Math.sin(tilt)) /
      (Math.cos(radians(latitude)) * Math.cos(tilt));
    // Near the poles, a day without a sunrise still gets a moment of one.
    const half = Math.acos(Math.min(0.999, Math.max(-0.999, reach))) / (2 * Math.PI);
    return {
      rise: noon2000 + (noon - half) * DAY_LENGTH,
      set: noon2000 + (noon + half) * DAY_LENGTH,
    };
  });
}

/** The hour of the sky at a place on Earth, so that its sun rises and sets when it does there. */
export function hourAt(time: number, latitude: number, longitude: number): number {
  const days = sunTimes(time, latitude, longitude);
  for (const [index, { rise, set }] of days.entries()) {
    if (time >= rise && time < set) {
      return SUNRISE + ((time - rise) / (set - rise)) * (SUNSET - SUNRISE);
    }
    const next = days[index + 1]?.rise;
    if (next && time >= set && time < next) {
      return (SUNSET + ((time - set) / (next - set)) * (24 - SUNSET + SUNRISE)) % 24;
    }
  }
  return 0;
}

/** Direction of the sun, or of the moon when it is down, and how far it is through its arc. */
export function sunAt(hour: number): { x: number; y: number; z: number; risen: number } {
  const night = 24 - (SUNSET - SUNRISE);
  const up = hour >= SUNRISE && hour < SUNSET;
  const along = up ? (hour - SUNRISE) / (SUNSET - SUNRISE) : ((hour - SUNSET + 24) % 24) / night;
  const height = 0.1 + Math.sin(along * Math.PI) * 0.95;
  const around = mix(-2.7, 0.1, along);
  const length = Math.hypot(1, height);
  return {
    x: Math.cos(around) / length,
    y: height / length,
    z: Math.sin(around) / length,
    // Changes over while neither is there to be seen.
    risen: Math.min(1, Math.min(along, 1 - along) / 0.05),
  };
}

export function createSky(THREE: any) {
  const now = {
    zenith: new THREE.Color(),
    horizon: new THREE.Color(),
    sun: new THREE.Color(),
    air: new THREE.Color(),
    deep: new THREE.Color(),
    shallow: new THREE.Color(),
    direction: new THREE.Vector3(0, 1, 0),
    strength: 1,
    fill: 1,
    sight: 150,
    lamps: 0,
  };
  const uniforms = {
    zenith: { value: now.zenith },
    horizon: { value: now.horizon },
    sun: { value: now.sun },
    direction: { value: now.direction },
    night: { value: 0 },
    risen: { value: 1 },
    time: { value: 0 },
    cloud: { value: FAIR.cloud },
    /** How far the wind has carried the clouds. */
    blown: { value: new THREE.Vector2() },
    /** Lightning, somewhere in the clouds. */
    flash: { value: 0 },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(700, 32, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms,
      vertexShader: /* glsl */ `
        varying vec3 look;
        void main() {
          look = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 zenith, horizon, sun, direction;
        uniform float night, risen, time, cloud, flash;
        uniform vec2 blown;
        varying vec3 look;
        ${NOISE}
        // Far mountains with straight edges, like cut paper.
        float ridge(float around, float seed, float steps) {
          float at = around * steps;
          float from = floor(at);
          float a = hash(vec2(mod(from, steps * 6.2832), seed));
          float b = hash(vec2(mod(from + 1.0, steps * 6.2832), seed));
          return mix(a, b, fract(at));
        }
        void main() {
          vec3 ray = normalize(look);
          float up = max(ray.y, 0.0);
          vec3 colour = mix(horizon, zenith, smoothstep(0.0, 0.55, pow(up, 0.75)));
          float facing = max(dot(ray, direction), 0.0);
          colour = mix(colour, sun, glare(facing) * risen * (1.0 - night * 0.65));
          vec3 foot = mix(horizon, sun, glare(facing) * risen * (1.0 - night * 0.65));

          // Long flat clouds that catch the sun from below.
          vec2 lie = ray.xz / (up + 0.16);
          float puff = noise(lie * vec2(0.55, 1.5) - blown) * 0.62
            + noise(lie * vec2(1.5, 3.4) - blown * 1.7) * 0.38;
          // The more clouds there are, the lower and wider the banks.
          float from = mix(0.78, 0.12, pow(cloud, 0.7));
          float bank = smoothstep(from, from + 0.18, puff) * smoothstep(0.02, 0.14, up)
            * (1.0 - smoothstep(0.5, 0.9, up) * (1.0 - cloud)) * step(0.01, cloud);
          float lit = fall(from, from + 0.26, puff) * (1.0 - night * 0.85);
          colour = mix(colour, mix(mix(zenith, horizon, 0.55), mix(horizon, sun, 0.55), lit), bank * mix(0.55, 0.35, night));
          // Under a full cover, only the folds in it tell that it is made of clouds.
          float fold = noise(lie * vec2(0.8, 2.2) - blown * 1.3) - 0.5 + (noise(lie * vec2(2.4, 6.0) - blown * 2.0) - 0.5) * 0.4;
          colour *= 1.0 + fold * 0.5 * smoothstep(0.55, 1.0, cloud) * smoothstep(0.03, 0.2, up);

          colour += vec3(0.62, 0.68, 0.8) * flash * bank * (0.35 + 0.65 * smoothstep(0.35, 0.65, noise(lie * 0.4 + 3.0)));

          float disc = smoothstep(0.99885, 0.9991, facing) * risen * (1.0 - bank * smoothstep(0.5, 0.95, cloud));
          colour = mix(colour, mix(sun, vec3(1.0), 0.45), disc);

          vec2 grid = vec2(atan(ray.z, ray.x) * 60.0, ray.y * 90.0);
          vec2 cell = floor(grid);
          float star = step(0.975, hash(cell)) * fall(0.05, 0.24, length(fract(grid) - 0.5));
          colour += star * night * smoothstep(0.05, 0.25, up) * (1.0 - bank * 0.8) * (1.0 - smoothstep(0.4, 0.9, cloud));

          float around = atan(ray.z, ray.x) + 3.1416;
          float far = ridge(around, 3.0, 5.0) * 0.075 + ridge(around, 5.0, 17.0) * 0.018 - 0.022;
          float near = ridge(around, 9.0, 3.0) * 0.062 + ridge(around, 11.0, 13.0) * 0.014 - 0.034;
          vec3 stone = mix(horizon, zenith * 0.6, 0.42);
          colour = mix(colour, mix(horizon, stone, 0.38), step(ray.y, far));
          colour = mix(colour, mix(horizon, stone, 0.72), step(ray.y, near));
          // Haze over their feet, and the exact colour of the fog where the sea ends.
          colour = mix(foot, colour, smoothstep(-0.004, 0.034, ray.y));
          gl_FragColor = vec4(colour, 1.0);
          #include <colorspace_fragment>
        }`,
    })
  );
  dome.renderOrder = -1;
  dome.frustumCulled = false;

  const [one, other] = [new THREE.Color(), new THREE.Color()];
  /** Takes the colour out of something, as far as clouds are in front of the sun. */
  const dull = (colour: any, amount: number, shade: number) => {
    const grey = (colour.r * 0.3 + colour.g * 0.59 + colour.b * 0.11) * shade;
    colour.lerp(one.setRGB(grey * 0.8, grey * 0.97, grey * 1.06), amount);
  };
  /** Sets the light for an hour of the day in some weather. */
  function set(hour: number, weather: Weather = FAIR) {
    const at = ((hour % 24) + 24) % 24;
    const next = DAY.findIndex((light) => light.hour > at);
    const from = DAY[(next < 0 ? DAY.length : next) - 1];
    const to = DAY[next < 0 ? 0 : next];
    const along = (at - from.hour) / ((to.hour || 24) - from.hour);
    for (const key of ['zenith', 'horizon', 'sun', 'air', 'deep', 'shallow'] as const) {
      now[key].copy(one.setHex(from[key])).lerp(other.setHex(to[key]), along);
    }
    for (const key of ['strength', 'fill', 'sight', 'lamps'] as const) {
      now[key] = mix(from[key], to[key], along);
    }
    const { x, y, z, risen } = sunAt(at);
    now.direction.set(x, y, z);
    now.strength *= risen;
    uniforms.risen.value = risen;
    uniforms.night.value = Math.max(0, (now.lamps - 0.6) / 0.4);

    const { cloud, rain, snow, fog, thunder } = weather;
    const veil = Math.min(1, Math.max(0, (cloud - 0.45) / 0.5));
    const gloom = 1 - 0.16 * veil - 0.14 * rain - 0.22 * thunder;
    now.zenith.lerp(now.horizon, veil * 0.55 + fog * 0.4 * (1 - veil));
    for (const key of ['zenith', 'horizon', 'air'] as const) {
      dull(now[key], Math.max(veil * 0.85, fog * 0.7, snow * 0.9), gloom);
    }
    dull(now.sun, veil * 0.8, 1);
    dull(now.deep, veil * 0.45, gloom);
    dull(now.shallow, veil * 0.5, gloom);
    // Less sun, and more light from everywhere instead: no shadows under a grey sky.
    now.strength *= (1 - veil * 0.88) * (1 - fog * 0.7);
    now.fill *= 1 + veil * 0.45 * (1 - now.lamps) - thunder * 0.2;
    now.sight *= (1 - rain * 0.45) * (1 - snow * 0.5) * (1 - fog * 0.85);
    now.lamps = Math.max(now.lamps, rain * 0.45, snow * 0.4, fog * 0.6, thunder * 0.75);
    uniforms.cloud.value = Math.max(cloud, fog);
    uniforms.risen.value = risen * (1 - veil * 0.9) * (1 - fog * 0.8);
  }
  return { dome, now, uniforms, set };
}

export type Sky = ReturnType<typeof createSky>;

/** Value noise for the shaders of the sky and the sea. */
export const NOISE = /* glsl */ `
  float fall(float from, float to, float value) {
    return 1.0 - smoothstep(from, to, value);
  }
  // How much of the sun is in the air around it.
  float glare(float facing) {
    return pow(facing, 7.0) * 0.38 + pow(facing, 60.0) * 0.35;
  }
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
`;
