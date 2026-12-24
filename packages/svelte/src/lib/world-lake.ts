import type { Quality } from './world-quality.js';
import {
  distances,
  ease,
  fieldOf,
  noise,
  planLake,
  survey,
  tidy,
  wetness,
  type Cove,
  type Settled,
} from './world-shoreline.js';

/*
 * The lake that all of it lies in: its shore, woods up from there, and two ranges of mountains.
 * world-shoreline.ts draws its outline around the islands, and everything else goes by that.
 */

/** The water as someone at the helm meets it. */
export interface Waters {
  x: number;
  z: number;
  /** The size of a round lake with as much water. */
  radius: number;
  /** The shore itself. Without one, the water ends at the circle, with nothing behind it. */
  shore?: Shoreline;
}
export interface Shoreline {
  /** How far it is from a point to the shore; below zero on land. */
  left(x: number, z: number): number;
  /**
   * How far it is to the end of the air, which passes over what is narrow: over wooded islands and
   * headlands, and past the mouths of arms that leave no room for a turn.
   */
  above(x: number, z: number): number;
  /** Height of the land, below zero in the water. */
  heightAt(x: number, z: number): number;
  /** The furthest that the shore gets from the middle. */
  widest: number;
}

/** How far a point is within the water. */
export function leftOf(waters: Waters, x: number, z: number): number {
  return waters.shore?.left(x, z) ?? waters.radius - Math.hypot(x - waters.x, z - waters.z);
}
/** The same for someone in the air. */
export function airOf(waters: Waters, x: number, z: number): number {
  return waters.shore?.above(x, z) ?? leftOf(waters, x, z);
}
/** The direction from a point straight away from the nearest shore. */
export function inwardOf(waters: Waters, x: number, z: number): number {
  if (!waters.shore) return Math.atan2(waters.z - z, waters.x - x);
  const { left } = waters.shore;
  return Math.atan2(left(x, z + 1.5) - left(x, z - 1.5), left(x + 1.5, z) - left(x - 1.5, z));
}
/** The direction to where there is most room: out of an arm rather than across it. */
export function roomwardOf(waters: Waters, x: number, z: number, flying: boolean): number {
  if (!waters.shore) return inwardOf(waters, x, z);
  const far = flying ? waters.shore.above : waters.shore.left;
  const parts = 20;
  let [most, best] = [-Infinity, 0];
  for (let part = 0; part < parts; part += 1) {
    const turn = (part / parts) * Math.PI * 2;
    const room = far(x + Math.cos(turn) * 60, z + Math.sin(turn) * 60);
    if (room > most) [most, best] = [room, turn];
  }
  return best;
}

