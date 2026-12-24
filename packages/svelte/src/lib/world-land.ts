/** Rock, sand and grass: the faceted land of an island, and the loose rocks around it. */

import { UNIT } from './world-relief.js';
import { traceContours } from './terrain.js';

export interface Land {
  /** Height above the water, below zero where there is none. In the island's own coordinates. */
  heightAt: (x: number, z: number) => number;
  /** Triangles by what they are covered with. */
  faces: Record<Cover, number[]>;
}
export type Cover = 'sand' | 'rock' | 'grass' | 'top';

/** Ground to make level for something to stand on, or to hollow out. */
export interface Flat {
  x: number;
  z: number;
  level: number;
  radius: number;
  /** How far the ground gives way around it. */
  edge?: number;
  /** How deep its middle lies: a crater, with a rim around it. */
  bowl?: number;
}

/** What makes one kind of island steeper, smoother or barer than another. */
export interface LandShape {
  /** How much higher than usual the ground is that many layers up. */
  lift?: (level: number) => number;
  /** Next to 1 for most islands: how high each layer is. */
  tall?: number;
  /** No building goes higher than this layer. */
  settled?: number;
  /** From 1, cliffs between terraces, to 0, even slopes. With a `lift`, only for the high ground. */
  terrace?: number;
  /** How rough it is, next to 1 for most islands. */
  rough?: number;
  /** Where the land stays under a cover of its own, whatever is next to it: as in its drawing. */
  shelf?: (right: number, front: number) => boolean;
  /** Above this height it is bare, or under snow. Usually only the very top. */
  crest?: number;
}

const CELLS = 64;
/** How high a shelf is: just above the water. */
const SHELF = 0.15;

/**
 * Turns the layers of a contour drawing into land with cliffs between its levels. It keeps the
 * outline of the drawing, so an island is still the one its seed makes everywhere else.
 */
