/** What the air does with light: the colours of an hour, haze, clouds, and the lamps at night. */

import type { Heavens } from './world-heavens.js';
import { REACHED } from './world-reach.js';
import type { Weather } from './world-weather.js';

/** What the light depends on. */
export type Conditions = Heavens &
  Pick<Weather, 'cloud' | 'rain' | 'snow' | 'fog' | 'thunder' | 'snowCover'>;

/** Red, green and blue as amounts of light, the way three.js reckons. */
export type Tone = [number, number, number];
const TONES = ['zenith', 'horizon', 'glow', 'belt', 'sunlight', 'air', 'deep', 'shallow'] as const;
type Amount = 'strength' | 'fill' | 'sight' | 'lamps' | 'night';
type Key = Record<(typeof TONES)[number], number> & Record<Amount, number> & { height: number };

/**
 * The light by how high the sun stands, in degrees. By height and not by hour, so that a short
 * winter day has its long dusk. `glow` is the horizon on the sun's side and `belt` the one across.
 */
const HEIGHTS: Key[] = [
  {
    height: -16,
    zenith: 0x060e1a,
    horizon: 0x152c38,
    glow: 0x152c38,
    belt: 0x132733,
    sunlight: 0xff6a38,
    air: 0x3a6073,
    deep: 0x07171f,
    shallow: 0x123a42,
    strength: 0,
    fill: 0.86,
    sight: 105,
    lamps: 1,
    night: 1,
  },
  {
    height: -8,
    zenith: 0x0e1e35,
    horizon: 0x2a4052,
    glow: 0x6b5560,
    belt: 0x22344a,
    sunlight: 0xff6a38,
    air: 0x48687d,
    deep: 0x0a2029,
    shallow: 0x1b464e,
    strength: 0,
    fill: 0.9,
    sight: 105,
    lamps: 1,
    night: 0.7,
  },
  {
    height: -3.5,
    zenith: 0x213a5a,
    horizon: 0x776f80,
    glow: 0xe58a5c,
    belt: 0x5b6480,
    sunlight: 0xff6a38,
    air: 0x73839a,
    deep: 0x11303f,
    shallow: 0x2f5f68,
    strength: 0,
    fill: 0.98,
    sight: 120,
    lamps: 0.85,
    night: 0.15,
  },
  {
    height: 0,
    zenith: 0x3e6080,
    horizon: 0xcb9a8a,
    glow: 0xff9d58,
    belt: 0xae8f9c,
    sunlight: 0xff7a42,
    air: 0x9496a2,
    deep: 0x173d4c,
    shallow: 0x40777a,
    strength: 0.7,
    fill: 1.08,
    sight: 130,
    lamps: 0.55,
    night: 0,
  },
  {
    height: 5,
    zenith: 0x527e95,
    horizon: 0xe2b792,
    glow: 0xffbc6e,
    belt: 0xc7aca6,
    sunlight: 0xffa25e,
    air: 0xa7adb2,
    deep: 0x194552,
    shallow: 0x4c8a84,
    strength: 2.3,
    fill: 1.15,
    sight: 155,
    lamps: 0.2,
    night: 0,
  },
  {
    height: 14,
    zenith: 0x568b9f,
    horizon: 0xdacfae,
    glow: 0xffdfa4,
    belt: 0xc2cbc3,
    sunlight: 0xffd29a,
    air: 0xb2c2c2,
    deep: 0x1a4e5e,
    shallow: 0x4fa294,
    strength: 2.75,
    fill: 1.28,
    sight: 185,
    lamps: 0,
    night: 0,
  },
  {
    height: 32,
    zenith: 0x5190a8,
    horizon: 0xc6d5cb,
    glow: 0xe9e6ca,
    belt: 0xbcd0ce,
    sunlight: 0xffecca,
    air: 0xb5ccd0,
    deep: 0x1b5262,
    shallow: 0x4eaa9a,
    strength: 2.9,
    fill: 1.35,
    sight: 195,
    lamps: 0,
    night: 0,
  },
  {
    height: 70,
    zenith: 0x478aa6,
    horizon: 0xc2d7d2,
    glow: 0xd3dfd2,
    belt: 0xbdd4d2,
    sunlight: 0xfff3dd,
    air: 0xb8d0d4,
    deep: 0x1b5566,
    shallow: 0x50b09e,
    strength: 3,
    fill: 1.4,
    sight: 200,
    lamps: 0,
    night: 0,
  },
];
const MOONLIGHT = 0x9cbfe2;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const mix = (a: number, b: number, along: number) => a + (b - a) * along;
const ease = (from: number, to: number, value: number) => {
  const along = clamp((value - from) / (to - from));
  return along * along * (3 - 2 * along);
};
const toneOf = (hex: number): Tone =>
  [16, 8, 0].map((shift) => {
    const part = ((hex >> shift) & 255) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  }) as Tone;