export interface Lake extends Waters {
  shore: Shoreline;
  /** What there is to find along the shore. */
  coves: Cove[];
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

/** Noise with sharp crests, 0–1. */
const crest = (x: number, z: number) => 1 - Math.abs(noise(x, z) * 2 - 1);

/** Units between the points at which the shore is worked out, and those for the air. */
const FINE = 2.5;
const COARSE = 6;
/** Land no wider than twice this can be flown over, and water no wider is not flown into. */
const HOP = 46;
const TURN = 36;

/** Works out a lake around the islands. */
export function layLake(islands: Settled[], random: () => number): Lake {
  const plan = planLake(islands, random);
  const { middle } = plan;
  const size = (plan.reach + 40) * 2;
  const square = (gap: number) => ({ ...middle, size, cells: Math.ceil(size / gap) + 1 });

  const fine = square(FINE);
  const lefts = distances(
    tidy(
      survey(fine, (x, z) => wetness(plan, x, z)),
      fine.cells,
      60
    ),
    fine.cells,
    size / (fine.cells - 1)
  );
  const left = fieldOf(fine, lefts).at;

  let water = 0;
  let widest = 0;
  lefts.forEach((each, at) => {
    if (each <= 0) return;
    water += 1;
    const half = (fine.cells - 1) / 2;
    const [row, column] = [Math.floor(at / fine.cells), at % fine.cells];
    widest = Math.max(widest, Math.hypot(row - half, column - half));
  });
  const cell = size / (fine.cells - 1);
  const radius = Math.sqrt((water * cell * cell) / Math.PI);
  widest = (widest + 1) * cell;
  const scale = radius / USUAL;

  // Grown until what is narrow has closed, shrunk past where it was, and grown back to it.
  const coarse = square(COARSE);
  let airs: Float32Array = survey(coarse, left);
  for (const more of [HOP, -HOP - TURN, TURN]) {
    airs = distances(
      airs.map((each) => each + more),
      coarse.cells,
      size / (coarse.cells - 1)
    );
  }
  const above = fieldOf(coarse, airs).at;

  /** Mountains stand in the north and east. The low sun of a winter afternoon needs a way in. */
  function tallness(angle: number) {
    return 0.3 + 0.7 * ease(0.15, 0.85, 0.5 + 0.5 * Math.cos(angle + 1.1));
  }

  function heightAt(x: number, z: number) {
    const inland = -left(x, z);
    if (inland < 0) return Math.max(-3, inland * 0.3);
    const beach =
      Math.min(inland * 0.16, 0.45) +
      ease(3, 14, inland) * 2.6 +
      ease(7, 28, inland) * noise(x / 21 + 6, z / 21) * 2;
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
    coves: plan.coves,
    highest: (HILLS + FAR * 1.1) * scale,
    shore: { left, above, heightAt, widest },
  };
}

/** The land is drawn in squares: this wide at the shore, and wider the further they are from it. */
const NEAREST: Record<Quality, number> = { low: 6, medium: 4, high: 3 };
/** How much wider they may be for each unit from the shore. */
const COARSER: Record<Quality, number> = { low: 0.4, medium: 0.3, high: 0.25 };
/** How far beyond the shore there is land, for a lake of the usual size. */
const BEHIND = 620;
/** No land is drawn this deep under water. */
const DEEP = 9;
const TREES_IN_ALL = 6400;
const SHARE: Record<Quality, number> = { low: 0.22, medium: 0.5, high: 1 };

export interface Shape {
  /** Corners of the triangles, three numbers each, and per triangle its cover and its tone. */
  points: number[][];
  covers: number[][];
  tones: number[][];
  trees: Array<Array<{ x: number; y: number; z: number; size: number }>>;
}

/** The land around the lake as triangles, in sectors, so that what is behind you isn't drawn. */
export function shapeShore(lake: Lake, quality: Quality, random: () => number): Shape {
  const { above, heightAt, left } = lake.shore;
  const scale = lake.radius / USUAL;
  const [unit, coarser] = [NEAREST[quality], COARSER[quality]];
  const beyond = lake.shore.widest + BEHIND * scale;
  /** Squares of two to the power of this many units lie next to each other to cover it all. */
  const most = 2 ** Math.ceil(Math.log2(56 / unit));
  const half = Math.ceil(beyond / unit / most) * most;

  // Each square that is too coarse for how close it is to the shore is cut in four.
  const squares: Array<{ column: number; row: number; wide: number }> = [];
  /** The corners of all of them, by column and row, with the size of the smallest square there. */
  const used = new Map<number, number>();
  const key = (column: number, row: number) => (row + half) * (2 * half + 1) + column + half;
  function cut(column: number, row: number, wide: number) {
    const x = lake.x + (column + wide / 2) * unit;
    const z = lake.z + (row + wide / 2) * unit;
    const off = left(x, z);
    const across = wide * unit * 0.71;
    if (off - across > DEEP || Math.hypot(x - lake.x, z - lake.z) - across > beyond) return;
    if (wide > 1 && wide * unit > Math.max(unit, (Math.abs(off) - across) * coarser)) {
      const next = wide / 2;
      for (const down of [0, next]) {
        for (const over of [0, next]) cut(column + over, row + down, next);
      }
      return;
    }
    squares.push({ column, row, wide });
    for (const [c, r] of [
      [column, row],
      [column + wide, row],
      [column, row + wide],
      [column + wide, row + wide],
    ]) {
      used.set(key(c, r), Math.min(wide, used.get(key(c, r)) ?? wide));
    }
  }
  for (let row = -half; row < half; row += most) {
    for (let column = -half; column < half; column += most) cut(column, row, most);
  }

  /** A corner, a little off the grid, and right on the waterline if it is next to that. */
  const corners = new Map<number, number[]>();
  function corner(column: number, row: number) {
    const id = key(column, row);
    const loose = 0.4 * (used.get(id) ?? 1);
    const known = corners.get(id);
    if (known) return known;
    let x = lake.x + (column + (random() - 0.5) * loose) * unit;
    let z = lake.z + (row + (random() - 0.5) * loose) * unit;
    const off = left(x, z);
    if (Math.abs(off) < unit * 0.36) {
      const inward = inwardOf(lake, x, z);
      x -= Math.cos(inward) * off;
      z -= Math.sin(inward) * off;
    }
    const made = [x, heightAt(x, z), z];
    corners.set(id, made);
    return made;
  }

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
    // Islands and the tips of headlands are all wood, which hides what lies behind them.
    const wooded = above(x, z) > 0;
    let cover: Ground = 'grass';
    if (y < 0.75) cover = noise(x / 31, z / 31 + 5) > 0.45 ? 'sand' : 'rock';
    else if (high > SNOW + uneven * 26 && upright > 0.56 + uneven * 0.3) cover = 'snow';
    else if (upright < 0.6 || high > TREES + uneven * 14) cover = 'rock';
    else if (noise(x / 24 + 9, z / 24) + high * 0.02 > (wooded ? 0.12 : 0.36)) cover = 'wood';
    shape.points[sector].push(...a, ...b, ...c);
    shape.covers[sector].push(GROUNDS.indexOf(cover));
    shape.tones[sector].push(0.86 + random() * 0.24);

    const inland = -left(x, z) / scale;
    if (inland > 190 || y < 0.9 || (cover !== 'wood' && cover !== 'grass')) return;
    // Thick by the water, where people get close to it, and thinner further up.
    const thick =
      (cover === 'wood' ? (wooded ? 0.15 : 0.085) : 0.016) * (1 - 0.92 * ease(16, 80, inland));
    for (let left = (size / 2) * thick; left > random(); left -= 1) {
      let [s, t] = [random(), random()];
      if (s + t > 1) [s, t] = [1 - s, 1 - t];
      const [atX, atY, atZ] = [0, 1, 2].map((axis) => a[axis] + u[axis] * s + v[axis] * t);
      const grown = 1.15 + random() * 1.1 + ease(10, 80, inland) * 0.9;
      woods.push({ sector, x: atX, y: atY, z: atZ, size: grown });
    }
  }

