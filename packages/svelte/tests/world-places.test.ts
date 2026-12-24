import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { WorldPlace } from '../src/lib/types.js';
import {
  buildPlace,
  ITEM_SIZE,
  layOut,
  MOST_ITEMS,
  placeRadius,
  showItem,
  type PlaceKit,
} from '../src/lib/world-places.js';
import { crownOf } from '../src/lib/world-crowns.js';
import { joiner } from '../src/lib/world-join.js';
import { clashes } from './same-plane.js';

const paints = new Map<string, THREE.Material>();
const createKit = (): PlaceKit => ({
  THREE,
  mesh(geometry, surface, x = 0, y = 0, z = 0) {
    const made = new THREE.Mesh(geometry, surface);
    made.position.set(x, y, z);
    return made;
  },
  paint(name, indoors = false) {
    const key = `${name}/${indoors}`;
    if (!paints.has(key)) paints.set(key, new THREE.MeshStandardMaterial());
    return paints.get(key);
  },
  lamp: () => new THREE.MeshStandardMaterial(),
  glow: () => {},
  picture: () => {},
  relief: () => new THREE.Group(),
  fabric: new THREE.MeshBasicMaterial(),
  vanes: [],
  mouths: [],
  sweep: () => new THREE.Group(),
  dress: () => {},
});

const roomy: WorldPlace['kind'][] = [
  'cabin',
  'workshop',
  'sawmill',
  'printworks',
  'station',
  'clubhouse',
  'observatory',
  'lodge',
  'hangar',
  'garage',
  'bandstand',
  'cutshop',
  'firehouse',
  'dome',
  'stable',
  'fitness',
];
const placeOf = (kind: WorldPlace['kind'], count: number): WorldPlace => ({
  id: kind,
  label: kind,
  href: '#',
  kind,
  items: Array.from({ length: count }, (_, at) => ({ id: `${at}`, label: `${at}`, href: '#' })),
});
const meshes = (group: THREE.Object3D) => {
  let count = 0;
  group.traverseVisible((part) => (count += Number((part as THREE.Mesh).isMesh ?? false)));
  return count;
};

describe.each(roomy)('a %s', (kind) => {
  it.each([1, 4, 8, 11])('has a stand inside for each of %i things, up to eight', (count) => {
    const { stands, room } = buildPlace(createKit(), placeOf(kind, count));
    expect(stands).toHaveLength(Math.min(count, MOST_ITEMS));
    for (const [index, { position }] of stands.entries()) {
      expect(Math.abs(position.x - room!.x) + ITEM_SIZE / 2).toBeLessThan(room!.width / 2);
      expect(Math.abs(position.z - room!.z) + ITEM_SIZE / 2).toBeLessThan(room!.depth / 2);
      expect(Math.abs(position.y - room!.y)).toBeLessThan(room!.height / 2);
      for (const other of stands.slice(index + 1)) {
        expect(position.distanceTo(other.position)).toBeGreaterThan(ITEM_SIZE);
      }
    }
  });

  it('opens and closes again', () => {
    const { group, open } = buildPlace(createKit(), placeOf(kind, 3));
    const turns = () => group.children.map((part: THREE.Object3D) => part.rotation.x);
    const closed = turns();
    const parts = meshes(group);
    open(1);
    expect(turns()).not.toEqual(closed);
    expect(meshes(group)).toBeGreaterThan(parts);
    open(0);
    expect(turns().map((turn: number) => turn + 0)).toEqual(closed);
    expect(meshes(group)).toBe(parts);
  });

  it('stays shut with nothing inside', () => {
    const { group, open, stands, room } = buildPlace(createKit(), placeOf(kind, 0));
    const parts = meshes(group);
    open(1);
    expect(meshes(group)).toBe(parts);
    expect(stands).toEqual([]);
    expect(room).toBeNull();
  });
});

