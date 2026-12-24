/**
 * Roofs and landmarks of the buildings that belong to themed islands, by what makes each of them
 * known from the sea.
 */
import type { WorldPlace } from './types.js';
import { joiner, type Joiner, type Turn } from './world-join.js';
import type { Panes, PlaceKit, PlacePaint } from './world-places.js';
import { beamsUnder, DEPTH, flat, gable } from './world-roofs.js';
import { smallAnimal, smallCar, smallRocket } from './world-toys.js';

export type ThemedKind = Extract<
  WorldPlace['kind'],
  | 'lodge'
  | 'hangar'
  | 'garage'
  | 'bandstand'
  | 'cutshop'
  | 'firehouse'
  | 'dome'
  | 'stable'
  | 'fitness'
>;

interface Site {
  width: number;
  /** Turns with the roof: y = 0 is the top of the walls, z = 0 their back. */
  lid: Joiner;
  /** Stands beside the building, whose front is at z = 0.55. */
  yard: Joiner;
  glass: any;
}

const HALF = DEPTH / 2;
/** A disc or tube that lies along z. */
const ACROSS: Turn = [Math.PI / 2, 0, 0];

/** A sign on the front edge of the roof. */
function board(
  kit: PlaceKit,
  to: Joiner,
  width: number,
  high: number,
  colour: PlacePaint,
  y = 0.12
) {
  to.box(kit.paint(colour), [width, high, 0.07], 0, y, DEPTH + 0.06);
  to.box(kit.paint('paper'), [width - 0.12, high - 0.12, 0.02], 0, y + 0.06, DEPTH + 0.1);
}

