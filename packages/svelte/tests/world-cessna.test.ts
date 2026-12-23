import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildCessna, CESSNA } from '../src/lib/world-cessna.js';

/** Metres in one unit of the world, for the plane as it is drawn. */
const METRES = 2.16;

function build() {
  const surfaces = new Map<string, THREE.Material>();
  const of = (name: string) => {
    if (!surfaces.has(name)) surfaces.set(name, new THREE.MeshBasicMaterial({ name }));
    return surfaces.get(name)!;
  };
  return buildCessna({
    THREE,
    mesh: (geometry: THREE.BufferGeometry, surface: THREE.Material, x = 0, y = 0, z = 0) => {
      const made = new THREE.Mesh(geometry, surface);
      made.position.set(x, y, z);
      return made;
    },
    paint: of,
    lamp: (color?: number) => of(`lamp ${color}`),
    glow: () => {},
    signal: () => ({ on: 0 }),
    spill: () => {},
  });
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

  it('stays light enough for a phone', () => {
    const meshes = meshesOf(build().plane);
    expect(meshes.length).toBeLessThan(28);
    const triangles = meshes.reduce(
      (sum, { geometry }) => sum + (geometry.index ?? geometry.attributes.position).count / 3,
      0
    );
    expect(triangles).toBeLessThan(5200);
  });
});
