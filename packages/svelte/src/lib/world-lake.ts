import type { Quality } from './world-quality.js';

/*
 * The lake that all of it lies in: its shore, woods up from there, and two ranges of mountains. It
 * is as large as the islands need, and everything else goes by that size.
 */

/** The water as someone at the helm meets it. */
export interface Waters {
  x: number;
  z: number;
  /** A circle of this size lies within the shore. */
  radius: number;
  /** The shore itself. Without one, the water ends at the circle, with nothing behind it. */
  shore?: Shoreline;
}
export interface Shoreline {
  /** How far it is from a point to the shore; below zero on land. */
  left(x: number, z: number): number;
  /** Height of the land, below zero in the water. */
  heightAt(x: number, z: number): number;
}

/** How far a point is within the water. */
export function leftOf(waters: Waters, x: number, z: number): number {
  return waters.shore?.left(x, z) ?? waters.radius - Math.hypot(x - waters.x, z - waters.z);
}
/** The direction from a point straight away from the nearest shore. */
export function inwardOf(waters: Waters, x: number, z: number): number {
  if (!waters.shore) return Math.atan2(waters.z - z, waters.x - x);
  const { left } = waters.shore;
  return Math.atan2(left(x, z + 1) - left(x, z - 1), left(x + 1, z) - left(x - 1, z));
}

export interface Lake extends Waters {
  shore: Shoreline;
  /** The furthest that the shore gets from the middle. */
  widest: number;
  /** How high the mountains can get. */
  highest: number;
}

/** What the land is covered with, in the order the shape names them. */
export const GROUNDS = ['sand', 'grass', 'wood', 'rock', 'snow'] as const;
type Ground = (typeof GROUNDS)[number];

/** Everything below is for a lake of this radius, and grows with it. */
const USUAL = 250;
/** Heights of the hills, the nearer range and the further one. */
const HILLS = 11;
const NEAR = 58;
const FAR = 104;
/** Woods end at about this height, and snow lies all year from the other. */
const TREES = 27;
const SNOW = 42;
/** Where the camera stands outside the lake, the hills under it are no higher than this. */
const LOW = 2.5;
const SECTORS = 12;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const ease = (from: number, to: number, value: number) => {
  const along = clamp((value - from) / (to - from));
  return along * along * (3 - 2 * along);
};

function hash(x: number, z: number) {
  let mixed = Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1);
  mixed = Math.imul(mixed ^ (mixed >>> 15), 0x85ebca6b);
  return ((mixed ^ (mixed >>> 13)) >>> 0) / 4294967296;
}
/** Value noise, 0–1. */
function noise(x: number, z: number) {
  const [left, top] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [ease(0, 1, x - left), ease(0, 1, z - top)];
  const above = hash(left, top) * (1 - u) + hash(left + 1, top) * u;
  const below = hash(left, top + 1) * (1 - u) + hash(left + 1, top + 1) * u;
  return above * (1 - v) + below * v;
}
/** Noise with sharp crests, 0–1. */
const crest = (x: number, z: number) => 1 - Math.abs(noise(x, z) * 2 - 1);