const blend = (a: Tone, b: Tone, along: number) =>
  a.map((part, index) => mix(part, b[index], along)) as Tone;
const brightness = ([r, g, b]: Tone) => r * 0.2126 + g * 0.7152 + b * 0.0722;

export type Light = Record<Exclude<(typeof TONES)[number], 'sunlight'>, Tone> &
  Record<Exclude<Amount, 'strength'>, number> & {
    /** Where most of the light comes from: the sun, or the moon at night. Never from below. */
    from: Heavens['sun'];
    key: Tone;
    strength: number;
    /** How much of the sun or the moon itself is to be seen, 0–1. */
    risen: number;
    /** How much of the sky the clouds hide, and how much sunlight their shadows take away. */
    cover: number;
    shade: number;
    /** How far shadows stand out, 0–1. */
    contrast: number;
    /** How much fog there is between everything, the sky included, 0–1. */
    murk: number;
    /** Light that hangs in the air around what gives it, 0–1. */
    haze: number;
  };

const KEYS = HEIGHTS.map((key) => ({
  ...key,
  ...(Object.fromEntries(TONES.map((name) => [name, toneOf(key[name])])) as Record<
    (typeof TONES)[number],
    Tone
  >),
}));

/** The light under these conditions. */
export function lightOf({
  sun,
  moon,
  moonLit,
  cloud,
  rain,
  snow,
  fog,
  thunder: storm,
  snowCover,
}: Conditions): Light {
  const falling = Math.max(rain, snow);
  const height = (Math.asin(Math.min(1, Math.max(-1, sun.y))) * 180) / Math.PI;
  const at = KEYS.findIndex((key) => key.height > height);
  const upper = KEYS[at < 0 ? KEYS.length - 1 : at];
  const lower = KEYS[Math.max(0, (at < 0 ? KEYS.length : at) - 1)];
  const along =
    upper === lower ? 0 : clamp((height - lower.height) / (upper.height - lower.height));
  const tone = (name: (typeof TONES)[number]) => blend(lower[name], upper[name], along);
  const amount = (name: Amount) => mix(lower[name], upper[name], along);

  // Clouds even everything out: less from the sun, more from all around, and less colour.
  const cover = clamp(Math.max(cloud, falling * 0.85, fog * 0.95));
  const sheet = ease(0.45, 1, cover);
  const gloom = 1 - storm * 0.42 - rain * 0.14;
  const grey = (from: Tone, much: number, bright = 1): Tone => {
    const level = brightness(from) * bright;
    return blend(from, [level * 0.94, level, level * 1.05], much * sheet).map(
      (part) => part * mix(1, gloom, sheet)
    ) as Tone;
  };
  const horizon = grey(tone('horizon'), 0.78, 0.92);
  const night = amount('night');
  const murk = ease(0.15, 0.85, fog);

  const byMoon = height < -2;
  const moonHigh = ease(0, 0.22, moon.y);
  const from = byMoon ? moon : sun;
  // The moon takes over while the sun gives nothing any more.
  const moonshine = (0.2 + 1.45 * moonLit ** 1.4) * moonHigh * ease(-3, -9, height);
  // Without a moon there are still the stars, straight from above.
  const starlight = 0.2 * ease(-3, -9, height);
  const direct =
    (byMoon ? moonshine : amount('strength') * ease(-0.8, 1.5, height)) *
    (1 - sheet * 0.94) *
    (1 - fog * 0.8);
  const dark = byMoon && moonshine <= starlight;
  const lift = dark ? { x: 0.25, y: 0.92, z: 0.3 } : { ...from, y: Math.max(from.y, 0.075) };
  const length = Math.hypot(lift.x, lift.y, lift.z);

  return {
    // A covered sky is brighter overhead than along the horizon, the other way round from a clear one.
    zenith: blend(
      grey(tone('zenith'), 0.85),
      horizon,
      Math.max(sheet * mix(0.62, 0.25, storm), murk * 0.9)
    ),
    horizon,
    glow: blend(grey(tone('glow'), 0.6), horizon, sheet * 0.82),
    belt: blend(grey(tone('belt'), 0.8), horizon, sheet * 0.7),
    air: grey(tone('air'), 0.55),
    deep: grey(tone('deep'), 0.35),
    shallow: grey(tone('shallow'), 0.4),
    fill: amount('fill') * mix(1, 0.98, sheet) + (byMoon ? moonshine * 0.14 : 0) + snowCover * 0.12,
    // Lamps come on earlier under a dark sky.
    lamps: clamp(amount('lamps') + (1 - night) * sheet * (0.12 + storm * 0.45 + fog * 0.3)),
    night,
    sight: amount('sight') * mix(1, 0.62, falling) * mix(1, 0.06, fog),
    from: { x: lift.x / length, y: lift.y / length, z: lift.z / length },
    key: byMoon ? toneOf(MOONLIGHT) : tone('sunlight'),
    strength: dark ? starlight * (1 - sheet * 0.6) : direct,
    risen:
      (byMoon ? moonHigh * ease(-3, -7, height) * mix(0.25, 1, moonLit) : ease(-2, 0.5, height)) *
      (1 - sheet * 0.92) *
      (1 - fog * 0.7),
    cover,
    shade: 0.62 * ease(0.1, 0.4, cover) * (1 - sheet),
    contrast: 1 - sheet * 0.8,
    murk,
    haze: clamp(0.25 + falling * 0.45 + fog * 0.75 + (1 - ease(2, 25, Math.abs(height))) * 0.2),
  };
}

