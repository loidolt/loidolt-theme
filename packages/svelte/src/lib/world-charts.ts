import { createTerrain } from './terrain.js';

/** Turns the contour drawings of `createTerrain` into land. */

export type Point = [number, number];

/** The contour drawing's own units, and how many world units a small island's square covers. */
export const DRAWING = 1000;
export const SPAN = 20;
/** Height of one layer of a small relief, as a share of how wide that is. */
const THICKNESS = 0.032;

/** Reads the closed `M … Q … Z` loops `createTerrain` writes, centred and in world units. */
export function readLoops(path: string, span = SPAN): Point[][] {
  const scale = span / DRAWING;
  const at = (x: number, y: number): Point => [
    (x - DRAWING / 2) * scale,
    (y - DRAWING / 2) * scale,
  ];
  return path
    .split('Z')
    .filter(Boolean)
    .map((loop) => {
      const numbers = loop.match(/-?\d+(\.\d+)?/g)!.map(Number);
      let from: Point = [numbers[0], numbers[1]];
      const points: Point[] = [];
      for (let index = 2; index + 3 < numbers.length; index += 4) {
        const [cx, cy, x, y] = numbers.slice(index, index + 4);
        points.push(at(from[0] * 0.25 + cx * 0.5 + x * 0.25, from[1] * 0.25 + cy * 0.5 + y * 0.25));
        points.push(at(x, y));
        from = [x, y];
      }
      return points;
    });
}

export function isInside(loops: Point[][], x: number, y: number): boolean {
  let inside = false;
  for (const loop of loops) {
    for (let index = 0, last = loop.length - 1; index < loop.length; last = index, index += 1) {
      const [ax, ay] = loop[index];
      const [bx, by] = loop[last];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
  }
  return inside;
}

export const area = (loop: Point[]) =>
  loop.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = loop[(index + 1) % loop.length];
    return sum + x * nextY - nextX * y;
  }, 0) / 2;

/** The outlines of each layer of the island that `seed` makes. */
export function chartOf(seed: string, levels: number, span: number, detail: number): Point[][][] {
  const terrain = createTerrain({
    seed,
    levels,
    width: DRAWING,
    height: DRAWING,
    detail,
    spread: 0.37,
  });
  return terrain.layers.map((path) => readLoops(path, span));
}

interface ReliefKit {
  mesh: (geometry: any, surface: any, x?: number, y?: number, z?: number) => any;
  /** `css` can use the tones of a `Terrain` with this palette. */
  material: (css: string, palette?: string) => any;
}

/** A small relief of cut sheets, for something that has no picture. */
export function buildRelief(
  THREE: any,
  { mesh, material }: ReliefKit,
  seed: string,
  palette: string,
  levels: number,
  span: number,
  detail: number
) {
  const layers = chartOf(seed, levels, span, detail);
  const group = new THREE.Group();
  const step = span * THICKNESS;
  layers.forEach((loops, index) => {
    const outward = Math.sign(
      area(loops.reduce((a, b) => (Math.abs(area(a)) > Math.abs(area(b)) ? a : b), loops[0] ?? []))
    );
    const vectors = (loop: Point[]) => loop.map(([x, y]) => new THREE.Vector2(x, -y));
    const lands = loops.filter((loop) => Math.sign(area(loop)) === outward);
    const lakes = loops.filter((loop) => Math.sign(area(loop)) !== outward);
    const shapes = lands.map((land) => {
      const shape = new THREE.Shape(vectors(land));
      for (const lake of lakes) {
        if (isInside([land], ...lake[0])) shape.holes.push(new THREE.Path(vectors(lake)));
      }
      return shape;
    });
    const geometry = new THREE.ExtrudeGeometry(shapes, { depth: step, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);
    const land = mesh(geometry, material(`var(--ldt-land-${index + 1})`, palette), 0, index * step);
    group.add(land);
  });
  return group;
}
