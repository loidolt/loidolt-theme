/** What grows and changes with the year: aspens, wildflowers, falling leaves and snowy peaks. */

import type { Quality } from './world-quality.js';
import { tintLeaves, type Season } from './world-seasons.js';
import { WIND, type WorldWind } from './world-wind.js';

export interface Root {
  x: number;
  y: number;
  z: number;
  /** Next to 1 for most trees. */
  size: number;
  /** 0 to 1, its own for each. */
  own: number;
}

/** Aspens spread from their roots, so they stand together. Whether a grove of them is here. */
export function inGrove(x: number, z: number): boolean {
  const wide = Math.sin(x * 0.31 + 1.7) * Math.cos(z * 0.27 - 0.6);
  const small = Math.sin(x * 0.83 - z * 0.61 + 2.2);
  return wide * 0.7 + small * 0.4 > 0.22;
}

/** White stems with a few bare branches, as they stand in winter. */
function buildStem(THREE: any) {
  const points: number[] = [];
  const limb = (from: number[], to: number[], wide: number, thin: number) => {
    const along = to.map((value, axis) => value - from[axis]);
    const flat = Math.hypot(along[0], along[2]);
    const aside = flat > 0.01 ? [-along[2] / flat, 0, along[0] / flat] : [1, 0, 0];
    const length = Math.hypot(...along);
    const back = [
      (along[1] * aside[2] - along[2] * aside[1]) / length,
      (along[2] * aside[0] - along[0] * aside[2]) / length,
      (along[0] * aside[1] - along[1] * aside[0]) / length,
    ];
    const corner = (at: number[], turn: number, out: number) =>
      at.map(
        (value, axis) => value + (aside[axis] * Math.cos(turn) + back[axis] * Math.sin(turn)) * out
      );
    for (let side = 0; side < 4; side += 1) {
      const [one, two] = [side, side + 1].map((each) => (each / 4) * Math.PI * 2);
      const [a, b, c, d] = [
        corner(from, one, wide),
        corner(from, two, wide),
        corner(to, one, thin),
        corner(to, two, thin),
      ];
      points.push(...a, ...b, ...c, ...b, ...d, ...c);
    }
  };
  limb([0, -0.1, 0], [0.03, 1.75, 0.02], 0.05, 0.012);
  for (const [height, turn, reach] of [
    [0.75, 0.4, 0.34],
    [0.92, 2.5, 0.36],
    [1.08, 4.5, 0.32],
    [1.25, 1.3, 0.26],
    [1.4, 3.6, 0.2],
  ]) {
    const [x, z] = [Math.cos(turn) * reach, Math.sin(turn) * reach];
    limb([0.02, height, 0.01], [x, height + reach * 1.15, z], 0.02, 0.006);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A crown of three loose clumps. */
function buildCrown(THREE: any) {
  const points: number[] = [];
  for (const [x, y, z, wide, tall] of [
    [0.05, 1.02, 0.08, 0.4, 0.4],
    [-0.12, 1.32, -0.08, 0.36, 0.42],
    [0.06, 1.66, 0.02, 0.26, 0.36],
  ]) {
    const clump = new THREE.IcosahedronGeometry(1, 0);
    clump.scale(wide, tall, wide);
    clump.rotateY(x * 20);
    clump.translate(x, y, z);
    points.push(...clump.attributes.position.array);
    clump.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Lets an instanced thing shrink into a point of its own, some of them sooner than others. */
function shrink(material: any, amount: { value: number }, middle: number) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: any, renderer: any) => {
    before.call(material, shader, renderer);
    shader.uniforms.grownBy = amount;
    shader.vertexShader = `uniform float grownBy;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        float first = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9, 78.2))) * 437.5) * 0.45;
        float grown = smoothstep(first, first + 0.55, grownBy);
        transformed = mix(vec3(0.0, ${middle.toFixed(2)}, 0.0), transformed, grown);
      }`
    );
  };
  material.customProgramCacheKey = () => `${key}|shrink|${middle}`;
  return material;
}

export interface GrowthOptions {
  wind: WorldWind;
  /** What the world's trees are made of: gives a new material each time, for the crowns to sway. */
  leaves: any;
  stems: any;
  petals: any;
  aspens: Root[];
  flowers: Root[];
  time: { value: number };
  fog: { near: number; far: number };
  quality: Quality;
}

/** Colours of the wildflowers here: columbine, paintbrush, sunflower and yarrow. */
const PETALS = [0x7f86c0, 0xb95a3c, 0xd6ab3a, 0xe9e2d0];
const LEAVES_EACH = 4;

export function createGrowth(
  THREE: any,
  { wind, leaves, stems, petals, aspens, flowers, time, fog, quality }: GrowthOptions
) {
  const group = new THREE.Group();
  const leaf = { value: 1 };
  const bloom = { value: 1 };
  shrink(leaves, leaf, 1.3);
  shrink(petals, bloom, 0);

  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const lean = new THREE.Euler();
  const tone = new THREE.Color();
  const scale = new THREE.Vector3();
  const spread = (geometry: any, material: any, roots: Root[], tall: (own: number) => number) => {
    const made = new THREE.InstancedMesh(geometry, material, Math.max(1, roots.length));
    roots.forEach(({ x, y, z, size, own }, index) => {
      turn.setFromEuler(lean.set((own - 0.5) * 0.12, own * 40, 0));
      matrix.compose(spotOf(x, y, z), turn, scale.set(size, size * tall(own), size));
      made.setMatrixAt(index, matrix);
    });
    made.count = roots.length;
    made.computeBoundingSphere();
    made.raycast = () => {};
    group.add(made);
    return made;
  };
  const spot = new THREE.Vector3();
  const spotOf = (x: number, y: number, z: number) => spot.set(x, y, z);

  const taller = (own: number) => 1 + ((own * 7) % 1) * 0.35;
  const stem = spread(buildStem(THREE), stems, aspens, taller);
  const crown = spread(buildCrown(THREE), leaves, aspens, taller);
  // No two of them turn at quite the same time.
  aspens.forEach(({ own }, index) => {
    const light = 0.78 + ((own * 13) % 1) * 0.36;
    crown.setColorAt(index, tone.setRGB(light, light * (0.88 + ((own * 29) % 1) * 0.16), light));
  });
  stem.castShadow = crown.castShadow = crown.receiveShadow = true;

  const petal = new THREE.OctahedronGeometry(1, 0).toNonIndexed();
  petal.scale(0.055, 0.04, 0.055);
  petal.translate(0, 0.13, 0);
  const meadow = spread(petal, petals, flowers, () => 1);
  flowers.forEach(({ own }, index) =>
    meadow.setColorAt(index, tone.setHex(PETALS[Math.floor(own * 97) % PETALS.length]))
  );

  // Leaves on their way down, round and round.
  const falling = {
    ...wind.uniforms,
    time,
    tint: { value: new THREE.Color() },
    much: { value: 0 },
    tall: { value: 1 },
    sight: { value: new THREE.Vector2(1, 2) },
  };
  const starts = aspens.flatMap(({ x, y, z, size, own }) =>
    Array.from({ length: LEAVES_EACH }, (_, index) => {
      const angle = own * 50 + index * 2.4;
      return [x + Math.cos(angle) * 0.35 * size, y, z + Math.sin(angle) * 0.35 * size];
    })
  );
  const drifting = new THREE.BufferGeometry();
  drifting.setAttribute('position', new THREE.Float32BufferAttribute(starts.flat(), 3));
  drifting.setAttribute(
    'own',
    new THREE.Float32BufferAttribute(
      starts.map((_, index) => (index * 0.618) % 1),
      1
    )
  );
  const shed = new THREE.Points(
    drifting,
    new THREE.ShaderMaterial({
      uniforms: falling,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float own;
        uniform float time, tall, much;
        uniform vec2 sight;
        varying float shown, shine;
        ${WIND}
        void main() {
          float along = time / (5.0 + own * 4.0) + own * 7.0;
          float age = fract(along);
          // Only some of them at a time, and another one each round.
          float luck = fract(sin(floor(along) * 12.9 + own * 78.2) * 437.5);
          float air = windFlow.z + windFlow.w * gustAt(position.xz) * 0.6;
          vec3 at = position;
          at.y += 1.5 * (1.0 - age) + 0.04;
          at.xz += windFlow.xy * air / (air + 9.0) * 4.0 * age * age;
          at.xz += vec2(sin(time * 1.7 + own * 40.0), cos(time * 1.3 + own * 70.0)) * 0.14 * age;
          vec4 seen = viewMatrix * vec4(at, 1.0);
          gl_Position = projectionMatrix * seen;
          gl_PointSize = max(1.0, 0.085 * projectionMatrix[1][1] * tall * 0.5 / gl_Position.w);
          shown = step(luck, much) * smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(0.93, 1.0, age))
            * (1.0 - smoothstep(sight.x, sight.y, -seen.z));
          shine = 0.8 + 0.3 * sin(time * 3.0 + own * 90.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 tint;
        varying float shown, shine;
        void main() {
          vec2 off = abs(gl_PointCoord - 0.5);
          if (off.x + off.y > 0.5 || shown < 0.02) discard;
          gl_FragColor = vec4(tint * shine, shown);
          #include <colorspace_fragment>
        }`,
    })
  );
  shed.frustumCulled = false;
  shed.raycast = () => {};
  group.add(shed);

  let share = 1;
  let calm = false;
  let shedding = 0;
  function show() {
    shed.visible = !calm && shedding > 0.02 && aspens.length > 0;
    crown.visible = leaf.value > 0.01;
    crown.castShadow = leaf.value > 0.4;
    meadow.visible = bloom.value > 0.02;
    meadow.count = Math.round(flowers.length * share);
  }
  function setQuality(next: Quality) {
    share = { low: 0.4, medium: 0.7, high: 1 }[next];
    show();
  }
  setQuality(quality);

  return {
    group,
    setQuality,
    /** Leaves only come down where things may move. */
    setCalm(next: boolean) {
      calm = next;
      show();
    },
    /** Takes on a day of the year. */
    grow(season: Season) {
      leaf.value = season.leaf;
      bloom.value = season.bloom;
      shedding = falling.much.value = season.falling;
      tintLeaves(leaves.color, season);
      falling.tint.value.copy(leaves.color);
      show();
    },
    /** Takes on the light there is, and the size of the picture. */
    update(light: { air: any; lamps: number }, pixels: number) {
      if (!shed.visible) return;
      falling.tint.value.copy(leaves.color).multiply(light.air).multiplyScalar(1.5);
      falling.tall.value = pixels;
      falling.sight.value.set(fog.near, fog.far);
    },
  };
}

/** Snow on the heights, however little there is by the water. For land in the sky's air. */
export function frost(material: any, from: { value: number }) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: any, renderer: any) => {
    before.call(material, shader, renderer);
    shader.uniforms.frostFrom = from;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float frostFrom;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          float high = inAir.y + (noise(inAir.xz * 0.055) - 0.5) * 16.0;
          // The first of it is thin, and rock that is too steep keeps none.
          float white = smoothstep(frostFrom - 3.0, frostFrom + 12.0, high)
            * smoothstep(0.42, 0.74, facesUp + (high - frostFrom) * 0.004);
          diffuseColor.rgb = mix(diffuseColor.rgb, snowWhite, white * 0.92);
        }`
      );
  };
  material.customProgramCacheKey = () => `${key}|frost`;
  return material;
}