/** Works out a lake around a point, with open water at least as far as `radius` on every side. */
export function layLake(middle: { x: number; z: number }, radius: number): Lake {
  const scale = radius / USUAL;

  function shoreAt(angle: number) {
    const bays =
      0.5 +
      Math.sin(angle * 2 + 0.7) * 0.22 +
      Math.sin(angle * 3 + 2.1) * 0.18 +
      Math.sin(angle * 5 + 4.4) * 0.1;
    const points = 0.5 + Math.sin(angle * 11 + 1.3) * 0.3 + Math.sin(angle * 19 + 5.2) * 0.2;
    return radius * (1 + bays * 0.16 + points * 0.022);
  }

  function left(x: number, z: number) {
    const [offX, offZ] = [x - middle.x, z - middle.z];
    const away = Math.hypot(offX, offZ);
    // Nowhere near it, which is where nearly everything is.
    if (away < radius * 0.7) return radius - away;
    const angle = Math.atan2(offZ, offX);
    const here = shoreAt(angle);
    const slope = (shoreAt(angle + 0.01) - here) / (0.01 * here);
    return (here - away) / Math.hypot(1, slope);
  }

  /** Mountains stand in the north and east. The low sun of a winter afternoon needs a way in. */
  function tallness(angle: number) {
    return 0.3 + 0.7 * ease(0.15, 0.85, 0.5 + 0.5 * Math.cos(angle + 1.1));
  }

  function heightAt(x: number, z: number) {
    const inland = -left(x, z);
    if (inland < 0) return Math.max(-3, inland * 0.3);
    const beach = Math.min(inland * 0.16, 0.45) + ease(3, 14, inland) * 2.6;
    const deep = inland / scale;
    if (deep < 6) return beach;
    const tall = tallness(Math.atan2(z - middle.z, x - middle.x));
    const [atX, atZ] = [x / scale, z / scale];
    const hills = ease(6, 60, deep) * (0.25 + noise(atX / 34, atZ / 34) * 0.75) * HILLS;
    let high = hills * (0.6 + tall * 0.4);
    if (deep > 30) {
      const ridges =
        crest(atX / 96 + 3.1, atZ / 96) * 0.66 +
        crest(atX / 47, atZ / 47 + 7.7) * 0.24 +
        noise(atX / 27, atZ / 27) * 0.1;
      const near = ease(34, 132, deep) * (1 - 0.6 * ease(140, 200, deep));
      const far = ease(170, 285, deep) * (1 - 0.7 * ease(300, 430, deep));
      const peaks = 0.24 + 0.86 * ridges ** 1.4;
      high += Math.max(near * NEAR, far * FAR) * peaks * tall;
    }
    return beach + high * scale;
  }

  return {
    x: middle.x,
    z: middle.z,
    radius,
    widest: radius * 1.182,
    highest: (HILLS + FAR * 1.1) * scale,
    shore: { left, heightAt },
  };
}

/** Rings of the land by how far they are from the shore. The last ones only close the view. */
const RINGS = [
  -12, -5, -1.6, 0, 1.4, 3, 5.5, 9, 14, 20, 28, 37, 47, 58, 69, 80, 91, 102, 113, 124, 136, 149,
  163, 178, 193, 207, 221, 235, 249, 263, 278, 294, 312, 335, 370, 430, 800,
];
const AROUND: Record<Quality, number> = { low: 192, medium: 300, high: 384 };
const TREES_IN_ALL = 4200;
const SHARE: Record<Quality, number> = { low: 0.22, medium: 0.5, high: 1 };

export interface Shape {
  /** Corners of the triangles, three numbers each, and per triangle its cover and its tone. */
  points: number[][];
  covers: number[][];
  tones: number[][];
  trees: Array<Array<{ x: number; y: number; z: number; size: number }>>;
}