export const crownOf: Record<ThemedKind, (kit: PlaceKit, site: Site) => void> = {
  /** Steep, for the snow, with a big chimney and skis by the wall. */
  lodge(kit, { width, lid, yard }) {
    const { paint, THREE } = kit;
    const side = width / 2;
    gable(kit, lid, width, 1.55, 'bark');
    // Boards crossed over the ends of the ridge.
    for (const x of [-side - 0.1, side + 0.1]) {
      for (const lean of [-0.6, 0.6]) {
        lid.box(paint('bark'), [0.06, 0.5, 0.07], x, 1.45, HALF, [lean, 0, 0]);
      }
    }
    const x = -side - 0.33;
    yard.box(paint('stone'), [0.44, 2, 0.6], x, -0.4, -0.5);
    yard.box(paint('stone'), [0.34, 1.35, 0.42], x, 1.6, -0.5);
    yard.box(paint('ink'), [0.42, 0.08, 0.5], x, 2.95, -0.5);
    const mouth = new THREE.Object3D();
    mouth.position.set(x, 3.1, -0.5);
    yard.parent.add(mouth);
    kit.mouths.push(mouth);
    for (const [index, z] of [-1.26, -1.14, -0.98, -0.86].entries()) {
      yard.box(
        paint(index < 2 ? 'red' : 'sun'),
        [0.03, 0.95, 0.07],
        side + 0.17,
        -0.05,
        z,
        [0, 0, 0.12]
      );
    }
  },

  /** A round roof wide enough for wings, with a propeller over the doors. */
  hangar(kit, { width, lid, glass }) {
    const { paint, THREE } = kit;
    beamsUnder(kit, lid, width);
    const high = 0.95;
    const bow = (wide: number, tall: number, deep: number) => {
      const shape = new THREE.Shape();
      const steps = 12;
      for (let step = 0; step <= steps; step += 1) {
        const turn = Math.PI * (step / steps);
        shape[step ? 'lineTo' : 'moveTo'](Math.cos(turn) * wide, Math.sin(turn) * tall);
      }
      return new THREE.ExtrudeGeometry(shape, { depth: deep, bevelEnabled: false });
    };
    const half = width / 2;
    lid.add(paint('paper'), bow(half, high, DEPTH - 0.04), 0, 0, 0.02);
    // Ribs of sheet metal over it.
    const ribs = 7;
    for (let index = 0; index < ribs; index += 1) {
      const deep = (DEPTH + 0.2) / ribs;
      const more = index % 2 ? 0.05 : 0.085;
      lid.add(
        paint(index % 2 ? 'slate' : 'stone'),
        bow(half + more, high + more, deep),
        0,
        // Above the ceiling, or both would lie in one plane.
        0.012,
        -0.1 + index * deep
      );
    }
    const front = DEPTH + 0.12;
    const face = bow(half - 0.12, high - 0.12, 0.03);
    lid.add(paint('paper'), face, 0, 0.03, front - 0.02);
    for (const x of [-0.78, 0.78]) lid.box(glass, [0.5, 0.2, 0.03], x, 0.16, front);
    for (const turn of [0, 1, 2]) {
      const blade = new THREE.BoxGeometry(0.1, 0.36, 0.03).translate(0, 0.2, 0);
      lid.add(paint('ink'), blade, 0, 0.42, front + 0.03, [0, 0, (turn / 3) * Math.PI * 2]);
    }
    lid.rod(paint('ink'), [0.09, 0.06, 0.09, 10], 0, 0.42, front + 0.01, ACROSS);
  },

  /** A four-wheel drive as big as the roof, or a car of the island's own. */
  garage(kit, { width, lid, yard }) {
    const { paint } = kit;
    flat(kit, lid, width, 'red');
    lid.rod(paint('paper'), [0.98, 0.98, 0.09, 20], 0, 0.15, HALF);
    const own = kit.part?.('ridge');
    if (own) {
      own.position.set(0, 0.24, HALF);
      own.rotation.y = -0.35;
      own.scale.setScalar(2.1);
      lid.parent.add(own);
    } else smallCar(kit, lid.at(0, 0.24, HALF, -0.35, 1.65), paint('sky'));
    // A pump, and a stack of tires.
    const side = width / 2;
    yard.box(paint('stone'), [0.32, 0.5, 0.4], side + 0.22, -0.4, -0.3);
    yard.box(paint('red'), [0.22, 0.55, 0.3], side + 0.22, 0.1, -0.3);
    yard.box(paint('paper'), [0.02, 0.18, 0.2], side + 0.34, 0.38, -0.3);
    yard.ball(paint('paper'), 0.12, side + 0.22, 0.75, -0.3, [0.6, 1, 1]);
    for (let index = 0; index < 4; index += 1) {
      yard.rod(paint('ink'), [0.16, 0.16, 0.09, 12], -side - 0.24, 0.02 + index * 0.1, -0.9);
    }
  },

  /** A guitar on the ridge. */
  bandstand(kit, { width, lid, yard }) {
    const { paint } = kit;
    const side = width / 2;
    gable(kit, lid, width, 0.7, 'sky', 'paper');
    lid.box(paint('bark'), [0.6, 0.12, 0.3], 0, 0.76, HALF);
    // It leans back a little on its stand.
    const guitar = lid.at(-0.1, 0.86, HALF);
    const lean: Turn = [Math.PI / 2, 0, 0];
    guitar.rod(paint('sun'), [0.42, 0.42, 0.18, 18], 0, 0.42, -0.09, lean);
    guitar.rod(paint('sun'), [0.31, 0.31, 0.18, 16], 0, 0.94, -0.09, lean);
    guitar.rod(paint('ink'), [0.14, 0.14, 0.02, 14], 0, 0.78, 0.09, lean);
    guitar.box(paint('bark'), [0.32, 0.05, 0.04], 0, 0.36, 0.1);
    guitar.box(paint('bark'), [0.11, 0.86, 0.07], 0, 0.9, 0.09);
    guitar.box(paint('red'), [0.2, 0.26, 0.08], 0, 1.72, 0.07);
    for (const each of [-1, 1]) {
      for (const y of [1.77, 1.87]) guitar.ball(paint('paper'), 0.032, each * 0.13, y, 0.07);
    }
    for (const x of [-0.03, 0, 0.03]) {
      guitar.box(paint('paper'), [0.008, 1.36, 0.01], x, 0.38, 0.135);
    }
    // A drum by the wall.
    yard.rod(paint('red'), [0.2, 0.2, 0.3, 14], side + 0.24, 0.02, -0.8);
    for (const y of [0, 0.3])
      yard.rod(paint('paper'), [0.215, 0.215, 0.04, 14], side + 0.24, y, -0.8);
  },

  /** A laser over a relief it is cutting. */
  cutshop(kit, { width, lid, yard }) {
    const { paint, THREE } = kit;
    flat(kit, lid, width, 'ink');
    lid.box(paint('paper'), [2.3, 0.07, 1.5], 0, 0.15, HALF);
    // Layers of land on its bed.
    for (const [index, [wide, x, z]] of [
      [0.72, 0, 0],
      [0.56, -0.06, -0.02],
      [0.4, -0.12, 0.03],
      [0.24, -0.1, 0.06],
    ].entries()) {
      const sheet = new THREE.CylinderGeometry(wide, wide, 0.09, 9).scale(1.25, 1, 0.8);
      lid.add(paint(index % 2 ? 'bark' : 'wood'), sheet, x, 0.27 + index * 0.09, HALF + z, [
        0,
        index * 0.7,
        0,
      ]);
    }
    for (const x of [-1.08, 1.08]) {
      lid.box(paint('slate'), [0.12, 0.12, 1.6], x, 0.22, HALF);
      lid.box(paint('slate'), [0.12, 0.62, 0.12], x, 0.3, HALF + 0.2);
    }
    lid.box(paint('slate'), [2.3, 0.12, 0.12], 0, 0.86, HALF + 0.2);
    lid.box(paint('stone'), [0.26, 0.32, 0.26], 0.32, 0.76, HALF + 0.24);
    lid.rod(paint('ink'), [0.02, 0.06, 0.12, 8], 0.32, 0.64, HALF + 0.24);
    lid.rod(paint('red'), [0.012, 0.012, 0.36, 5], 0.32, 0.32, HALF + 0.24);
    // Sheets of plywood against the wall.
    const side = width / 2;
    for (const [index, high] of [0.95, 0.85, 0.72].entries()) {
      yard.box(
        paint(index % 2 ? 'bark' : 'wood'),
        [0.035, high, 1 - index * 0.12],
        side + 0.14 + index * 0.06,
        -0.03,
        -0.6,
        [0, 0, 0.13]
      );
    }
  },

  /** A tower to dry the hoses in, with a bell under its roof. */
  firehouse(kit, { width, lid, yard, glass }) {
    const { paint } = kit;
    const side = width / 2;
    flat(kit, lid, width, 'slate');
    board(kit, lid, 1.5, 0.42, 'red');
    lid.box(paint('ink'), [0.3, 0.08, 0.02], -0.4, 0.29, DEPTH + 0.115);
    lid.box(paint('ink'), [0.3, 0.08, 0.02], 0.4, 0.29, DEPTH + 0.115);
    lid.ball(paint('sun'), 0.1, 0, 0.33, DEPTH + 0.1, [1, 1, 0.4]);
    const x = side + 0.31;
    const z = -0.75;
    yard.box(paint('stone'), [0.64, 0.5, 0.64], x, -0.4, z);
    yard.box(paint('red'), [0.58, 2.5, 0.58], x, 0.1, z);
    for (const y of [0.9, 1.8, 2.52]) yard.box(paint('paper'), [0.64, 0.07, 0.64], x, y, z);
    yard.box(glass, [0.18, 0.4, 0.61], x, 1.2, z);
    for (const ox of [-0.23, 0.23]) {
      for (const oz of [-0.23, 0.23])
        yard.box(paint('paper'), [0.08, 0.5, 0.08], x + ox, 2.58, z + oz);
    }
    yard.rod(paint('sun'), [0.16, 0.06, 0.24, 10], x, 2.68, z);
    yard.rod(paint('slate'), [0.54, 0.02, 0.42, 4], x, 3.06, z, [0, Math.PI / 4, 0]);
    yard.rod(paint('red'), [0.08, 0.07, 0.3, 8], -side - 0.28, 0, 0.1);
    yard.ball(paint('red'), 0.085, -side - 0.28, 0.32, 0.1);
    yard.box(paint('sun'), [0.24, 0.08, 0.08], -side - 0.28, 0.16, 0.1);
  },

  /** A planet with a ring over a base on the moon. */
  dome(kit, { width, lid, yard, glass }) {
    const { paint, THREE } = kit;
    flat(kit, lid, width, 'slate');
    lid.rod(paint('paper'), [0.9, 0.86, 0.16, 12], -0.42, 0.14, HALF);
    const shell = new THREE.IcosahedronGeometry(0.82, 1);
    lid.add(paint('foam'), shell, -0.42, 0.24, HALF);
    for (let index = 0; index < 6; index += 1) {
      const turn = (index / 6) * Math.PI * 2;
      lid.ball(
        glass,
        0.13,
        -0.42 + Math.cos(turn) * 0.72,
        0.55,
        HALF + Math.sin(turn) * 0.72,
        [1, 1, 1]
      );
    }
    const x = 0.95;
    lid.rod(paint('ink'), [0.05, 0.03, 0.6, 8], x, 0.14, HALF - 0.2);
    lid.ball(paint('sky'), 0.38, x, 1.05, HALF - 0.2);
    const ring = new THREE.TorusGeometry(0.58, 0.05, 4, 24).scale(1, 1, 0.35).rotateX(1.25);
    lid.add(paint('sun'), ring, x, 1.05, HALF - 0.2, [0, 0, 0.35]);
    const side = width / 2;
    for (const z of [-1.1, -0.7]) {
      yard.rod(paint('foam'), [0.14, 0.14, 0.62, 10], side + 0.22, 0, z);
      yard.ball(paint('stone'), 0.14, side + 0.22, 0.62, z);
    }
  },

  /** A gym: a flat roof with a barbell on it, and kettlebells by the door. */
  fitness(kit, { width, lid, yard }) {
    const { paint } = kit;
    flat(kit, lid, width, 'slate');
    // A barbell on the roof, as if someone had just put it down.
    const along: Turn = [0, 0, Math.PI / 2];
    const y = 0.74;
    lid.rod(paint('foam'), [0.055, 0.055, 2.7, 10], 1.35, y, HALF, along);
    for (const side of [-1, 1]) {
      for (const [index, [r, thick]] of [
        [0.56, 0.16],
        [0.44, 0.14],
        [0.28, 0.12],
      ].entries()) {
        const x = side * (0.72 + index * 0.17) + thick / 2;
        lid.rod(paint(index === 1 ? 'accent' : 'ink'), [r, r, thick, 20], x, y, HALF, along);
      }
      lid.rod(paint('foam'), [0.1, 0.1, 0.08, 10], side * 1.2 + 0.04, y, HALF, along);
      lid.box(paint('bark'), [0.2, 0.5, 0.5], side * 0.42, 0.14, HALF);
    }
    // Kettlebells and a box to jump on beside the door.
    const x = width / 2 + 0.26;
    yard.box(paint('wood'), [0.4, 0.34, 0.4], x, 0, -0.9);
    for (const [index, z] of [-0.42, -0.14, 0.1].entries()) {
      const r = 0.12 - index * 0.018;
      yard.ball(paint(index === 1 ? 'accent' : 'ink'), r, x, r, z);
      yard.add(paint('ink'), new kit.THREE.TorusGeometry(r * 0.6, 0.02, 5, 12), x, r * 2.1, z);
    }
  },

  /** A barn with someone tall beside it. */
  stable(kit, { width, lid, yard }) {
    const { paint } = kit;
    const side = width / 2;
    gable(kit, lid, width, 0.95, 'bark', 'sun');
    // A door to the hay, with some of it left outside.
    lid.box(paint('paper'), [0.62, 0.1, 0.06], 0, 0.02, DEPTH + 0.02);
    // Clear of the wall, also with its head.
    smallAnimal(kit, yard.at(-side - 0.4, 0, -0.72, -1.62, 1.65), 'giraffe');
    yard.rod(paint('sun'), [0.2, 0.2, 0.4, 12], side + 0.1, 0.2, -0.95, [0, 0, -Math.PI / 2]);
    yard.box(paint('bark'), [0.3, 0.2, 0.62], side + 0.25, 0, -0.2);
    yard.box(paint('sky'), [0.22, 0.03, 0.54], side + 0.25, 0.18, -0.2);
  },
};

