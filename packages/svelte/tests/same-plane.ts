import * as THREE from 'three';

/*
 * Where two surfaces in different paints lie in the same plane, a graphics card can't tell which one
 * is in front. It picks another one for each pixel in each frame, which shimmers.
 */

/** Closer together than this, a surface doesn't clearly lie on the other. */
const APART = 0.0018;
/** Overlaps smaller than this, in square units, are only edges that touch. */
const SPECK = 2e-5;

interface Face {
  paint: THREE.Material;
  points: THREE.Vector3[];
  normal: THREE.Vector3;
  /** How far its plane is from the origin. */
  off: number;
  box: THREE.Box3;
}

/** Everything that can be seen of an object, as triangles in the world. */
export function facesOf(root: THREE.Object3D): Face[] {
  const faces: Face[] = [];
  root.updateMatrixWorld(true);
  root.traverseVisible((object) => {
    const mesh = object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    if (!mesh.isMesh || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh) return;
    const { index, attributes } = mesh.geometry;
    const count = index?.count ?? attributes.position.count;
    for (let at = 0; at < count; at += 3) {
      const points = [0, 1, 2].map((corner) =>
        new THREE.Vector3()
          .fromBufferAttribute(attributes.position, index ? index.getX(at + corner) : at + corner)
          .applyMatrix4(mesh.matrixWorld)
      );
      const normal = new THREE.Vector3()
        .subVectors(points[1], points[0])
        .cross(new THREE.Vector3().subVectors(points[2], points[0]));
      if (normal.length() < 1e-9) continue;
      normal.normalize();
      faces.push({
        paint: mesh.material,
        points,
        normal,
        off: normal.dot(points[0]),
        box: new THREE.Box3().setFromPoints(points).expandByScalar(APART),
      });
    }
  });
  return faces;
}

type Flat = [number, number][];
const areaOf = (shape: Flat) =>
  shape.reduce((sum, [x, y], at) => {
    const [nx, ny] = shape[(at + 1) % shape.length];
    return sum + (x * ny - nx * y) / 2;
  }, 0);

/** What two triangles have in common. */
function overlap(one: Flat, other: Flat): Flat {
  let left = one;
  for (let at = 0; at < 3 && left.length; at += 1) {
    const [ax, ay] = other[at];
    const [bx, by] = other[(at + 1) % 3];
    const side = ([x, y]: [number, number]) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    const kept: Flat = [];
    left.forEach((point, index) => {
      const next = left[(index + 1) % left.length];
      const [here, there] = [side(point), side(next)];
      if (here >= 0) kept.push(point);
      if (here >= 0 !== there >= 0) {
        const share = here / (here - there);
        kept.push([
          point[0] + (next[0] - point[0]) * share,
          point[1] + (next[1] - point[1]) * share,
        ]);
      }
    });
    left = kept;
  }
  return left;
}

/** Whether a point is inside of something solid: more of it is left than entered on the way out. */
function buried(point: THREE.Vector3, faces: Face[]): boolean {
  const way = new THREE.Vector3(0.311, 0.87, 0.383).normalize();
  const ray = new THREE.Ray(point, way);
  const hit = new THREE.Vector3();
  let depth = 0;
  for (const { points, normal, box } of faces) {
    if (box.max.y < point.y || !ray.intersectsBox(box)) continue;
    if (ray.intersectTriangle(points[0], points[1], points[2], false, hit)) {
      depth += normal.dot(way) > 0 ? 1 : -1;
    }
  }
  return depth > 0;
}

export interface Clash {
  at: number[];
  normal: number[];
  area: number;
  paints: THREE.Material[];
}

/** The places where someone above the ground sees two paints in one plane. */
export function clashes(root: THREE.Object3D): Clash[] {
  const faces = facesOf(root);
  const found: Clash[] = [];
  const planes = new Map<string, Face[]>();
  const keyOf = (normal: THREE.Vector3) =>
    normal
      .toArray()
      .map((part) => Math.round(part * 40))
      .join();
  for (const face of faces) {
    // Nobody looks up from below.
    if (face.normal.y < -0.6 || face.points.every(({ y }) => y < 0.02)) continue;
    const key = keyOf(face.normal);
    const alike = planes.get(key);
    if (alike) alike.push(face);
    else planes.set(key, [face]);
  }
  for (const alike of planes.values()) {
    alike.sort((a, b) => a.off - b.off);
    for (let first = 0; first < alike.length; first += 1) {
      const one = alike[first];
      for (let second = first + 1; second < alike.length; second += 1) {
        const other = alike[second];
        if (other.off - one.off > APART) break;
        if (one.paint === other.paint || !one.box.intersectsBox(other.box)) continue;
        if (one.normal.dot(other.normal) < 0.99999) continue;
        const across = new THREE.Vector3(0, 1, 0).cross(one.normal);
        if (across.length() < 0.1) across.set(1, 0, 0).cross(one.normal);
        across.normalize();
        const up = one.normal.clone().cross(across);
        const flat = ({ points }: Face): Flat =>
          points.map((point) => [point.dot(across), point.dot(up)]);
        const shared = overlap(flat(one), flat(other));
        const area = shared.length < 3 ? 0 : areaOf(shared);
        if (area < SPECK) continue;
        const [x, y] = shared
          .reduce(([sx, sy], [px, py]) => [sx + px, sy + py], [0, 0])
          .map((sum) => sum / shared.length);
        const point = across
          .clone()
          .multiplyScalar(x)
          .addScaledVector(up, y)
          .addScaledVector(one.normal, other.off + 0.003);
        if (point.y < 0.02 || buried(point, faces)) continue;
        found.push({
          at: point.toArray().map((each) => Math.round(each * 1000) / 1000),
          normal: one.normal.toArray().map((each) => Math.round(each * 100) / 100),
          area,
          paints: [one.paint, other.paint],
        });
      }
    }
  }
  return found;
}
