import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildCessna, CESSNA } from '../src/lib/world-cessna.js';
import type { Signal } from '../src/lib/world-lamps.js';

/** Metres in one unit of the world, for the plane as it is drawn. */
const METRES = 2.16;

function build() {
  const signals: Array<Signal & { on: number }> = [];
  const surfaces = new Map<string, THREE.Material>();
  const of = (name: string) => {
    if (!surfaces.has(name)) surfaces.set(name, new THREE.MeshBasicMaterial({ name }));
    return surfaces.get(name)!;
  };
  const cessna = buildCessna({
    THREE,
    mesh: (geometry: THREE.BufferGeometry, surface: THREE.Material, x = 0, y = 0, z = 0) => {
      const made = new THREE.Mesh(geometry, surface);
      made.position.set(x, y, z);
      return made;
    },
    paint: of,
    lamp: (color?: number) => of(`lamp ${color}`),
    glow: () => {},
    spill: () => {},
    signal: (_, light) => {
      const lit = { ...light, on: 0 };
      signals.push(lit);
      return lit;
    },
  });
  return { ...cessna, signals };
}
const meshesOf = (object: THREE.Object3D) => {
  const meshes: THREE.Mesh[] = [];
  object.traverse((part) => part instanceof THREE.Mesh && meshes.push(part));
  return meshes;
};
/** The points of the whole plane in metres, as it is posed now. */
function pointsOf({ plane }: ReturnType<typeof build>) {
  plane.updateMatrixWorld(true);
  return meshesOf(plane).flatMap((mesh) => {
    const { position } = mesh.geometry.attributes;
    return Array.from({ length: position.count }, (_, at) =>
      new THREE.Vector3()
        .fromBufferAttribute(position as THREE.BufferAttribute, at)
        .applyMatrix4(mesh.matrixWorld)
        .multiplyScalar(METRES)
    );
  });
}
/** Where to the parts move that move at all when it is posed like this; of one wing, or of all. */
function moved(surfaces: Parameters<ReturnType<typeof build>['pose']>[0], side = 0) {
  const cessna = build();
  cessna.pose({}, 0);
  const before = pointsOf(cessna);
  cessna.pose(surfaces, 0);
  const steps = pointsOf(cessna)
    .map((point, at) => point.sub(before[at]))
    .filter((step, at) => step.length() > 0.02 && (!side || before[at].z * side > 0));
  const mean = steps.reduce((sum, each) => sum.add(each), new THREE.Vector3());
  return mean.divideScalar(steps.length);
}

describe('the Cessna 195', () => {
  it('has the published span and length', () => {
    const cessna = build();
    cessna.pose({}, 0);
    const box = new THREE.Box3().setFromPoints(pointsOf(cessna));
    // 36 ft 2 in, and the small lamps at its tips.
    expect(box.max.z - box.min.z).toBeGreaterThan(11.0);
    expect(box.max.z - box.min.z).toBeLessThan(11.15);
    // It stands on its floats, as deep in the water as it says.
    expect(box.min.y).toBeCloseTo(0, 1);
    expect(CESSNA.draught * METRES).toBeCloseTo(0.46, 2);
    // Nose along x. Published: 27 ft 4 in, on wheels; the floats' rudders reach a little further.
    expect(box.max.x).toBeGreaterThan(2);
    expect(box.min.x).toBeLessThan(-5.8);
    expect(box.max.x - box.min.x).toBeLessThan(9.1);
  });

  it('is the same on both sides', () => {
    const cessna = build();
    cessna.pose({}, 0);
    const box = new THREE.Box3().setFromPoints(pointsOf(cessna));
    expect(box.max.z).toBeCloseTo(-box.min.z, 2);
  });

  it('moves its controls the way they move on the real one', () => {
    // Stick to the right: that aileron up and the left one down.
    expect(moved({ aileron: 1 }, 1).y).toBeGreaterThan(0.02);
    expect(moved({ aileron: 1 }, -1).y).toBeLessThan(-0.02);
    expect(moved({ elevator: 1 }).y).toBeGreaterThan(0.02);
    expect(moved({ rudder: 1 }).z).toBeGreaterThan(0.02);
    expect(moved({ flaps: 1 }).y).toBeLessThan(-0.1);
  });

  it('lets its water rudders down', () => {
    const cessna = build();
    const lowest = () =>
      Math.min(...pointsOf(cessna).flatMap(({ x, y }) => (x < -3.1 && y < 1.4 ? [y] : [])));
    cessna.pose({}, 0);
    const up = lowest();
    cessna.pose({}, 1);
    expect(lowest()).toBeLessThan(up - 0.15);
  });

  it('is as plain as the rest of the world, and light enough for a phone', () => {
    const meshes = meshesOf(build().plane);
    expect(meshes.length).toBeLessThan(28);
    const triangles = meshes.reduce(
      (sum, { geometry }) => sum + (geometry.index ?? geometry.attributes.position).count / 3,
      0
    );
    expect(triangles).toBeLessThan(1800);
  });

  it('shows red to the left, green to the right and white behind', () => {
    const { signals, light } = build();
    light(true, 1, 0);
    /** Which lights are seen from a direction, in degrees to the right of straight ahead. */
    const seen = (degrees: number) =>
      signals
        .filter(({ always, y }) => !always && y > 0.5)
        .filter(({ facing = 0, arc = 7, on }) => {
          const off = (degrees / 180) * Math.PI - facing;
          return on && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < arc / 2;
        })
        .map(({ color }) => (color === 0xffffff ? 'white' : color >> 16 > 200 ? 'red' : 'green'));
    const position = (degrees: number) => [...new Set(seen(degrees))];
    const [left, right, tail] = signals;
    expect(left.z).toBeLessThan(-2.4);
    expect(right.z).toBeGreaterThan(2.4);
    expect(tail.x).toBeLessThan(-2.5);
    expect(position(-90)).toEqual(['red']);
    expect(position(90)).toEqual(['green']);
    expect(position(180)).toEqual(['white']);
    expect(position(-115)).toEqual(['white']);
    expect(position(115)).toEqual(['white']);
  });

  it('has its beacon come and go slowly, and leaves it on when nothing moves', () => {
    const { signals, light } = build();
    const beacon = signals.find(({ always }) => always)!;
    const levels = Array.from({ length: 400 }, () => {
      light(true, 0, 0.025);
      return beacon.on;
    });
    const rises = levels.filter((on, at) => at && on > 0.5 && levels[at - 1] <= 0.5).length;
    // In ten seconds. Nothing may flash more than three times in one.
    expect(rises).toBeGreaterThan(1);
    expect(rises).toBeLessThan(6);
    light(true, 0, 0);
    expect(beacon.on).toBe(1);
    light(false, 0, 0.025);
    expect(signals.every(({ on }) => on === 0)).toBe(true);
  });
});
