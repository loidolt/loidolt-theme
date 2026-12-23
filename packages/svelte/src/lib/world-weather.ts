import type { WorldWeather } from './types.js';
import type { Quality } from './world-quality.js';

/** Weather as the stage draws it: every amount from 0 to 1, and the wind in metres per second. */
export type Weather = Required<Omit<WorldWeather, 'summary' | 'source'>>;

/** What it is like without any news of the weather: a fair day with a breeze. */
export const FAIR: Weather = {
  cloud: 0.35,
  rain: 0,
  snow: 0,
  fog: 0,
  wind: 4,
  gusts: 6,
  windFrom: 250,
  thunder: 0,
  snowCover: 0,
};

/** The weathers to try out, in the order the button goes through them. */
export const WEATHERS: Array<{ name: string; weather: Weather }> = [
  { name: 'Clear', weather: { ...FAIR, cloud: 0, wind: 2, gusts: 3 } },
  { name: 'Overcast', weather: { ...FAIR, cloud: 1, wind: 5, gusts: 8 } },
  { name: 'Fog', weather: { ...FAIR, cloud: 0.6, fog: 0.9, wind: 1, gusts: 2 } },
  { name: 'Rain', weather: { ...FAIR, cloud: 0.95, rain: 0.6, wind: 7, gusts: 12 } },
  {
    name: 'Thunderstorm',
    weather: { ...FAIR, cloud: 1, rain: 1, thunder: 1, wind: 14, gusts: 24 },
  },
  { name: 'Snow', weather: { ...FAIR, cloud: 0.95, snow: 0.6, snowCover: 0.8, wind: 4, gusts: 6 } },
  {
    name: 'Blizzard',
    weather: { ...FAIR, cloud: 1, snow: 1, snowCover: 1, fog: 0.35, wind: 17, gusts: 28 },
  },
];

const within = (value: number | undefined, fallback: number, most = 1) =>
  Number.isFinite(value) ? Math.min(most, Math.max(0, value!)) : fallback;

/** Fills in what is not known, and keeps the rest within bounds. */
export function readWeather(given: WorldWeather | null | undefined): Weather {
  if (!given) return FAIR;
  const wind = within(given.wind, FAIR.wind, 40);
  return {
    cloud: within(given.cloud, FAIR.cloud),
    rain: within(given.rain, 0),
    snow: within(given.snow, 0),
    fog: within(given.fog, 0),
    wind,
    gusts: Math.max(wind, within(given.gusts, wind * 1.5, 60)),
    windFrom: Number.isFinite(given.windFrom) ? given.windFrom! : FAIR.windFrom,
    thunder: within(given.thunder, 0),
    snowCover: within(given.snowCover, 0),
  };
}

/** Where the wind goes, with north away from the viewer and east to the right. */
export function windAlong(from: number): { x: number; z: number } {
  const angle = (from * Math.PI) / 180;
  return { x: -Math.sin(angle), z: Math.cos(angle) };
}

/** How high the swell runs in a wind, where 1 is a breeze. */
export const roughness = (wind: number) => 0.4 + Math.min(1.5, (wind / 4) * 0.6 * (1 - wind / 60));

/** Side of the cube around the camera that rain and snow fall in. */
const REACH = 40;
const DROPS = 9000;
const FLAKES = 22000;

