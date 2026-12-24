/** Vehicles for rough ground, and the dirt tracks that they have worn into it. */
import type { Joiner, Turn } from './world-join.js';
import { headingAt, type Step } from './world-paths.js';
import type { PlaceKit } from './world-places.js';
import type { Scene } from './world-themes.js';
import { smallCar, wheels } from './world-toys.js';

type Build = (kit: PlaceKit, to: Joiner) => void;

/** Tubes to sit in, on four large wheels. */
const buggy: Build = (kit, to) => {
  const { paint } = kit;
  const frame = paint('sun');
  to.box(paint('ink'), [0.8, 0.06, 0.34], 0, 0.2);
  to.box(frame, [0.3, 0.12, 0.26], 0.4, 0.24, 0, [0, 0, -0.2]);
  to.box(paint('slate'), [0.26, 0.2, 0.3], -0.36, 0.26);
  for (const z of [-0.09, 0.09]) to.box(paint('red'), [0.08, 0.26, 0.13], -0.16, 0.26, z);
  for (const side of [-0.2, 0.2]) {
    to.bar(frame, 0.035, [0.28, 0.28, side], [0.08, 0.66, side * 0.85]);
    to.bar(frame, 0.035, [0.08, 0.66, side * 0.85], [-0.24, 0.66, side * 0.85]);
    to.bar(frame, 0.035, [-0.24, 0.66, side * 0.85], [-0.48, 0.3, side]);
    to.bar(frame, 0.03, [-0.24, 0.66, side * 0.85], [-0.2, 0.24, side]);
    to.bar(frame, 0.03, [0.5, 0.26, side * 0.6], [-0.46, 0.26, side * 1.05]);
  }
  for (const x of [0.08, -0.24]) to.bar(frame, 0.035, [x, 0.66, -0.17], [x, 0.66, 0.17]);
  for (const z of [-0.09, 0, 0.09]) to.ball(paint('foam'), 0.04, 0.1, 0.7, z);
  wheels(kit, to, 0.2, [-0.36, 0.38], 0.32);
};

/** One seat, handlebars, and racks in front and behind. */
const quad: Build = (kit, to) => {
  const { paint } = kit;
  to.box(paint('ink'), [0.62, 0.1, 0.2], 0, 0.17);
  to.box(paint('red'), [0.24, 0.14, 0.3], 0.2, 0.26);
  to.box(paint('ink'), [0.32, 0.08, 0.18], -0.1, 0.33);
  to.box(paint('red'), [0.24, 0.06, 0.38], -0.26, 0.28);
  to.bar(paint('ink'), 0.03, [0.14, 0.36, 0], [0.08, 0.52, 0]);
  to.bar(paint('ink'), 0.03, [0.06, 0.52, -0.19], [0.06, 0.52, 0.19]);
  for (const x of [0.3, -0.3]) {
    for (const z of [-0.12, 0, 0.12])
      to.bar(paint('slate'), 0.02, [x - 0.09, 0.42, z], [x + 0.09, 0.42, z]);
  }
  // Whoever drives it, with a helmet on.
  to.box(paint('sky'), [0.13, 0.24, 0.2], -0.08, 0.38, 0, [0, 0, -0.15]);
  to.ball(paint('foam'), 0.1, -0.03, 0.72, 0);
  to.box(paint('ink'), [0.06, 0.06, 0.13], 0.04, 0.69);
  for (const z of [-0.12, 0.12])
    to.bar(paint('sky'), 0.055, [-0.06, 0.55, z], [0.07, 0.5, z * 1.3]);
  wheels(kit, to, 0.17, [-0.25, 0.27], 0.22);
};

