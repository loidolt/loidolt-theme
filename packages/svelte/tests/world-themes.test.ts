import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { WorldPlace } from '../src/lib/types.js';
import { cutFromSheets, partsOf } from '../src/lib/world-finish.js';
import { bake, moving, stillParts } from '../src/lib/world-bake.js';
import { cutSheets, shapeLand, sheetTop } from '../src/lib/world-land.js';
import { bedOf, headingAt, pathFinder, PACE, ribbon } from '../src/lib/world-paths.js';
import {
  frameOf,
  landOf,
  lean,
  placed,
  RELIEFS,
  seatPlaces,
  UNIT,
} from '../src/lib/world-relief.js';
import { findSpots } from '../src/lib/world-stage.js';
import { THEMES, TINTS } from '../src/lib/world-themes.js';
import { trailsTo } from '../src/lib/world-trails.js';

const KINDS = [
  'cabin',
  'workshop',
  'post',
  'hangar',
  'station',
  'garage',
  'observatory',
  'lookout',
] as const satisfies WorldPlace['kind'][];
const SPAN = 34;

/** Where everything stands on an island of that theme with so many buildings. */
function settle(name: keyof typeof THEMES, count: number, seed = 'ann', dockAngle = Math.PI * 0.8) {
  const [theme, relief] = [THEMES[name], RELIEFS[name]];
  const frame = frameOf(SPAN, dockAngle);
  const levelAt = landOf(relief, seed, frame, dockAngle);
  const dock = { x: Math.cos(dockAngle) * 12, z: Math.sin(dockAngle) * 12 };
  const sites = theme.sites.map(({ at, radius, firm }) => ({
    radius,
    firm,
    near: placed(at, frame),
  }));
  const buildings = KINDS.slice(0, count).map((kind) => ({ kind, radius: 1.7 }));
  const seats = seatPlaces(
    relief,
    buildings,
    sites.map(({ near, radius }) => ({ ...near, radius })),
    frame,
    dock,
    levelAt
  );
  const wishes = [...buildings.map((each, at) => ({ ...each, near: seats[at] })), ...sites];
  const { spots } = findSpots(levelAt, wishes, 0, SPAN, [], theme.land?.settled);
  return { levelAt, wishes, spots };
}

describe('the themes', () => {
  for (const name of Object.keys(THEMES) as Array<keyof typeof THEMES>) {
    it(`${name}: what stands on the island keeps apart, on land`, () => {
      for (const seed of ['ann', 'ben', 'cleo']) {
        const { levelAt, wishes, spots } = settle(name, 4, seed);
        expect(spots).toHaveLength(wishes.length);
        for (const [index, spot] of spots.entries()) {
          expect(levelAt(spot.x, spot.z)).toBeGreaterThan(0);
          for (const other of spots.slice(index + 1)) {
            expect(Math.hypot(spot.x - other.x, spot.z - other.z)).toBeGreaterThan(1.8);
          }
        }
      }
    });

    it(`${name}: is in balance, however many buildings it has`, () => {
      for (let count = 2; count <= 8; count += 1) {
        for (const dockAngle of [Math.PI * 0.8, Math.PI * 0.2, Math.PI / 2]) {
          const { wishes, spots } = settle(name, count, 'ann', dockAngle);
          const loads = spots.map((spot, at) => ({ ...spot, radius: wishes[at].radius }));
          expect(lean(loads) / (SPAN * UNIT), `${count} buildings`).toBeLessThan(0.25);
        }
      }
    });

    it(`${name}: every road and trail is joined to the dock`, () => {
      const dock = { x: -12, z: 5 };
      const doors = [0, 1, 2].map((at) => ({ x: at * 3, z: 1 }));
      const routes =
        THEMES[name].routes?.({
          dock,
          doors,
          site: () => ({ x: 1, z: 1 }),
          at: ([x, z]) => ({ x, z }),
          front: () => ({ x: 2, z: 2 }),
          round: (_, points) => Array.from({ length: points }, (_, at) => ({ x: at, z: 0 })),
        }) ?? [];
      const joined = new Set(
        routes.filter(({ stops }) => stops.includes(dock)).map(({ id }) => id)
      );
      expect(joined.size).toBeGreaterThan(0);
      for (let round = 0; round < routes.length; round += 1) {
        for (const { id, off = [] } of routes) {
          if (joined.has(id)) off.forEach((other) => joined.add(other));
          else if (off.some((other) => joined.has(other))) joined.add(id);
        }
      }
      expect(routes.map(({ id }) => id).filter((id) => !joined.has(id))).toEqual([]);
      for (const [index, { off = [] }] of routes.entries()) {
        const before = routes.slice(0, index).map(({ id }) => id);
        expect(before).toEqual(expect.arrayContaining(off));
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

describe('things cut from sheets', () => {
  it('are as large as before, and carry where they were cut', () => {
    const ball = new THREE.SphereGeometry(1, 12, 8);
    const cut = cutFromSheets(THREE, ball);
    cut.computeBoundingBox();
    const { min, max } = cut.boundingBox;
    expect(max.y - min.y).toBeCloseTo(2, 0);
    expect(max.x - min.x).toBeGreaterThan(1.7);
    expect(cut.attributes.cut.count).toBe(cut.attributes.position.count);
  });
});

describe("an island's own models", () => {
  it('are found by name, at the size of the world', () => {
    const model = new THREE.Group();
    const car = new THREE.Mesh(new THREE.BoxGeometry(40, 20, 20), new THREE.MeshBasicMaterial());
    const { count } = car.geometry.attributes.position;
    const colors = new Float32Array(count * 3).fill(0.5);
    car.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    car.name = 'car';
    model.add(car);
    const parts = partsOf(THREE, model, 0.025);
    expect([...parts.keys()]).toEqual(['car']);
    parts.get('car').computeBoundingBox();
    const { min, max } = parts.get('car').boundingBox;
    expect([min.x, max.x, min.y].map((value) => Math.round(value * 100) / 100)).toEqual([
      -0.5, 0.5, 0,
    ]);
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

describe('land with a shelf', () => {
  it('stays low there, whatever is built next to it, but for the way up from the dock', () => {
    const flats = [
      { x: 8, z: 0, level: 3, radius: 3 },
      { x: -10, z: 0, level: 1, radius: 1 },
    ];
    const shape = (shelf?: (right: number) => boolean) =>
      shapeLand(
        () => 2,
        30,
        0.6,
        flats,
        () => 0.5,
        { rough: 0, shelf }
      ).heightAt(10, 0);
    expect(shape()).toBeGreaterThan(1);
    expect(shape((right) => right > 0.75)).toBeLessThan(0.2);
    const { heightAt } = shapeLand(
      () => 2,
      30,
      0.6,
      flats,
      () => 0.5,
      { shelf: () => true }
    );
    expect(heightAt(-10, 0)).toBeGreaterThan(0.2);
  });
});