export const LAMPS = 8;
export const SWEEPS = 2;

/** Value noise for the shaders of the world. */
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

/** The uniforms `AIR` and `LAMPLIGHT` read. Declare none of them again next to it. */
export const AIR_UNIFORMS = /* glsl */ `
  #ifndef AIR_DETAIL
    #define AIR_DETAIL 1
  #endif
  #ifndef AIR_LAMPS
    #define AIR_LAMPS 4
  #endif
  uniform vec3 zenith, horizon, glowing, belt, sun, direction, sunward, warm;
  uniform float night, risen, time, cloud, shade, haze, murk, clear, sight, glow, beamGlow;
  uniform vec2 blown;
  uniform vec4 lights[${LAMPS}], sweeps[${SWEEPS}], beam;
  uniform vec2 beamTilt;
  uniform sampler2D lampReach, boatReach;
  uniform float lantern;
`;

/**
 * Shader functions that everything in the world shares, so that sea, land and sky agree.
 * Needs `NOISE` and `AIR_UNIFORMS` before it.
 *
 * - `skyAt(ray)`: colour of the sky in a direction, without the disc of the sun or single clouds.
 * - `hazed(colour, world)`: the same colour, seen through the air between it and the camera.
 * - `cloudShade(p)`: how much of the sun gets past the clouds to a spot of the world, 0–1.
 * - `dither(colour)`: hides the steps in a smooth gradient. Last of all, before the colour space.
 */
