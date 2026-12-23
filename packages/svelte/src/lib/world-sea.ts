import { NOISE, type Sky } from './world-sky.js';

/** Direction, height, length and pace of each swell. Few and simple, so a boat rides them well. */
const SWELLS = [
  { x: 0.86, z: 0.51, height: 0.17, length: 21, pace: 1.05 },
  { x: -0.42, z: 0.91, height: 0.11, length: 12.5, pace: 1.35 },
  { x: 0.97, z: -0.26, height: 0.06, length: 7.3, pace: 1.8 },
  { x: 0.24, z: 0.97, height: 0.03, length: 4.1, pace: 2.4 },
];
/** Distance from the shore over which the swell comes up, and that the map of shores reaches. */
const REACH = 12;
const CELLS = 384;
export const LIGHTS = 8;

const smoothstep = (from: number, to: number, value: number) => {
  const along = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return along * along * (3 - 2 * along);
};

/** How far each point of the water is from land, on a grid over a square of the world. */
export function shoreMap(
  land: (x: number, z: number) => boolean,
  middle: { x: number; z: number },
  size: number,
  cells = CELLS
) {
  const cell = size / cells;
  const far = new Float32Array(cells * cells).fill(1e4);
  for (let row = 0; row < cells; row += 1) {
    const z = middle.z + (row + 0.5) * cell - size / 2;
    for (let column = 0; column < cells; column += 1) {
      if (land(middle.x + (column + 0.5) * cell - size / 2, z)) far[row * cells + column] = 0;
    }
  }
  // Two sweeps that hand each cell's distance on to its neighbours.
  const near = (at: number, column: number, row: number, dx: number, dz: number) => {
    const [c, r] = [column + dx, row + dz];
    if (c < 0 || r < 0 || c >= cells || r >= cells) return;
    far[at] = Math.min(far[at], far[r * cells + c] + Math.hypot(dx, dz) * cell);
  };
  for (let at = 0; at < far.length; at += 1) {
    const [column, row] = [at % cells, Math.floor(at / cells)];
    near(at, column, row, -1, 0);
    near(at, column, row, 0, -1);
    near(at, column, row, -1, -1);
    near(at, column, row, 1, -1);
  }
  for (let at = far.length - 1; at >= 0; at -= 1) {
    const [column, row] = [at % cells, Math.floor(at / cells)];
    near(at, column, row, 1, 0);
    near(at, column, row, 0, 1);
    near(at, column, row, 1, 1);
    near(at, column, row, -1, 1);
  }
  return (x: number, z: number) => {
    const column = Math.floor((x - middle.x + size / 2) / cell);
    const row = Math.floor((z - middle.z + size / 2) / cell);
    const outside = column < 0 || row < 0 || column >= cells || row >= cells;
    return outside ? 1e4 : far[row * cells + column];
  };
}

/** Height of the water, the same as in the shader below. */
export function swellAt(x: number, z: number, time: number, shore: number, rough = 1) {
  let height = 0;
  for (const each of SWELLS) {
    const wave = (2 * Math.PI) / each.length;
    height += Math.sin((x * each.x + z * each.z) * wave + time * each.pace) * each.height;
  }
  return height * rough * smoothstep(0.5, REACH - 1, shore);
}