/** The land around the lake as triangles, in sectors, so that what is behind you isn't drawn. */
export function shapeShore(lake: Lake, around: number, random: () => number): Shape {
  const { heightAt, left } = lake.shore;
  const scale = lake.radius / USUAL;
  const corners = RINGS.map((ring, row) => {
    // Close to the shore a step is a step; further up it goes by the size of the lake.
    const out = ring < 20 ? ring : 20 + (ring - 20) * scale;
    const gap = ((RINGS[row + 1] ?? ring) - ring) * scale;
    return Array.from({ length: around }, (_, column) => {
      const loose = row > 4 && row < RINGS.length - 1 ? 0.55 : 0;
      const angle = ((column + (random() - 0.5) * loose) / around) * Math.PI * 2;
      const [outX, outZ] = [Math.cos(angle), Math.sin(angle)];
      let away = lake.radius;
      // The way out along this line, until it is as far from the shore as it should be.
      for (let round = 0; round < 6; round += 1) {
        away += left(lake.x + outX * away, lake.z + outZ * away) + out;
      }
      away += (random() - 0.5) * loose * gap;
      const [x, z] = [lake.x + outX * away, lake.z + outZ * away];
      return [x, heightAt(x, z), z];
    });
  });

  const sectors = () => Array.from({ length: SECTORS }, (): number[] => []);
  const shape: Shape = {
    points: sectors(),
    covers: sectors(),
    tones: sectors(),
    trees: Array.from({ length: SECTORS }, () => []),
  };
  const woods: Array<{ sector: number; x: number; y: number; z: number; size: number }> = [];

  function add(sector: number, a: number[], b: number[], c: number[]) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const size = Math.hypot(...n);
    const upright = n[1] / (size || 1);
    const [x, y, z] = [0, 1, 2].map((axis) => (a[axis] + b[axis] + c[axis]) / 3);
    const uneven = noise(x / 13, z / 13) - 0.5;
    const high = y / scale;
    let cover: Ground = 'grass';
    if (y < 0.75) cover = noise(x / 31, z / 31 + 5) > 0.45 ? 'sand' : 'rock';
    else if (high > SNOW + uneven * 26 && upright > 0.56 + uneven * 0.3) cover = 'snow';
    else if (upright < 0.6 || high > TREES + uneven * 14) cover = 'rock';
    else if (noise(x / 24 + 9, z / 24) + high * 0.02 > 0.42) cover = 'wood';
    shape.points[sector].push(...a, ...b, ...c);
    shape.covers[sector].push(GROUNDS.indexOf(cover));
    shape.tones[sector].push(0.86 + random() * 0.24);

    const inland = -left(x, z) / scale;
    if (inland > 190 || y < 0.9 || (cover !== 'wood' && cover !== 'grass')) return;
    // Thick by the water, where people get close to it, and thinner further up.
    const thick = (cover === 'wood' ? 0.075 : 0.012) * (1 - 0.8 * ease(20, 120, inland));
    for (let left = (size / 2) * thick; left > random(); left -= 1) {
      let [s, t] = [random(), random()];
      if (s + t > 1) [s, t] = [1 - s, 1 - t];
      const [atX, atY, atZ] = [0, 1, 2].map((axis) => a[axis] + u[axis] * s + v[axis] * t);
      const grown = 1.15 + random() * 1.1 + ease(10, 80, inland) * 0.9;
      woods.push({ sector, x: atX, y: atY, z: atZ, size: grown });
    }
  }

  for (let row = 0; row + 1 < RINGS.length; row += 1) {
    for (let column = 0; column < around; column += 1) {
      const next = (column + 1) % around;
      const sector = Math.floor((column / around) * SECTORS);
      const [a, b] = [corners[row][column], corners[row][next]];
      const [c, d] = [corners[row + 1][column], corners[row + 1][next]];
      if ((row + column) % 2) {
        add(sector, a, b, c);
        add(sector, b, d, c);
      } else {
        add(sector, a, b, d);
        add(sector, a, d, c);
      }
    }
  }
  // In any order, so that leaving out the last ones thins the woods evenly.
  for (let at = woods.length - 1; at > 0; at -= 1) {
    const other = Math.floor(random() * (at + 1));
    [woods[at], woods[other]] = [woods[other], woods[at]];
  }
  for (const { sector, ...tree } of woods.slice(0, TREES_IN_ALL)) shape.trees[sector].push(tree);
  return shape;
}