type Landmark = (kit: PlaceKit, to: Joiner, group: any, panes: Panes) => void;

/** Buildings without an inside: how tall they are, and what they look like. */
export const LANDMARKS: Record<
  Extract<WorldPlace['kind'], 'tower' | 'lookout' | 'rocket' | 'crane'>,
  { height: number; build: Landmark }
> = {
  /** A control tower, whose beacon comes and goes. */
  tower: {
    height: 4.6,
    build(kit, to, group, panes) {
      const { paint } = kit;
      to.rod(paint('stone'), [0.95, 0.85, 0.5, 8], 0, -0.4);
      to.box(paint('paper'), [1.5, 0.72, 1], 0, 0.05, 0);
      to.box(paint('slate'), [1.6, 0.09, 1.1], 0, 0.77, 0);
      panes.window(to, 0.5, 0.3, -0.42, 0.3, 0.5);
      to.box(paint('ink'), [0.3, 0.56, 0.05], 0.4, 0.06, 0.5);
      for (let band = 0; band < 4; band += 1) {
        const at = (level: number) => 0.44 - level * 0.035;
        to.rod(
          paint(band % 2 ? 'slate' : 'paper'),
          [at(band), at(band + 1), 0.52, 8],
          0,
          0.86 + band * 0.52
        );
      }
      // The cab leans out over the field.
      to.rod(paint('ink'), [0.34, 0.62, 0.16, 8], 0, 2.94);
      const glass = kit.lamp();
      to.rod(glass, [0.6, 0.74, 0.44, 8], 0, 3.1);
      for (let post = 0; post < 8; post += 1) {
        const turn = ((post + 0.5) / 8) * Math.PI * 2 + Math.PI / 8;
        const [x, z] = [Math.sin(turn), Math.cos(turn)];
        to.bar(paint('paper'), 0.05, [x * 0.6, 3.1, z * 0.6], [x * 0.74, 3.54, z * 0.74]);
      }
      to.rod(paint('accent'), [0.84, 0.76, 0.12, 8], 0, 3.54);
      to.rod(paint('ink'), [0.025, 0.02, 0.8, 5], -0.3, 3.64, -0.2);
      to.rod(paint('ink'), [0.02, 0.015, 0.55, 5], 0.34, 3.64, -0.3);
      kit.glow(group, 0, 3.3, 0, 2.6, 2.4);
      to.rod(paint('ink'), [0.07, 0.07, 0.14, 8], 0.05, 3.66, 0.1);
      to.ball(kit.lamp(0xd8ffe2), 0.11, 0.05, 3.86, 0.1);
      kit.glow(group, 0.05, 3.86, 0.1, 3.4, 0, 0.7);
    },
  },

  /** A cabin on stilts, for whoever watches over the mountain. */
  lookout: {
    height: 3.6,
    build(kit, to, group, panes) {
      const { paint } = kit;
      const legs = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
      for (const [x, z] of legs) {
        to.box(paint('stone'), [0.24, 0.4, 0.24], x * 0.72, -0.35, z * 0.72);
        to.bar(paint('bark'), 0.11, [x * 0.72, 0, z * 0.72], [x * 0.5, 1.7, z * 0.5]);
      }
      legs.forEach(([x, z], index) => {
        const [nx, nz] = legs[(index + 1) % 4];
        to.bar(paint('bark'), 0.06, [x * 0.7, 0.15, z * 0.7], [nx * 0.58, 1.1, nz * 0.58]);
        to.bar(paint('bark'), 0.06, [nx * 0.7, 0.15, nz * 0.7], [x * 0.58, 1.1, z * 0.58]);
      });
      to.box(paint('wood'), [1.8, 0.1, 1.8], 0, 1.68);
      for (const [x, z] of legs) to.box(paint('bark'), [0.06, 0.4, 0.06], x * 0.84, 1.78, z * 0.84);
      for (const side of [-1, 1]) {
        to.box(paint('bark'), [1.74, 0.05, 0.05], 0, 2.14, side * 0.84);
        to.box(paint('bark'), [0.05, 0.05, 1.74], side * 0.84, 2.14, 0);
      }
      to.box(paint('wood'), [1.1, 0.34, 1.1], 0, 1.78);
      to.box(kit.lamp(), [1.04, 0.42, 1.04], 0, 2.12);
      for (const [x, z] of legs)
        to.box(paint('paper'), [0.09, 0.44, 0.09], x * 0.52, 2.11, z * 0.52);
      to.box(paint('accent'), [1.2, 0.09, 1.2], 0, 2.48);
      to.rod(paint('bark'), [1.12, 0.05, 0.62, 4], 0, 2.54, 0, [0, Math.PI / 4, 0]);
      to.rod(paint('ink'), [0.02, 0.02, 0.5, 5], 0, 3.1);
      // The ladder up.
      for (const x of [-0.13, 0.13]) {
        to.bar(paint('paper'), 0.045, [x, -0.1, 1.2], [x, 1.74, 0.92]);
      }
      for (let rung = 0; rung < 8; rung += 1) {
        to.box(paint('paper'), [0.26, 0.03, 0.03], 0, 0.1 + rung * 0.21, 1.17 - rung * 0.032);
      }
      panes.window(to, 0.3, 0.26, 0.26, 2.16, 0.56);
      kit.glow(group, 0, 2.4, 0.3, 2.6, 2.6);
    },
  },

  /** Ready to go, beside its tower. */
  rocket: {
    height: 4.3,
    build(kit, to, group, panes) {
      const { paint } = kit;
      to.rod(paint('stone'), [1.3, 1.2, 0.5, 8], 0, -0.36);
      to.rod(paint('ink'), [0.5, 0.5, 0.03, 16], 0.1, 0.14);
      smallRocket(kit, to.at(0.1, 0.16, 0, 0.5, 1.45));
      const [x, z] = [-0.78, -0.2];
      for (const ox of [-0.16, 0.16]) {
        for (const oz of [-0.16, 0.16])
          to.box(paint('sun'), [0.05, 2.9, 0.05], x + ox, 0.1, z + oz);
      }
      for (let level = 0; level < 6; level += 1) {
        const y = 0.5 + level * 0.46;
        to.box(paint('sun'), [0.38, 0.04, 0.38], x, y, z);
        for (const oz of [-0.17, 0.17]) {
          to.bar(paint('sun'), 0.03, [x - 0.16, y, z + oz], [x + 0.16, y + 0.46, z + oz]);
        }
      }
      for (const y of [1.7, 2.6]) to.box(paint('ink'), [0.55, 0.08, 0.12], x + 0.4, y, z + 0.08);
      to.ball(kit.lamp(0xffd0b0), 0.08, x, 3.1, z);
      kit.glow(group, x, 3.1, z, 2, 0, 2.1);
      to.box(kit.lamp(), [0.16, 0.1, 0.16], 0.92, 0.14, 0.5);
      kit.glow(group, 0.92, 0.4, 0.5, 1.6, 2.6);
      panes.window(to, 0.22, 0.2, 0.62, 0.3, 0.88);
      to.box(paint('foam'), [0.5, 0.42, 0.34], 0.62, 0.12, 0.7);
      to.box(paint('accent'), [0.56, 0.06, 0.4], 0.62, 0.54, 0.7);
    },
  },

  /** A tower crane with a beam on its hook. */
  crane: {
    height: 5.2,
    build(kit, to, group, panes) {
      const { paint } = kit;
      to.box(paint('stone'), [1.1, 0.5, 1.1], 0, -0.3);
      const mast = 0.17;
      for (const x of [-mast, mast]) {
        for (const z of [-mast, mast]) to.box(paint('sun'), [0.06, 3.9, 0.06], x, 0.2, z);
      }
      for (let level = 0; level < 9; level += 1) {
        const y = 0.25 + level * 0.42;
        const flip = level % 2 ? 1 : -1;
        for (const each of [-mast, mast]) {
          to.bar(paint('sun'), 0.03, [-mast * flip, y, each], [mast * flip, y + 0.42, each]);
          to.bar(paint('sun'), 0.03, [each, y, mast * flip], [each, y + 0.42, -mast * flip]);
        }
      }
      // The arm reaches along x, with its weight behind.
      const arm = to.at(0, 4.1, 0, 0.55);
      arm.box(paint('stone'), [0.46, 0.12, 0.46], 0, -0.02);
      for (const [z, y] of [
        [-0.13, 0.12],
        [0.13, 0.12],
        [0, 0.36],
      ]) {
        arm.box(paint('sun'), [4.2, 0.045, 0.045], 0.95, y, z);
      }
      for (let index = 0; index < 13; index += 1) {
        const x = -1.12 + index * 0.32;
        for (const z of [-0.13, 0.13]) {
          arm.bar(paint('sun'), 0.026, [x, 0.14, z], [x + 0.16, 0.38, 0]);
          arm.bar(paint('sun'), 0.026, [x + 0.32, 0.14, z], [x + 0.16, 0.38, 0]);
        }
      }
      arm.bar(paint('sun'), 0.06, [0, 0.1, 0], [0, 1, 0]);
      arm.bar(paint('ink'), 0.022, [0, 0.98, 0], [2.4, 0.38, 0]);
      arm.bar(paint('ink'), 0.022, [0, 0.98, 0], [-1, 0.38, 0]);
      arm.box(paint('stone'), [0.42, 0.4, 0.4], -0.95, -0.16);
      arm.box(paint('ink'), [0.24, 0.08, 0.3], 1.9, 0.06);
      arm.bar(paint('ink'), 0.018, [1.9, 0.08, 0], [1.9, -1.5, 0]);
      arm.box(paint('ink'), [0.12, 0.14, 0.1], 1.9, -1.6);
      for (const x of [-0.42, 0.42]) {
        arm.bar(paint('ink'), 0.014, [1.9, -1.56, 0], [1.9 + x, -1.9, 0]);
      }
      arm.box(paint('red'), [1.1, 0.12, 0.12], 1.9, -2);
      // The driver's cab.
      arm.box(paint('accent'), [0.42, 0.44, 0.36], 0.32, -0.4, 0.34);
      arm.box(kit.lamp(), [0.3, 0.22, 0.38], 0.4, -0.24, 0.34);
      to.box(paint('paper'), [0.62, 0.44, 0.42], 0.62, 0.02, 0.62);
      to.box(paint('slate'), [0.68, 0.05, 0.48], 0.62, 0.46, 0.62);
      panes.window(to, 0.26, 0.2, 0.62, 0.18, 0.83);
      to.ball(kit.lamp(0xff9a80), 0.07, 0, 5.12, 0);
      kit.glow(group, 0, 5.12, 0, 1.8, 0, 3.3);
    },
  },
};

export function buildLandmark(
  kit: PlaceKit,
  kind: keyof typeof LANDMARKS,
  group: any,
  panes: Panes
): number {
  const { height, build } = LANDMARKS[kind];
  const to = joiner(kit, group);
  build(kit, to, group, panes);
  to.done();
  return height;
}