export const AIR = /* glsl */ `
  vec3 skyAt(vec3 ray) {
    float up = max(ray.y, 0.0);
    float side = dot(ray.xz, sunward.xz) / max(length(ray.xz), 0.001);
    vec3 foot = mix(belt, horizon, smoothstep(-1.0, 0.0, side));
    float near = max(side, 0.0);
    foot = mix(foot, glowing, near * near * (0.35 + 0.65 * near * near));
    // The colours of dusk lie low, and further up on the side of the sun.
    float lift = 1.0 - exp(-up * mix(5.2, 3.6, near));
    vec3 colour = mix(foot, zenith, lift);
    float facing = max(dot(ray, direction), 0.0);
    return mix(colour, sun, min(glare(facing) * risen * mix(1.0, 0.4, night) * (0.7 + haze * 0.7), 0.9));
  }
  float hazeAt(vec3 world) {
    vec3 way = world - cameraPosition;
    float through = max(length(way) - clear, 0.0);
    // It lies on the water and thins out upward, so peaks and lamps stand clear of it.
    // Fog reaches higher.
    float thin = mix(0.035, 0.012, murk);
    float from = max(cameraPosition.y, 0.0) * thin;
    float to = max(world.y, 0.0) * thin;
    float rise = to - from;
    float thick = abs(rise) < 0.01 ? exp(-from) : (exp(-from) - exp(-to)) / rise;
    float much = through * max(thick, 0.0) * 1.7 / max(sight - clear, 1.0);
    return 1.0 - exp(-much * (0.35 + much));
  }
  vec3 hazed(vec3 colour, vec3 world) {
    vec3 ray = normalize(world - cameraPosition);
    ray.y = max(ray.y, 0.0) * 0.5;
    return mix(colour, skyAt(ray), hazeAt(world));
  }
  float cloudShade(vec2 p) {
    #if AIR_DETAIL > 0
      vec2 at = p * 0.021 - blown * 2.5;
      float field = noise(at) * 0.68 + noise(at * 2.3 + 5.2) * 0.32;
      return 1.0 - shade * smoothstep(0.0, 0.24, field - mix(0.72, 0.3, cloud));
    #else
      return 1.0 - shade * cloud * 0.6;
    #endif
  }
  vec3 dither(vec3 colour) {
    return colour + (hash(gl_FragCoord.xy) - 0.5) / 300.0 * sqrt(colour + 0.002) * 2.0;
  }
`;

/**
 * `lamplight(world, normal)`: what a surface gets of the lamps nearby, the boat's headlamp and the
 * lighthouses. Needs `AIR_UNIFORMS` before it.
 */
export const LAMPLIGHT = /* glsl */ `
  ${REACHED}
  // How much of the light of one of the lamps nearby gets to a spot.
  float lampReaches(int index, vec3 world) {
    vec3 lamp = lights[index].xyz;
    return float(index) == lantern
      ? reached(boatReach, 0.0, lamp, world)
      : reached(lampReach, float(index), lamp, world);
  }
  vec3 lamplight(vec3 world, vec3 normal) {
    if (glow <= 0.001) return vec3(0.0);
    float sum = 0.0;
    for (int index = 0; index < AIR_LAMPS; index += 1) {
      vec4 light = lights[index];
      if (light.w <= 0.0) continue;
      vec3 way = light.xyz - world;
      float far = dot(way, way);
      float reach = light.w * light.w * 5.0;
      float edge = max(1.0 - far / reach, 0.0);
      if (edge <= 0.0) continue;
      sum += edge * edge / (1.7 + far * 0.55) * (max(dot(normal, way) / sqrt(far + 0.01), 0.0) * 0.8 + 0.2) * 3.8
        * lampReaches(index, world);
    }
    vec3 source = vec3(beam.x, beamTilt.x, beam.y);
    vec3 ahead = world - source;
    float away = max(length(ahead), 0.01);
    ahead /= away;
    float cone = smoothstep(0.9, 0.995, dot(ahead, normalize(vec3(beam.z, beamTilt.y, beam.w))));
    if (cone * beamGlow > 0.0) {
      sum += cone * smoothstep(0.6, 2.5, away) * exp(-away * 0.055) * beamGlow * (max(-dot(normal, ahead), 0.0) * 1.5 + 0.12)
        * reached(boatReach, 0.0, source, world);
    }
    #if AIR_DETAIL > 0
      for (int index = 0; index < ${SWEEPS}; index += 1) {
        vec4 light = sweeps[index];
        if (light.y <= 0.0) continue;
        vec3 off = world - light.xyz;
        float out2 = max(length(off.xz), 0.01);
        float along = abs(dot(off.xz / out2, vec2(cos(light.w), sin(light.w))));
        if (along <= 0.975) continue;
        sum += smoothstep(0.975, 0.999, along) * smoothstep(1.5, 4.0, out2) * exp(-out2 * 0.05)
          * (max(-dot(normal, normalize(off)), 0.0) + 0.15) * 0.7
          * reached(lampReach, float(${LAMPS} + index), light.xyz, world);
      }
    #endif
    return warm * sum * glow;
  }
`;