const closed = ['lighthouse', 'post', 'tower', 'lookout', 'rocket', 'crane'] as const;
describe.each([...roomy, ...closed])('the outside of a %s', (kind) => {
  it('is a few meshes, and stands on the ground it asks for', () => {
    const { group, radius } = buildPlace(createKit(), placeOf(kind, 4));
    expect(meshes(group)).toBeLessThan(26);
    expect(radius).toBe(placeRadius(kind, 4));
    group.updateMatrixWorld(true);
    const point = new THREE.Vector3();
    group.traverseVisible((part: THREE.Object3D) => {
      const { geometry, material } = part as THREE.Mesh;
      // A lighthouse's rays go far.
      if (!geometry || (material as THREE.Material).type === 'MeshBasicMaterial') return;
      const points = geometry.attributes.position;
      for (let index = 0; index < points.count; index += 1) {
        point.fromBufferAttribute(points as THREE.BufferAttribute, index);
        part.localToWorld(point);
        if (point.y < 0.3) expect(Math.hypot(point.x, point.z)).toBeLessThanOrEqual(radius + 0.15);
      }
    });
  });

  it('lights up without changing size', () => {
    const { group, warm } = buildPlace(createKit(), placeOf(kind, 4));
    const parts = meshes(group);
    warm(1);
    expect(meshes(group)).toBeGreaterThan(parts);
    group.traverse((part: THREE.Object3D) => expect(part.scale.toArray()).toEqual([1, 1, 1]));
    warm(0);
    expect(meshes(group)).toBe(parts);
  });
});

it('keeps the giraffe outside of its stable', () => {
  const [kit, yard, width] = [createKit(), new THREE.Group(), 3];
  const outside = joiner(kit, yard);
  crownOf.stable(kit, { width, lid: joiner(kit, new THREE.Group()), yard: outside } as never);
  outside.done();
  for (const { geometry } of yard.children as THREE.Mesh[]) {
    const points = geometry.attributes.position;
    for (let index = 0; index < points.count; index += 1) {
      expect(Math.abs(points.getX(index))).toBeGreaterThan(width / 2 - 0.1);
    }
  }
});

describe('showItem', () => {
  it.each(['relief', 'book', 'trophy', 'medal', 'car', 'record', 'rocket', 'animal'] as const)(
    'puts a %s on its stand',
    (shape) => {
      const stand = new THREE.Group();
      showItem(createKit(), { id: 'one', label: 'One', href: '#', shape }, stand);
      const size = new THREE.Box3().setFromObject(stand);
      expect(meshes(stand)).toBeGreaterThan(0);
      expect(size.min.y).toBeGreaterThanOrEqual(-0.01);
      expect(Math.max(...size.getSize(new THREE.Vector3()).toArray())).toBeLessThan(
        ITEM_SIZE + 0.05
      );
    }
  );
});

describe('layOut', () => {
  const rowOf = (rows: ReturnType<typeof layOut>, index: number) =>
    Object.entries(rows).find(([, row]) => row.some((spot) => spot.index === index))?.[0];

  it('stands large things on the floor and small ones on the bench', () => {
    const rows = layOut([2.2, 0.3, 1.1, undefined], 3);
    expect([0, 1, 2, 3].map((index) => rowOf(rows, index))).toEqual([
      'floor',
      'bench',
      'floor',
      'bench',
    ]);
  });
});

describe('surfaces in different paints never share a plane, which shimmers', () => {
  const closed: WorldPlace['kind'][] = [
    'lighthouse',
    'post',
    'tower',
    'lookout',
    'rocket',
    'crane',
  ];
  const glass = new THREE.MeshStandardMaterial();
  const kit = { ...createKit(), lamp: () => glass };

  it.each([...roomy, ...closed])('on a %s, closed, opening and open', (kind) => {
    // Pedestals, plinths and a bench, and large things on the floor.
    for (const [count, size] of [
      [3, undefined],
      [8, undefined],
      [3, 1.5],
    ] as const) {
      const place = placeOf(kind, count);
      for (const item of place.items!) item.size = size;
      const built = buildPlace(kit, place);
      for (const amount of [0, 0.6, 1]) {
        built.open(amount);
        expect(clashes(built.group)).toEqual([]);
      }
    }
  });

  it.each(['book', 'trophy', 'medal', 'car', 'record', 'rocket', 'animal'] as const)(
    'on a %s',
    (shape) => {
      const stand = new THREE.Group();
      showItem(kit, { id: 'fox', label: 'Fox', href: '#', shape }, stand);
      expect(clashes(stand)).toEqual([]);
    }
  );
});
