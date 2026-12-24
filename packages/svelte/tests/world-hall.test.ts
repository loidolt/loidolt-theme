import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { WorldArea, WorldItem, WorldPlace } from '../src/lib/types.js';
import {
  areaAt,
  BAY,
  CELL,
  fitHall,
  HEIGHT,
  planHall,
  ROWS,
  spotAt,
} from '../src/lib/world-hall-plan.js';
import { buildHall } from '../src/lib/world-hall-room.js';
import type { PlaceKit } from '../src/lib/world-places.js';
import { clashes } from './same-plane.js';

const areas: WorldArea[] = [
  { id: 'now', label: 'In progress', look: 'bench' },
  { id: 'later', label: 'On hold', look: 'rack' },
  { id: 'never', label: 'Never', look: 'rack' },
  { id: 'done', label: 'Finished', look: 'display' },
  { id: 'old', label: 'Archive', look: 'archive' },
];
const itemsIn = (counts: Record<string, number>): WorldItem[] =>
  Object.entries(counts).flatMap(([area, count]) =>
    Array.from({ length: count }, (_, at) => ({
      id: `${area}-${at}`,
      label: `${area} ${at}`,
      href: '#',
      area,
      size: 0.05 + ((at * 7) % 11) / 5,
    }))
  );

describe('planHall', () => {
  const items = itemsIn({ now: 37, later: 71, done: 41, old: 8 });
  const plan = planHall(items, areas);

  it('gives each of many things its own spot', () => {
    expect(new Set(plan.spots.map(({ index }) => index)).size).toBe(items.length);
    for (const [at, { x, y }] of plan.spots.entries()) {
      for (const other of plan.spots.slice(at + 1)) {
        const apart = Math.abs(x - other.x) >= CELL - 1e-6 || Math.abs(y - other.y) > 0.9;
        expect(apart).toBe(true);
      }
    }
  });

  it('keeps areas together, in order, and leaves out empty ones', () => {
    expect(plan.areas.map(({ id, count }) => [id, count])).toEqual([
      ['now', 37],
      ['later', 71],
      ['done', 41],
      ['old', 8],
    ]);
    for (const { index, area, x } of plan.spots) {
      const { id, from, to } = plan.areas[area];
      expect(items[index].area).toBe(id);
      expect(x).toBeGreaterThan(from);
      expect(x).toBeLessThan(to);
    }
    for (const [at, area] of plan.areas.slice(1).entries()) {
      expect(area.from).toBeGreaterThan(plan.areas[at].to);
    }
    expect(plan.end).toBe(plan.areas.at(-1)!.to);
  });

  it('puts the largest things of a bay at the bottom', () => {
    for (const bay of plan.bays.keys()) {
      const inside = plan.spots.filter((spot) => spot.bay === bay);
      const sizeAt = (row: number) =>
        inside.filter(({ y }) => y === ROWS[row]).map(({ index }) => items[index].size!);
      expect(Math.min(...sizeAt(2))).toBeGreaterThanOrEqual(Math.max(0, ...sizeAt(0)));
    }
  });

  it('puts what has no area it knows in the first one', () => {
    const lost = planHall([{ area: 'nowhere' }, {}], areas);
    expect(lost.areas).toMatchObject([{ id: 'now', count: 2 }]);
  });

  it('has nothing to show for nothing', () => {
    expect(planHall([], areas)).toMatchObject({ spots: [], bays: [], areas: [], end: 0 });
  });

  it('knows what is where', () => {
    for (const [at, { x, y, area }] of plan.spots.entries()) {
      expect(spotAt(plan, x, y + 0.3)).toBe(at);
      expect(areaAt(plan, x)).toBe(area);
    }
    expect(spotAt(plan, -2, 1)).toBe(-1);
    expect(areaAt(plan, -2)).toBe(0);
  });
});

describe('fitHall', () => {
  it('shows a whole bay on a phone, and all rows everywhere', () => {
    for (const room of [
      { width: 390, height: 520 },
      { width: 320, height: 400 },
      { width: 844, height: 300 },
      { width: 2000, height: 1000 },
    ]) {
      expect(room.width * fitHall(room)).toBeGreaterThanOrEqual(BAY);
      expect(room.height * fitHall(room)).toBeGreaterThan(HEIGHT - 0.4);
    }
  });
});

describe('buildHall', () => {
  const paints = new Map<string, THREE.Material>();
  const surface = (name: string) => {
    if (!paints.has(name)) paints.set(name, new THREE.MeshStandardMaterial());
    return paints.get(name);
  };
  const kit = {
    THREE,
    mesh(geometry, paint, x = 0, y = 0, z = 0) {
      const made = new THREE.Mesh(geometry, paint);
      made.position.set(x, y, z);
      return made;
    },
    paint: (name) => surface(name),
    lamp: () => surface('lamp'),
  } as PlaceKit;
  // Every kind of furniture, with full and with half empty bays.
  const plan = planHall(itemsIn({ now: 8, later: 8, done: 8, old: 8 }), areas);
  const kinds: WorldPlace['kind'][] = [
    'workshop',
    'sawmill',
    'printworks',
    'station',
    'cutshop',
    'hangar',
    'fitness',
    'clubhouse',
  ];

  it.each(kinds)('is still in a %s', async (kind) => {
    const group = new THREE.Group();
    await buildHall(kit, kind, plan, group, () => Promise.resolve());
    expect(group.children.length).toBeGreaterThan(0);
    expect(clashes(group)).toEqual([]);
  });
});