export function shapeLand(
  levelAt: (x: number, z: number) => number,
  span: number,
  step: number,
  flats: Flat[],
  random: () => number,
  { lift, terrace = 1, rough = 1, shelf, crest }: LandShape = {}
): Land {
  const size = span * 1.12;
  const unit = span * UNIT;
  // The last one is where the dock ends, from which there is always a way up.
  const landing = flats.at(-1)!;
  const cell = size / CELLS;
  const count = CELLS + 1;
  const at = (index: number) => index * cell - size / 2;

  let levels = new Float32Array(count * count);
  for (let row = 0; row < count; row += 1) {
    for (let column = 0; column < count; column += 1) {
      levels[row * count + column] = levelAt(at(column), at(row));
    }
  }
  for (let round = 0; round < 2; round += 1) {
    const softer = new Float32Array(levels.length);
    for (let row = 0; row < count; row += 1) {
      for (let column = 0; column < count; column += 1) {
        let [sum, weight] = [0, 0];
        for (let dz = -1; dz <= 1; dz += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const [c, r] = [column + dx, row + dz];
            const share = dx && dz ? 1 : dx || dz ? 2 : 4;
            weight += share;
            if (c >= 0 && r >= 0 && c < count && r < count) sum += levels[r * count + c] * share;
          }
        }
        softer[row * count + column] = sum / weight;
      }
    }
    levels = softer;
  }

  const heights = new Float32Array(count * count);
  const sides = new Float32Array(count * count * 2);
  const flat = (x: number, z: number, height: number) => {
    for (const each of flats) {
      const away = Math.hypot(x - each.x, z - each.z);
      const share = 1 - Math.min(1, Math.max(0, (away - each.radius) / (each.edge ?? 0.9)));
      if (share === 0) continue;
      let to = rise(each.level, step) + (lift?.(each.level) ?? 0);
      if (each.bowl) {
        const out = away / each.radius;
        to += each.bowl * (out < 0.82 ? (out / 0.82) ** 2 * 1.35 - 1 : 0.35);
      }
      height += (to - height) * share * share * (3 - 2 * share);
    }
    return height;
  };
  for (let row = 0; row < count; row += 1) {
    for (let column = 0; column < count; column += 1) {
      const index = row * count + column;
      const level = levels[index];
      const under = Math.floor(level);
      const between = Math.min(1, Math.max(0, (level - under - 0.22) / 0.56));
      const even = lift ? 1 - (1 - terrace) * Math.min(1, Math.max(0, level - 2.4)) : terrace;
      let height =
        level < 0.5
          ? (level - 0.5) * 5
          : (level + (under + between * between * (3 - 2 * between) - level) * even - 0.5) * step;
      if (lift && level > 0.5) height += lift(level);
      // Two levels to a cliff now and then, and nothing quite even.
      height += (random() - 0.5) * (level > 1 ? 0.24 * rough : 0.1);
      const x = at(column);
      const z = at(row);
      heights[index] = flat(x, z, height);
      if (shelf?.(x / unit, z / unit) && Math.hypot(x - landing.x, z - landing.z) > 1.8) {
        heights[index] = Math.min(heights[index], SHELF);
      }
      sides[index * 2] = x + (random() - 0.5) * cell * 0.6;
      sides[index * 2 + 1] = z + (random() - 0.5) * cell * 0.6;
    }
  }

  const heightAt = (x: number, z: number) => {
    const column = (x + size / 2) / cell;
    const row = (z + size / 2) / cell;
    const [c, r] = [Math.floor(column), Math.floor(row)];
    if (c < 0 || r < 0 || c >= CELLS || r >= CELLS) return -2;
    const [u, v] = [column - c, row - r];
    const index = r * count + c;
    const [a, b] = [heights[index], heights[index + 1]];
    const [d, e] = [heights[index + count], heights[index + count + 1]];
    return (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + e * u) * v;
  };

  const bare = crest ?? Math.max(...heights) - step * 0.7;
  const faces: Land['faces'] = { sand: [], rock: [], grass: [], top: [] };
  const add = (...corners: number[]) => {
    const points = corners.map((index) => [sides[index * 2], heights[index], sides[index * 2 + 1]]);
    if (points.every(([, y]) => y < -1)) return;
    const [a, b, c] = points;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const upright = n[1] / (Math.hypot(...n) || 1);
    const middle = (a[1] + b[1] + c[1]) / 3;
    const cover: Cover =
      upright < 0.74 ? 'rock' : middle < step * 0.62 ? 'sand' : middle > bare ? 'top' : 'grass';
    faces[cover].push(...points.flat());
  };
  for (let row = 0; row < CELLS; row += 1) {
    for (let column = 0; column < CELLS; column += 1) {
      const index = row * count + column;
      if ((row + column) % 2) {
        add(index, index + count, index + 1);
        add(index + 1, index + count, index + count + 1);
      } else {
        add(index, index + count, index + count + 1);
        add(index, index + count + 1, index + 1);
      }
    }
  }
  return { heightAt, faces };
}

/**
 * The same land the way a laser cuts it: flat sheets on top of each other, with upright edges. The
 * level ground of `flats` is cut out of the sheets too, so what stands there stands on wood.
 */
