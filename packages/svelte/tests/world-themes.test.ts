import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createTerrain } from '../src/lib/terrain.js';
import type { WorldPlace } from '../src/lib/types.js';
import { bake, moving, stillParts } from '../src/lib/world-bake.js';
import { cutSheets, sheetTop } from '../src/lib/world-land.js';
import { bedOf, headingAt, pathFinder, PACE, ribbon } from '../src/lib/world-paths.js';
import { readLoops } from '../src/lib/world-relief.js';
import { findSpots } from '../src/lib/world-stage.js';
import { THEMES, TINTS } from '../src/lib/world-themes.js';
import { trailsTo } from '../src/lib/world-trails.js';

const home: Pick<WorldPlace, 'kind' | 'items'>[] = [
  { kind: 'cabin', items: [{ id: 'a', label: 'A', href: '#' }] },
  { kind: 'lookout' },
  { kind: 'post' },
];
const layersOf = (seed: string, span: number) =>
  createTerrain({
    seed,
    levels: 7,
    width: 1000,
    height: 1000,
    detail: 48,
    spread: 0.37,
  }).layers.map((path) => readLoops(path, span));

describe('the themes', () => {
  for (const [name, theme] of Object.entries(THEMES)) {
    it(`${name}: what stands on the island keeps apart`, () => {
      const span = 26 + theme.room;
      for (const seed of ['ann', 'ben', 'cleo']) {
        const { spots } = findSpots(
          layersOf(seed, span),
          [...home, ...theme.sites],
          0,
          span,
          [],
          theme.land?.settled
        );
        expect(spots).toHaveLength(home.length + theme.sites.length);
        for (const [index, spot] of spots.entries()) {
          for (const other of spots.slice(index + 1)) {
            expect(Math.hypot(spot.x - other.x, spot.z - other.z)).toBeGreaterThan(1.8);
          }
        }
      }
    });
  }

  it('has no two people in the same color', () => {
    expect(new Set(Object.values(TINTS)).size).toBe(Object.keys(TINTS).length);
  });
});

describe('paths', () => {
  /** A round hill of 20 across with a pond in it. */
  const levelAt = (x: number, z: number) =>
    Math.hypot(x, z) > 10 || Math.hypot(x - 3, z) < 2 ? 0 : 3 - Math.hypot(x, z) * 0.2;
  const find = pathFinder(levelAt, 24);
  const block = { x: -3, z: 0, radius: 2 };
  const path = find({
    stops: [
      { x: -8, z: 0 },
      { x: 8, z: 0 },
    ],
    blocks: [block],
  });

  it('go from stop to stop around buildings and water', () => {
    expect(path[0]).toMatchObject({ x: -8, z: 0 });
    expect(Math.hypot(path.at(-1)!.x - 8, path.at(-1)!.z)).toBeLessThan(PACE);
    for (const { x, z } of path) {
      expect(levelAt(x, z)).toBeGreaterThan(0);
      expect(Math.hypot(x - block.x, z - block.z)).toBeGreaterThan(block.radius - 0.4);
    }
  });

  it('have even steps without gaps', () => {
    for (let at = 1; at < path.length; at += 1) {
      expect(Math.hypot(path[at].x - path[at - 1].x, path[at].z - path[at - 1].z)).toBeLessThan(
        PACE * 1.01
      );
    }
  });

  it('close into a round', () => {
    const corners = [0, 1, 2, 3, 4, 5].map((at) => ({
      x: Math.cos((at / 6) * Math.PI * 2) * 7,
      z: Math.sin((at / 6) * Math.PI * 2) * 7,
    }));
    const round = find({ stops: [...corners, corners[0]], blocks: [] });
    expect(Math.hypot(round[0].x - round.at(-1)!.x, round[0].z - round.at(-1)!.z)).toBeLessThan(
      PACE
    );
  });

  it('lie on the ground, and nothing of it sticks out', () => {
    const groundAt = (x: number, z: number) => Math.sin(x * 2) * 0.3 + Math.cos(z * 3) * 0.2;
    const bed = bedOf(path, groundAt, 1);
    path.forEach(({ x, z }, at) => {
      const heading = headingAt(path, at);
      for (const side of [-0.5, 0, 0.5]) {
        const under = groundAt(x - Math.sin(heading) * side, z + Math.cos(heading) * side);
        expect(bed[at]).toBeGreaterThanOrEqual(under - 1e-6);
      }
    });
    const { position } = ribbon(THREE, path, bed, { width: 1 }).attributes;
    expect(position.count).toBe((path.length - 1) * 6);
    expect(Array.from(position.array as Float32Array).every(Number.isFinite)).toBe(true);
  });
});