/** A fire engine for where there are no roads: high, with a pump and a hose behind the cab. */
const brushTruck: Build = (kit, to) => {
  const { paint } = kit;
  to.box(paint('ink'), [1.3, 0.1, 0.36], 0, 0.24);
  to.box(paint('red'), [0.42, 0.24, 0.5], 0.5, 0.3);
  to.box(paint('red'), [0.42, 0.46, 0.5], 0.12, 0.3);
  to.box(paint('ink'), [0.36, 0.16, 0.52], 0.14, 0.52);
  to.box(paint('red'), [0.4, 0.05, 0.5], 0.12, 0.7);
  to.box(paint('sky'), [0.1, 0.07, 0.36], 0.14, 0.76);
  to.box(paint('red'), [0.6, 0.22, 0.5], -0.4, 0.3);
  to.box(paint('foam'), [0.36, 0.2, 0.36], -0.32, 0.52);
  to.rod(paint('sun'), [0.13, 0.13, 0.3, 10], -0.6, 0.62, -0.15, [Math.PI / 2, 0, 0]);
  to.box(paint('foam'), [1.36, 0.05, 0.515], 0.02, 0.38);
  to.bar(paint('slate'), 0.045, [0.78, 0.3, -0.22], [0.78, 0.3, 0.22]);
  for (const z of [-0.16, 0.16]) to.bar(paint('slate'), 0.04, [0.76, 0.2, z], [0.76, 0.48, z]);
  wheels(kit, to, 0.2, [-0.42, 0.48], 0.27);
};

/** A dumper with a full load, for the quarry. */
const dumper: Build = (kit, to) => {
  const { paint } = kit;
  to.box(paint('ink'), [1.2, 0.12, 0.34], 0, 0.26);
  to.box(paint('sun'), [0.34, 0.36, 0.44], 0.44, 0.34);
  to.box(paint('ink'), [0.24, 0.16, 0.46], 0.48, 0.5);
  to.box(paint('sun'), [0.8, 0.3, 0.56], -0.24, 0.4, 0, [0, 0, 0.06]);
  to.box(paint('sun'), [0.36, 0.05, 0.5], 0.36, 0.74);
  to.ball(paint('bark'), 0.3, -0.26, 0.68, 0, [1.1, 0.5, 0.8]);
  wheels(kit, to, 0.23, [-0.38, 0.42], 0.27);
};

const pickup: Build = (kit, to) => smallCar(kit, to.at(0, 0, 0, 0, 1.1), kit.paint('lime'));

export const OFFROADERS: Build[] = [brushTruck, pickup, buggy, dumper, quad];

/** Bare earth with two ruts in it, and puddles and stones where it was driven most. */
export function dirtTrack(scene: Scene, path: Step[], width = 0.95) {
  const { kit, small, pave, groundAt, random } = scene;
  const { paint } = kit;
  pave(paint('trail'), path, { width, lift: 0.03 });
  for (const side of [-0.26, 0.26])
    pave(paint('wood'), path, { width: 0.17, side, bed: width, lift: 0.045 });
  for (let index = 3; index < path.length - 3; index += 2 + Math.floor(random() * 3)) {
    const heading = headingAt(path, index);
    const side = (random() < 0.5 ? -1 : 1) * (width * 0.5 + 0.1 + random() * 0.22);
    const [x, z] = [
      path[index].x - Math.sin(heading) * side,
      path[index].z + Math.cos(heading) * side,
    ];
    const size = 0.07 + random() * 0.13;
    small.ball(
      paint(random() < 0.8 ? 'stone' : 'slate'),
      size,
      x,
      groundAt(x, z),
      z,
      [1.3, 0.75, 1]
    );
  }
}

/** Logs across a track, to be driven over slowly. */
export function logCrossing(scene: Scene, path: Step[], index: number, bed: number) {
  const { kit, to } = scene;
  const { x, z } = path[index];
  const heading = headingAt(path, index);
  const across = to.at(x, bed, z, -heading);
  const lying: Turn = [Math.PI / 2, 0, 0];
  for (const [at, size] of [
    [-0.3, 0.075],
    [-0.12, 0.09],
    [0.06, 0.08],
    [0.24, 0.07],
  ]) {
    across.rod(kit.paint('bark'), [size, size * 0.9, 1.3, 7], at, 0.03, -0.65, lying);
  }
}