export function cutSheets(
  levelAt: (x: number, z: number) => number,
  span: number,
  thick: number,
  flats: Flat[]
) {
  const size = span * 1.1;
  const cells = 72;
  const cell = size / cells;
  const at = (index: number) => index * cell - size / 2;
  let grid = Array.from({ length: cells + 1 }, (_, row) =>
    Array.from({ length: cells + 1 }, (_, column) => levelAt(at(column), at(row)))
  );
  for (let round = 0; round < 2; round += 1) {
    grid = grid.map((line, row) =>
      line.map((_, column) => {
        let sum = 0;
        for (let off = 0; off < 9; off += 1) {
          sum += grid[row + (off % 3) - 1]?.[column + Math.floor(off / 3) - 1] ?? 0;
        }
        return sum / 9;
      })
    );
  }
  grid = grid.map((line, row) =>
    line.map((level, column) => {
      // Open water all round closes every outline.
      if (row === 0 || column === 0 || row === cells || column === cells) return -1;
      for (const each of flats) {
        const away = Math.hypot(at(column) - each.x, at(row) - each.z);
        const share = Math.min(1, Math.max(0, (each.radius + 0.7 - away) / 0.7));
        level += (Math.round(each.level) - level) * share;
      }
      return level;
    })
  );
  const highest = Math.max(1, Math.round(Math.max(...grid.flat())));
  const sheets = Array.from({ length: highest }, (_, sheet) =>
    traceContours(grid, sheet + 0.5).map((loop) => {
      const middle = ([ax, ay]: number[], [bx, by]: number[]) => [(ax + bx) / 2, (ay + by) / 2];
      return loop.map((point, index): [number, number] => {
        const [x, y] = middle(point, loop[(index + 1) % loop.length]);
        return [at(x), at(y)];
      });
    })
  );
  const heightAt = (x: number, z: number) => {
    const [column, row] = [(x + size / 2) / cell, (z + size / 2) / cell];
    const [c, r] = [Math.floor(column), Math.floor(row)];
    if (c < 0 || r < 0 || c >= cells || r >= cells) return -2;
    const [u, v] = [column - c, row - r];
    const level =
      (grid[r][c] * (1 - u) + grid[r][c + 1] * u) * (1 - v) +
      (grid[r + 1][c] * (1 - u) + grid[r + 1][c + 1] * u) * v;
    return level < 0.5 ? (level - 0.5) * 3 : sheetTop(Math.round(level), thick);
  };
  return { sheets, heightAt };
}

/** Height of the top of that many sheets. */
export const sheetTop = (level: number, thick: number) => (Math.round(level) - 0.5) * thick;

/** Height of the ground that many layers up. */
export const rise = (level: number, step: number) => (level - 0.5) * step;

/** A rock with flat sides that stands in the water: broad ones lie, narrow ones stand. */
export function buildRock(THREE: any, random: () => number) {
  const sides = 7;
  const geometry = new THREE.CylinderGeometry(0.42, 1, 1.5, sides, 3);
  const points = geometry.attributes.position;
  // Corners that share a place have to move together, also when one is at 0 and the other at −0.
  const moved = new Map<string, number[]>();
  for (let index = 0; index < points.count; index += 1) {
    const [x, y, z] = [points.getX(index), points.getY(index), points.getZ(index)];
    const key = [x, y, z].map((value) => Math.round(value * 100)).join();
    if (!moved.has(key)) {
      const swell = 0.8 + random() * 0.45;
      const tilt = Math.max(0, y) * 0.5;
      moved.set(key, [x * swell + tilt * 0.3, y + (random() - 0.5) * 0.3 + 0.45, z * swell]);
    }
    points.setXYZ(index, ...(moved.get(key) as [number, number, number]));
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** A pine: tiers of needles on a trunk, as separate geometries for their two materials. */
export function buildPine(THREE: any) {
  const tiers = [
    [0.5, 0.75, 0.62],
    [0.4, 0.7, 1.02],
    [0.27, 0.65, 1.42],
  ].map(([radius, height, y], index) => {
    const tier = new THREE.ConeGeometry(radius, height, 6).toNonIndexed();
    tier.rotateY(index * 0.6);
    tier.translate(index * 0.02, y, 0);
    return tier;
  });
  const needles = new THREE.BufferGeometry();
  const points = tiers.flatMap((tier) => [...tier.attributes.position.array]);
  needles.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  needles.computeVertexNormals();
  for (const tier of tiers) tier.dispose();
  const trunk = new THREE.CylinderGeometry(0.05, 0.08, 0.5, 5);
  trunk.translate(0, 0.2, 0);
  return { needles, trunk };
}