/** Rain and snow around the camera. What leaves the cube on one side comes back on the other. */
export function createFall(THREE: any, quality: Quality) {
  const uniforms = {
    /** How far everything has fallen and been blown so far. */
    moved: { value: new THREE.Vector3() },
    /** One streak of rain. */
    streak: { value: new THREE.Vector3(0, -1, 0) },
    tint: { value: new THREE.Color() },
    strength: { value: 0 },
    size: { value: 1 },
    time: { value: 0 },
  };
  const place = /* glsl */ `
    uniform vec3 moved;
    vec3 fallen(vec3 seed, vec3 off) {
      vec3 at = mod(seed * ${REACH.toFixed(1)} + off - cameraPosition, ${REACH.toFixed(1)});
      return at - ${(REACH / 2).toFixed(1)} + cameraPosition;
    }`;
  const seeds = (count: number, copies: number) => {
    const points: number[] = [];
    for (let index = 0; index < count; index += 1) {
      const seed = [Math.random(), Math.random(), Math.random()];
      for (let copy = 0; copy < copies; copy += 1) points.push(...seed);
    }
    return new THREE.Float32BufferAttribute(points, 3);
  };

  const drops = new THREE.BufferGeometry();
  drops.setAttribute('position', seeds(DROPS, 2));
  drops.setAttribute(
    'end',
    new THREE.Float32BufferAttribute(
      Array.from({ length: DROPS * 2 }, (_, index) => index % 2),
      1
    )
  );
  const rain = new THREE.LineSegments(
    drops,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, strength: { value: 0 } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float end;
        uniform vec3 streak;
        varying float fade;
        ${place}
        void main() {
          vec3 at = fallen(position, moved);
          float away = distance(at, cameraPosition);
          fade = smoothstep(1.5, 6.0, away) * (1.0 - smoothstep(14.0, 20.0, away)) * (1.0 - end * 0.8);
          gl_Position = projectionMatrix * viewMatrix * vec4(at - streak * end, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 tint;
        uniform float strength;
        varying float fade;
        void main() {
          gl_FragColor = vec4(tint, fade * strength);
          #include <colorspace_fragment>
        }`,
    })
  );

  const flakes = new THREE.BufferGeometry();
  flakes.setAttribute('position', seeds(FLAKES, 1));
  const snow = new THREE.Points(
    flakes,
    new THREE.ShaderMaterial({
      uniforms: {
        ...uniforms,
        moved: { value: new THREE.Vector3() },
        strength: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float size, time;
        varying float fade;
        ${place}
        void main() {
          vec3 sway = vec3(sin(time * 1.1 + position.y * 40.0), 0.0, cos(time * 0.9 + position.x * 40.0)) * 0.5;
          vec3 at = fallen(position, moved) + sway;
          float away = distance(at, cameraPosition);
          fade = smoothstep(2.5, 6.0, away) * (1.0 - smoothstep(14.0, 20.0, away));
          gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
          gl_PointSize = max(1.5, size * (0.6 + fract(position.x * 91.0) * 0.8) / gl_Position.w);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 tint;
        uniform float strength;
        varying float fade;
        void main() {
          // Four corners rather than round, like everything else here.
          vec2 off = abs(gl_PointCoord - 0.5);
          if (off.x + off.y > 0.5) discard;
          gl_FragColor = vec4(tint, fade * strength);
          #include <colorspace_fragment>
        }`,
    })
  );
  for (const each of [rain, snow]) {
    each.frustumCulled = false;
    each.renderOrder = 2;
    each.visible = false;
    each.raycast = () => {};
  }

  /** The share of them to draw on this device. */
  let share = 1;
  function setQuality(quality: Quality) {
    share = { low: 0.3, medium: 0.6, high: 1 }[quality];
  }
  setQuality(quality);

  /** Lets it fall for a moment. `tall` is how many pixels a unit takes at a distance of one. */
  function step(weather: Weather, light: any, seconds: number, tall: number) {
    rain.visible = weather.rain > 0.01;
    snow.visible = weather.snow > 0.01;
    if (!rain.visible && !snow.visible) return;
    const { x, z } = windAlong(weather.windFrom);
    const blow = (object: any, down: number, carried: number) => {
      const { moved } = object.material.uniforms;
      moved.value.x = (moved.value.x + x * weather.wind * carried * seconds) % REACH;
      moved.value.y = (moved.value.y - down * seconds) % REACH;
      moved.value.z = (moved.value.z + z * weather.wind * carried * seconds) % REACH;
    };
    uniforms.tint.value.copy(light);
    uniforms.time.value += seconds;
    uniforms.size.value = tall * 0.06;
    if (rain.visible) {
      blow(rain, 26, 0.7);
      uniforms.streak.value
        .set(x * weather.wind * 0.7, -26, z * weather.wind * 0.7)
        .multiplyScalar(0.036);
      rain.material.uniforms.strength.value = 0.32 + weather.rain * 0.38;
      drops.setDrawRange(0, Math.round(DROPS * share * (0.2 + weather.rain * 0.8)) * 2);
    }
    if (snow.visible) {
      blow(snow, 2.6 + weather.wind * 0.12, 0.65);
      snow.material.uniforms.strength.value = 0.9;
      flakes.setDrawRange(0, Math.round(FLAKES * share * (0.15 + weather.snow * 0.85)));
    }
  }
  return { rain, snow, step, setQuality };
}

/** Lets snow lie on whatever faces up, on every material that is given to it. */
export function createCover(THREE: any) {
  const amount = { value: 0 };
  const white = { value: new THREE.Color(0xf1f5f7) };
  function cover(material: any) {
    material.onBeforeCompile = (shader: any) => {
      shader.uniforms.snowCover = amount;
      shader.uniforms.snowWhite = white;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float snowCover;\nuniform vec3 snowWhite;'
        )
        .replace(
          '#include <normal_fragment_begin>',
          `#include <normal_fragment_begin>
          float facesUp = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
          float lies = smoothstep(0.95 - snowCover * 0.7, 1.05 - snowCover * 0.55, facesUp);
          diffuseColor.rgb = mix(diffuseColor.rgb, snowWhite, lies * min(1.0, snowCover * 3.0) * 0.94);`
        );
    };
  }
  return { cover, amount };
}