/** A pine for a wood: two tiers down to the ground, a tenth of the work of one on an island. */
function buildFir(THREE: any) {
  const points: number[] = [];
  for (const [radius, from, to, turn] of [
    [0.52, 0, 1.15, 0],
    [0.36, 0.72, 1.8, 0.6],
  ]) {
    for (let side = 0; side < 5; side += 1) {
      const [one, two] = [side, side + 1].map((at) => turn - (at / 5) * Math.PI * 2);
      points.push(Math.cos(one) * radius, from, Math.sin(one) * radius);
      points.push(Math.cos(two) * radius, from, Math.sin(two) * radius);
      points.push(0, to, 0);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export interface ShoreOptions {
  lake: Lake;
  /** Takes its colours from its corners. */
  land: any;
  needles: any;
  quality: Quality;
  random: () => number;
}

/** Draws the land around the lake: one draw for each sector in view, and one for its trees. */
export function createShore(THREE: any, { lake, land, needles, quality, random }: ShoreOptions) {
  /** Which way the camera stands from the middle, and how far the hills on that side are down. */
  const aside = { value: new THREE.Vector3(1, 0, 0) };
  const heart = { value: new THREE.Vector2(lake.x, lake.z) };

  /** Lets the hills lie down that would stand between the camera and the lake. */
  function lower(material: any, instanced: boolean) {
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader: any, renderer: any) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, { aside, heart });
      shader.vertexShader = `
        uniform vec3 aside;
        uniform vec2 heart;
        float lowered(vec3 at) {
          float side = dot(normalize(at.xz - heart), aside.xy);
          return max(at.y - ${LOW.toFixed(1)}, 0.0) * 0.92 * aside.z * smoothstep(0.1, 0.6, side);
        }
        ${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${
          instanced
            ? 'transformed.y -= lowered(instanceMatrix[3].xyz) / length(instanceMatrix[1].xyz);'
            : 'transformed.y -= lowered(transformed);'
        }`
      );
    };
    material.customProgramCacheKey = () => `${key}|lowered|${instanced}`;
  }
  lower(land, false);
  lower(needles, true);

  const shape = shapeShore(lake, AROUND[quality], random);
  const group = new THREE.Group();
  const sectors = shape.points.map((points, index) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(points.length, 3));
    const made = new THREE.Mesh(geometry, land);
    group.add(made);
    return { geometry, covers: shape.covers[index], tones: shape.tones[index] };
  });
  const fir = buildFir(THREE);
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const tone = new THREE.Color();
  const woods = shape.trees.map((trees) => {
    const made = new THREE.InstancedMesh(fir, needles, Math.max(1, trees.length));
    trees.forEach(({ x, y, z, size }, at) => {
      turn.setFromAxisAngle(up, random() * 6);
      matrix.compose(
        new THREE.Vector3(x, y - 0.1, z),
        turn,
        new THREE.Vector3(size, size * (0.95 + random() * 0.45), size)
      );
      made.setMatrixAt(at, matrix);
      made.setColorAt(at, tone.setScalar(0.68 + random() * 0.5));
    });
    made.computeBoundingSphere();
    group.add(made);
    return { made, all: trees.length };
  });
  for (const each of group.children) each.raycast = () => {};

  function setQuality(next: Quality) {
    for (const { made, all } of woods) made.count = Math.round(all * SHARE[next]);
  }
  setQuality(quality);

  /** Colours for each of `GROUNDS`. */
  function paint(colors: any[]) {
    for (const { geometry, covers, tones } of sectors) {
      const { color } = geometry.attributes;
      covers.forEach((cover, at) => {
        const { r, g, b } = tone.copy(colors[cover]).multiplyScalar(tones[at]);
        for (let corner = 0; corner < 3; corner += 1) color.setXYZ(at * 3 + corner, r, g, b);
      });
      color.needsUpdate = true;
    }
  }

  /** Makes way for a camera outside the lake. Someone who flies there sees the hills as they are. */
  function look(eye: { x: number; z: number }, flying: boolean, share: number) {
    const [offX, offZ] = [eye.x - lake.x, eye.z - lake.z];
    const away = Math.hypot(offX, offZ) || 1;
    const wanted = flying ? 0 : ease(lake.radius * 0.7, lake.radius, away);
    aside.value.x = offX / away;
    aside.value.y = offZ / away;
    aside.value.z += (wanted - aside.value.z) * share;
  }
  /** Height of the land as it is drawn, with the hills down that are in the way. */
  function heightAt(x: number, z: number) {
    const height = lake.shore.heightAt(x, z);
    if (height <= LOW) return height;
    const [offX, offZ] = [x - lake.x, z - lake.z];
    const side = (offX * aside.value.x + offZ * aside.value.y) / (Math.hypot(offX, offZ) || 1);
    return height - (height - LOW) * 0.92 * aside.value.z * ease(0.1, 0.6, side);
  }

  return { group, paint, look, heightAt, setQuality };
}
