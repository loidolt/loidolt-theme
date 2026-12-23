/** The roofs that several buildings of an `IslandWorld` share. */
import type { Joiner } from './world-join.js';
import type { PlaceKit, PlacePaint } from './world-places.js';

/** How deep every building with an inside is. */
export const DEPTH = 2.1;
/** How thick its walls are. */
export const THICK = 0.09;

/** A pitched roof along x with rows of shingles, its gables and the boards under it. */
export function gable(
  kit: PlaceKit,
  to: Joiner,
  width: number,
  high: number,
  colour: PlacePaint,
  boards: PlacePaint = 'wood'
) {
  const { THREE } = kit;
  const half = DEPTH / 2;
  const slope = Math.atan2(high, half);
  const long = Math.hypot(high, half) + 0.16;
  const rows = 4;
  const row = long / rows;
  for (const side of [1, -1]) {
    // From the ridge down; each row lies on the one below it.
    const lay = (
      surface: any,
      w: number,
      from: number,
      length: number,
      thick: number,
      up: number
    ) => {
      const shape = new THREE.BoxGeometry(w, thick, length);
      shape.translate(0, up + thick / 2, side * (from + length / 2));
      to.add(surface, shape, 0, high, half, [side * slope, 0, 0]);
    };
    lay(kit.paint('wood', true), width + 0.16, 0, long - 0.03, 0.04, 0);
    for (let index = 0; index < rows; index += 1) {
      lay(kit.paint(colour), width + 0.2, index * row, row + 0.03, 0.05, 0.075 - index * 0.012);
    }
  }
  // Rafters, for when it stands open.
  for (let index = 0; index < 4; index += 1) {
    const x = (index - 1.5) * (width / 4);
    for (const side of [1, -1]) {
      const rafter = new THREE.BoxGeometry(0.06, 0.05, long - 0.22);
      rafter.translate(0, -0.02, side * (long / 2 - 0.06));
      to.add(kit.paint('bark', true), rafter, x, high, half, [side * slope, 0, 0]);
    }
  }
  to.box(kit.paint('bark'), [width + 0.24, 0.07, 0.13], 0, high + 0.1, half);
  const shape = new THREE.Shape([
    new THREE.Vector2(-half, 0),
    new THREE.Vector2(half, 0),
    new THREE.Vector2(0, high),
  ]);
  for (const side of [-1, 1]) {
    const wall = new THREE.ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: false });
    wall.translate(0, 0, -THICK / 2);
    to.add(kit.paint(boards), wall, side * (width / 2 - THICK / 2), 0, half, [0, Math.PI / 2, 0]);
  }
}

/** Beams under a flat roof, thin enough to lie on the walls. */
export function beamsUnder(kit: PlaceKit, to: Joiner, width: number) {
  for (let index = 0; index < 5; index += 1) {
    const x = (index - 2) * (width / 5.4);
    to.box(kit.paint('bark', true), [0.07, 0.05, DEPTH - 0.3], x, -0.05, DEPTH / 2);
  }
}

/** A flat roof with an edge around it, for what stands on top. */
export function flat(kit: PlaceKit, to: Joiner, width: number, colour: PlacePaint) {
  const half = DEPTH / 2;
  beamsUnder(kit, to, width);
  to.box(kit.paint('wood', true), [width + 0.1, 0.05, DEPTH + 0.1], 0, 0, half);
  to.box(kit.paint(colour), [width + 0.2, 0.1, DEPTH + 0.2], 0, 0.05, half);
  for (const side of [-1, 1]) {
    to.box(kit.paint('bark'), [0.09, 0.09, DEPTH + 0.2], side * (width / 2 + 0.055), 0.15, half);
    to.box(kit.paint('bark'), [width + 0.02, 0.09, 0.09], 0, 0.15, half + side * (half + 0.055));
  }
}
