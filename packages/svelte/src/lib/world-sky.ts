/** The sky, and what the hour does to everything under it. */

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
export const HOURS = [7, 12, 17.6, 19.3, 22];

const mix = (a: number, b: number, along: number) => a + (b - a) * along;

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
        uniform float night, risen, time;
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
          float cloud = noise(lie * vec2(0.55, 1.5) + time * 0.004) * 0.62
            + noise(lie * vec2(1.5, 3.4) - time * 0.006) * 0.38;
          float bank = smoothstep(0.5, 0.68, cloud) * smoothstep(0.02, 0.14, up) * (1.0 - smoothstep(0.5, 0.9, up));
          float lit = fall(0.5, 0.74, cloud) * (1.0 - night * 0.85);
          colour = mix(colour, mix(mix(zenith, horizon, 0.55), mix(horizon, sun, 0.55), lit), bank * mix(0.55, 0.35, night));

          float disc = smoothstep(0.99885, 0.9991, facing) * risen;
          colour = mix(colour, mix(sun, vec3(1.0), 0.45), disc);

          vec2 grid = vec2(atan(ray.z, ray.x) * 60.0, ray.y * 90.0);
          vec2 cell = floor(grid);
          float star = step(0.975, hash(cell)) * fall(0.05, 0.24, length(fract(grid) - 0.5));
          colour += star * night * smoothstep(0.05, 0.25, up) * (1.0 - bank * 0.8);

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
  /** Sets the light for an hour of the day. */
  function set(hour: number) {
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