describe('cutSheets', () => {
  it('stands on the sheet that is there', () => {
    const levelAt = (x: number, z: number) => Math.max(0, 4 - Math.hypot(x, z) * 0.4);
    const flat = { x: 0, z: 6, level: 3, radius: 1.5 };
    const { heightAt } = cutSheets(levelAt, 24, 0.7, [flat]);
    expect(heightAt(flat.x, flat.z)).toBeCloseTo(sheetTop(3, 0.7));
    expect(heightAt(20, 20)).toBeLessThan(0);
  });
});

describe('bake', () => {
  const red = new THREE.MeshStandardMaterial({ color: 0xff0000 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x0000ff });
  const other = new THREE.MeshBasicMaterial();
  const box = (material: THREE.Material, x: number) => {
    const made = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    made.position.x = x;
    return made;
  };
  const root = new THREE.Group();
  root.position.set(50, 0, 0);
  const turned = new THREE.Group();
  turned.rotation.y = Math.PI / 2;
  turned.add(box(blue, 4));
  root.add(box(red, 2), turned, box(other, 0), moving(box(red, 9)));
  const parts = stillParts(root, new Set([red, blue]));

  it('takes what stands still in one of the paints', () => {
    expect(parts.map(({ material }) => material)).toEqual([red, blue]);
  });

  it('puts everything where it was, inside the group', () => {
    const { mesh } = bake(THREE, parts, root, other);
    mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox!;
    expect([min.x, max.x].map((value) => Math.round(value * 10) / 10)).toEqual([-0.5, 2.5]);
    expect(Math.round(min.z * 10) / 10).toBe(-4.5);
  });

  it('follows the paints when their colors change', () => {
    const { mesh, recolor } = bake(THREE, parts, root, other);
    recolor();
    const { color } = mesh.geometry.attributes;
    expect([color.getX(0), color.getZ(0)]).toEqual([1, 0]);
    expect([color.getX(36), color.getZ(36)]).toEqual([0, 1]);
    red.color.set(0x00ff00);
    recolor();
    expect([color.getX(0), color.getY(0)]).toEqual([0, 1]);
  });
});

describe('trails', () => {
  const dock = { x: 9, z: 0 };
  const goals = [
    { x: -6, z: 2 },
    { x: 5, z: 1 },
    { x: -5, z: -4 },
  ];

  it('lead from the dock to the nearest place, and branch off from there', () => {
    const [first, ...others] = trailsTo(goals, { dock });
    expect(first.stops).toEqual([dock, goals[1]]);
    expect(others.map(({ off }) => off)).toEqual([['trail-0'], ['trail-0', 'trail-1']]);
  });

  it('leave a road where there is one', () => {
    for (const { stops, off } of trailsTo(goals, { off: ['road'] })) {
      expect(stops).toHaveLength(1);
      expect(off).toContain('road');
    }
  });

  it('start from what is already there, where that is easiest', () => {
    const find = pathFinder((x, z) => (Math.hypot(x, z) > 10 ? 0 : 2), 24);
    const from = Array.from({ length: 13 }, (_, index) => ({ x: index - 6, z: -5 }));
    const path = find({ from, stops: [{ x: 4, z: 5 }], blocks: [] });
    expect(Math.abs(path[0].x - 4)).toBeLessThan(1.5);
    expect(path[0].z).toBeCloseTo(-5, 0);
  });

  it('wind up a steep hill instead of going straight up', () => {
    const cone = (x: number, z: number) => Math.max(0.5, 9 - Math.hypot(x, z));
    const path = pathFinder(
      cone,
      24
    )({
      stops: [
        { x: 8, z: 0 },
        { x: 0, z: 0 },
      ],
      blocks: [],
      steep: 24,
    });
    const long = path
      .slice(1)
      .reduce((sum, { x, z }, index) => sum + Math.hypot(x - path[index].x, z - path[index].z), 0);
    expect(long).toBeGreaterThan(8 * 1.25);
  });
});