  for (const { column, row, wide } of squares) {
    // Round the edge, with the corners of smaller neighbours, so that no gaps are left.
    const edge: number[][] = [];
    const walk = (c: number, r: number, stepC: number, stepR: number) => {
      for (let at = 0; at < wide; at += 1) {
        const [atC, atR] = [c + stepC * at, r + stepR * at];
        if (at === 0 || used.has(key(atC, atR))) edge.push(corner(atC, atR));
      }
    };
    walk(column, row, 0, 1);
    walk(column, row + wide, 1, 0);
    walk(column + wide, row + wide, 0, -1);
    walk(column + wide, row, -1, 0);
    const [x, z] = [column + wide / 2, row + wide / 2].map((at) => at * unit);
    const angle = Math.atan2(z, x) / Math.PI / 2;
    const sector = Math.floor((angle + 1) * SECTORS) % SECTORS;
    if (edge.length === 4) {
      const [a, b, c, d] = edge;
      // One way or the other, unless that would fold it over.
      const folds = (one: number[], two: number[], three: number[]) =>
        (two[2] - one[2]) * (three[0] - one[0]) - (two[0] - one[0]) * (three[2] - one[2]) < 0;
      const first = folds(a, b, d) || folds(b, c, d) || random() < 0.5;
      if (first && !folds(a, b, c) && !folds(a, c, d)) {
        add(sector, a, b, c);
        add(sector, a, c, d);
      } else {
        add(sector, a, b, d);
        add(sector, b, c, d);
      }
      continue;
    }
    const heart = [lake.x + x, heightAt(lake.x + x, lake.z + z), lake.z + z];
    edge.forEach((one, at) => add(sector, heart, one, edge[(at + 1) % edge.length]));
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

  const shape = shapeShore(lake, quality, random);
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