/** The sea: one disc that travels with the camera, finer in the middle. */
export function createSea(
  THREE: any,
  sky: Sky,
  shoreAt: (x: number, z: number) => number,
  middle: { x: number; z: number },
  size: number
) {
  const data = new Uint8Array(CELLS * CELLS);
  for (let row = 0; row < CELLS; row += 1) {
    for (let column = 0; column < CELLS; column += 1) {
      const x = middle.x + ((column + 0.5) / CELLS - 0.5) * size;
      const z = middle.z + ((row + 0.5) / CELLS - 0.5) * size;
      data[row * CELLS + column] = Math.min(1, shoreAt(x, z) / REACH) * 255;
    }
  }
  const shores = new THREE.DataTexture(data, CELLS, CELLS, THREE.RedFormat);
  shores.minFilter = shores.magFilter = THREE.LinearFilter;
  shores.unpackAlignment = 1;
  shores.needsUpdate = true;

  const uniforms = {
    ...sky.uniforms,
    deep: { value: sky.now.deep },
    shallow: { value: sky.now.shallow },
    foam: { value: new THREE.Color() },
    shores: { value: shores },
    square: { value: new THREE.Vector3(middle.x, middle.z, size) },
    clear: { value: 60 },
    sight: { value: 200 },
    glow: { value: 0 },
    lights: { value: Array.from({ length: LIGHTS }, () => new THREE.Vector4(0, 0, 0, 0)) },
    warm: { value: new THREE.Color(0xffb45c) },
    /** Where the boat's lamp is, and which way it shines. */
    beam: { value: new THREE.Vector4() },
    beamGlow: { value: 0 },
    /** How high the swell runs; 1 in a breeze. */
    rough: { value: 1 },
    rain: { value: 0 },
  };
  const swells = SWELLS.map(({ x, z, height, length, pace }) => {
    const wave = (2 * Math.PI) / length;
    const phase = `dot(p, vec2(${x.toFixed(3)}, ${z.toFixed(3)})) * ${wave.toFixed(4)} + time * ${pace.toFixed(3)}`;
    return `
      s = ${phase};
      sum.x += sin(s) * ${height.toFixed(3)};
      sum.yz += cos(s) * ${(height * wave).toFixed(5)} * vec2(${x.toFixed(3)}, ${z.toFixed(3)});`;
  }).join('');
  const shared = /* glsl */ `
    uniform sampler2D shores;
    uniform vec3 square;
    uniform float time, rough;
    float shoreAt(vec2 p) {
      vec2 at = (p - square.xy) / square.z + 0.5;
      vec2 inside = step(vec2(0.0), at) * step(at, vec2(1.0));
      return mix(1.0, texture2D(shores, at).r, inside.x * inside.y) * ${REACH.toFixed(1)};
    }
    // Height, and how steeply it rises along x and z.
    vec3 swell(vec2 p, float shore) {
      vec3 sum = vec3(0.0);
      float s;
      ${swells}
      return sum * rough * smoothstep(0.5, ${(REACH - 1).toFixed(1)}, shore);
    }`;

  // Rings that grow with their distance.
  const [around, rings] = [96, 84];
  const points: number[] = [0, 0, 0];
  const faces: number[] = [];
  let radius = 0.6;
  for (let ring = 0; ring < rings; ring += 1) {
    for (let step = 0; step < around; step += 1) {
      const angle = ((step + (ring % 2) / 2) / around) * Math.PI * 2;
      points.push(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      const here = 1 + ring * around + step;
      const next = 1 + ring * around + ((step + 1) % around);
      if (ring === 0) faces.push(0, next, here);
      else faces.push(here - around, next, here, here - around, next - around, next);
    }
    radius = Math.max(radius + 0.55, radius * 1.075);
  }
  const disc = new THREE.BufferGeometry();
  disc.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  disc.setIndex(faces);

  const water = new THREE.Mesh(
    disc,
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec3 world;
        ${shared}
        void main() {
          world = (modelMatrix * vec4(position, 1.0)).xyz;
          world.y = swell(world.xz, shoreAt(world.xz)).x;
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 zenith, horizon, sun, direction, deep, shallow, foam, warm;
        uniform float night, risen, clear, sight, glow, beamGlow, rain, cloud;
        uniform vec4 lights[${LIGHTS}];
        uniform vec4 beam;
        varying vec3 world;
        ${shared}
        ${NOISE}
        void main() {
          vec2 p = world.xz;
          float shore = shoreAt(p);
          vec3 wave = swell(p, shore);
          vec3 back = cameraPosition - world;
          float away = length(back);
          back /= away;
          // Detail fades with distance, before it turns into sparkle.
          float fine = 1.0 - smoothstep(40.0, 150.0, away);
          vec2 chop = vec2(
            noise(p * 0.9 + vec2(time * 0.5, 0.0)) - noise(p * 0.9 + vec2(time * 0.5, 7.7)),
            noise(p * 1.1 + vec2(3.1, -time * 0.45)) - noise(p * 1.1 + vec2(9.4, -time * 0.45))
          );
          vec3 normal = normalize(vec3(-wave.y * 1.7 - chop.x * 0.055 * fine, 1.0, -wave.z * 1.7 - chop.y * 0.055 * fine));

          // Painted in a few flat tones rather than one smooth one.
          float open = smoothstep(0.2, 6.5, shore + (noise(p * 0.5) - 0.5) * 1.6);
          vec3 colour = mix(shallow, deep, floor(open * 4.0 + 0.5) / 4.0 * 0.5 + open * 0.5);
          float slope = dot(normal, normalize(vec3(direction.x, 0.55, direction.z)));
          float tone = smoothstep(0.3, 0.68, slope + (noise(p * 0.32 + time * 0.05) - 0.5) * 0.12);
          colour *= mix(0.78, 1.2, floor(tone * 3.0 + 0.5) / 3.0 * 0.6 + tone * 0.4);

          float graze = pow(1.0 - max(dot(normal, back), 0.0), 4.0);
          vec3 bounce = reflect(-back, normal);
          vec3 above = mix(horizon, zenith, smoothstep(0.0, 0.5, bounce.y));
          float toSun = max(dot(bounce, direction), 0.0);
          above = mix(above, sun, pow(toSun, 14.0) * 0.4 * risen * (1.0 - night * 0.5));
          colour = mix(colour, above, 0.05 + graze * 0.42);

          // Glints on the way to the sun, in dabs.
          float dab = noise(p * vec2(1.5, 3.4) + vec2(time * 0.7, time * 0.4));
          float glint = smoothstep(0.72, 0.8, dab + pow(toSun, 24.0) * 0.42 - 0.12);
          colour = mix(colour, mix(sun, vec3(1.0), 0.25), glint * pow(toSun, 6.0) * risen * mix(0.85, 0.16, night) * (1.0 - smoothstep(90.0, 220.0, away)));

          // Strokes along the crests, and foam that laps at the shore.
          float bright = mix(1.0, 0.26, night);
          vec2 lie = vec2(dot(p, vec2(0.86, 0.51)), dot(p, vec2(-0.51, 0.86)));
          float stroke = noise(vec2(lie.x * 1.9 + time * 0.9, lie.y * 0.34)) * 0.7 + noise(lie * vec2(4.2, 0.9)) * 0.3;
          float crest = smoothstep(0.02, 0.26, wave.x) * smoothstep(0.6, 0.72, noise(p * 0.16 + time * 0.04) + rough * 0.32 - 0.2);
          colour = mix(colour, foam * bright, smoothstep(0.64, 0.7, stroke) * crest * min(0.8, 0.12 + rough * 0.3) * fine);

          // Rain draws small rings, each in its own square of the water.
          if (rain > 0.01) {
            vec2 square = floor(p * 1.4);
            float seed = hash(square);
            float beat = fract(time * 1.3 + seed * 7.0);
            vec2 heart = vec2(hash(square + 3.1), hash(square + 8.7)) * 0.5 + 0.25;
            float round = abs(length(fract(p * 1.4) - heart) - beat * 0.24);
            float drop = fall(0.015, 0.05, round) * (1.0 - beat) * step(seed, rain * 0.85);
            colour = mix(colour, mix(horizon, foam, 0.4) * mix(1.0, 0.6, night), drop * 0.6 * (1.0 - smoothstep(14.0, 45.0, away)));
          }

          float rough = noise(p * 1.35 + time * 0.12);
          float lap = shore + (rough - 0.5) * 1.1 + sin(time * 0.8 + noise(p * 0.2) * 6.0) * 0.22;
          float edge = fall(0.5, 0.62, lap);
          float ringing = fall(0.05, 0.16, abs(fract(lap * 0.46 - time * 0.07) - 0.5))
            * smoothstep(0.42, 0.56, noise(p * 0.8 + 4.0)) * fall(1.2, 4.6, lap);
          colour = mix(colour, foam * bright, max(edge * 0.92, ringing * 0.55));

          // Lamps, drawn out toward whoever is looking.
          vec3 shine = vec3(0.0);
          for (int index = 0; index < ${LIGHTS}; index += 1) {
            vec4 light = lights[index];
            if (light.w <= 0.0) continue;
            vec2 off = p - light.xz;
            vec2 toward = normalize(cameraPosition.xz - light.xz);
            float along = dot(off, toward);
            float across = dot(off, vec2(-toward.y, toward.x)) + chop.x * 1.4;
            float pool = exp(-dot(off, off) / (light.w * light.w * 0.5));
            float streak = exp(-across * across * 2.6) * smoothstep(-0.4, 0.6, along) * exp(-max(along, 0.0) * 0.17);
            shine += warm * (pool * 0.34 + streak * 0.6 * smoothstep(0.32, 0.62, noise(p * vec2(1.6) + time * 0.6)));
          }
          vec2 ahead = p - beam.xy;
          float reach = length(ahead);
          float inBeam = smoothstep(0.84, 0.97, dot(ahead / max(reach, 0.01), beam.zw)) * smoothstep(0.2, 2.0, reach) * exp(-reach * 0.085);
          shine += warm * inBeam * beamGlow * (0.42 + tone * 0.3);
          colour += shine * glow;

          float mist = smoothstep(clear, sight, away);
          float facing = max(dot(-back, direction), 0.0);
          colour = mix(colour, mix(horizon, sun, glare(facing) * risen * (1.0 - night * 0.65)), mist);
          gl_FragColor = vec4(colour, 1.0);
          #include <colorspace_fragment>
        }`,
    })
  );
  water.frustumCulled = false;
  return { water, uniforms };
}
