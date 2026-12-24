import type { WorldPlace } from './types.js';
import {
  BAY,
  CELL,
  COLUMNS,
  ENTRANCE,
  HEIGHT,
  OUT,
  ROWS,
  type HallArea,
  type HallBay,
  type HallPlan,
} from './world-hall-plan.js';
import { joiner, type Joiner, type Turn } from './world-join.js';
import type { PlaceKit, PlacePaint } from './world-places.js';

/*
 * The hall of a place with areas: walls, floor, what things stand on in each area, and a machine by
 * the door that says what is made there. The wall is at z = 0, and people look at it from +z.
 */

/** How far apart faces in one direction have to be, so that they don't shimmer. */
const LAP = 0.012;
/** How far the hall comes towards whoever looks. */
const DEEP = 3.4;
const ACROSS: Turn = [Math.PI / 2, 0, 0];
const ALONG: Turn = [0, 0, Math.PI / 2];

type Look = HallArea['look'];

const WALLS: Record<Look, { above: PlacePaint; below: PlacePaint }> = {
  bench: { above: 'trail', below: 'wood' },
  rack: { above: 'stone', below: 'slate' },
  display: { above: 'paper', below: 'trail' },
  archive: { above: 'bark', below: 'ink' },
};

/** Always the same numbers for the same place, so that a hall never changes. */
const vary = (seed: number, most: number) => {
  const value = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return (value - Math.floor(value)) * most;
};

type Furnish = (
  kit: PlaceKit,
  to: Joiner,
  bay: HallBay,
  seed: number,
  kind: WorldPlace['kind']
) => void;
const columnAt = (column: number) => (column - (COLUMNS - 1) / 2) * CELL;
const LOWEST = ROWS[ROWS.length - 1];

const cardboard = (kit: PlaceKit, to: Joiner, x: number, y: number, z: number, seed: number) => {
  const [w, h] = [0.4 + vary(seed, 0.16), 0.24 + vary(seed + 1, 0.12)];
  to.box(kit.paint('trail', true), [w, h, 0.34], x, y, z, [0, vary(seed + 2, 0.3) - 0.15, 0]);
  to.box(kit.paint('wood', true), [w * 0.2, h + LAP, 0.35], x, y, z, [
    0,
    vary(seed + 2, 0.3) - 0.15,
    0,
  ]);
};

/** For what stands ready where people don't make things: kettlebells and a bottle. */
const kettlebells = (kit: PlaceKit, to: Joiner, x: number, y: number) => {
  const paint = (name: PlacePaint) => kit.paint(name, true);
  for (const [index, size] of [0.13, 0.1].entries()) {
    const at = x - 0.24 + index * 0.27;
    to.ball(paint(index ? 'accent' : 'ink'), size, at, y + size * 0.85, OUT);
    to.add(
      paint(index ? 'accent' : 'ink'),
      new kit.THREE.TorusGeometry(size * 0.62, size * 0.2, 7, 14),
      at,
      y + size * 1.95,
      OUT
    );
  }
  to.rod(paint('lake'), [0.05, 0.05, 0.22, 12], x + 0.24, y, OUT);
  to.rod(paint('foam'), [0.025, 0.035, 0.06, 10], x + 0.24, y + 0.22, OUT);
};

const FURNITURE: Record<Look, Furnish> = {
  bench(kit, to, { filled }, seed, kind) {
    const craft = kind !== 'fitness' && kind !== 'clubhouse';
    const paint = (name: PlacePaint) => kit.paint(name, true);
    // A board for tools behind everything.
    to.box(paint('wood'), [BAY - 0.2, 2.5, 0.04], 0, LOWEST + 0.16, 0.05);
    to.box(paint('sun'), [BAY - 0.02, 0.1, 0.92], 0, LOWEST - 0.1, 0.5);
    to.box(paint('bark'), [BAY - 0.14, 0.12, 0.05], 0, LOWEST - 0.22, 0.86);
    for (const x of [-BAY / 2 + 0.12, BAY / 2 - 0.12]) {
      for (const z of [0.16, 0.84]) {
        to.box(paint('bark'), [0.11, LOWEST - 0.1 - LAP, 0.11], x, 0, z);
      }
    }
    to.box(paint('bark'), [BAY - 0.2, 0.05, 0.6], 0, 0.14, 0.46);
    cardboard(kit, to, -0.6, 0.19, 0.5, seed);
    to.box(paint('red'), [0.42, 0.18, 0.3], 0.1, 0.19, 0.5);
    to.box(paint('ink'), [0.2, 0.04, 0.05], 0.1, 0.37 + LAP, 0.5);
    for (const [index, x] of [0.52, 0.66, 0.8].entries()) {
      const color = (['lake', 'paper', 'leaf'] as const)[index];
      to.rod(paint(color), [0.06, 0.06, 0.17, 9], x, 0.19, 0.5);
    }
    for (const y of ROWS.slice(0, -1)) {
      to.box(paint('sun'), [BAY - 0.24, 0.05, 0.66], 0, y - 0.05, 0.38);
      for (const x of [-0.9, 0.9]) to.bar(paint('ink'), 0.035, [x, y - 0.4, 0.08], [x, y, 0.58]);
    }
    // Shavings, a pencil and a rule in front of what someone is working on.
    for (let index = 0; craft && index < 9; index += 1) {
      const x = vary(seed + index, BAY - 0.4) - BAY / 2 + 0.2;
      const curl = [0.05 + vary(seed + index + 40, 0.05), 0.015, 0.03] as [number, number, number];
      to.box(paint('trail'), curl, x, LOWEST, 0.8 + vary(seed + index + 9, 0.12), [
        0,
        vary(seed + index + 3, 3),
        0,
      ]);
    }
    to.box(paint('red'), [0.22, 0.018, 0.018], -0.1, LOWEST, 0.88, [0, 0.4, 0]);
    to.box(paint('foam'), [0.4, 0.01, 0.045], 0.5, LOWEST, 0.89, [0, -0.12, 0]);
    // Tools where nothing stands yet.
    filled.forEach((taken, cell) => {
      if (taken) return;
      const [x, y] = [columnAt(cell % COLUMNS), ROWS[Math.floor(cell / COLUMNS)]];
      if (!craft) return kettlebells(kit, to, x, y);
      const at = to.at(x, y + 0.12, 0.11);
      at.box(paint('bark'), [0.05, 0.4, 0.04], -0.24, 0);
      at.box(paint('ink'), [0.22, 0.09, 0.07], -0.24, 0.38);
      at.box(paint('red'), [0.06, 0.2, 0.05], 0, 0);
      at.box(paint('foam'), [0.025, 0.3, 0.02], 0, 0.2);
      at.box(paint('lake'), [0.06, 0.18, 0.05], 0.12, 0.02);
      at.box(paint('foam'), [0.025, 0.24, 0.02], 0.12, 0.2);
      at.add(paint('ink'), new kit.THREE.TorusGeometry(0.1, 0.022, 6, 14), 0.32, 0.32, 0);
      at.box(paint('ink'), [0.045, 0.26, 0.03], 0.32, -0.02);
    });
  },

  rack(kit, to, { filled }, seed) {
    const paint = (name: PlacePaint) => kit.paint(name, true);
    for (const x of [-BAY / 2 + 0.07, BAY / 2 - 0.07]) {
      for (const z of [0.08, 0.74]) to.box(paint('lake'), [0.08, 3.2, 0.08], x, 0, z);
      for (let index = 0; index < 5; index += 1) {
        const y = 0.15 + index * 0.6;
        const [near, far] = index % 2 ? [0.7, 0.12] : [0.12, 0.7];
        to.bar(paint('lake'), 0.03, [x, y, near], [x, y + 0.6, far]);
      }
    }
    for (const y of ROWS) {
      for (const z of [0.08, 0.74]) {
        to.box(paint('accent'), [BAY - 0.14, 0.09, 0.06], 0, y - 0.11, z + (z > 0.5 ? 0.03 : 0));
      }
      to.box(paint('wood'), [BAY - 0.16, 0.03, 0.62], 0, y - 0.03, 0.41);
    }
    cardboard(kit, to, -0.62, 0, 0.44, seed);
    cardboard(kit, to, 0.05, 0, 0.42, seed + 5);
    to.box(paint('ink'), [0.5, 0.26, 0.4], 0.66, 0, 0.44);
    to.box(paint('sun'), [0.54, 0.05, 0.44], 0.66, 0.26, 0.44);
    filled.forEach((taken, cell) => {
      if (taken) return;
      const [x, y] = [columnAt(cell % COLUMNS), ROWS[Math.floor(cell / COLUMNS)]];
      cardboard(kit, to, x - 0.14, y, 0.4, seed + cell);
      cardboard(kit, to, x + 0.24, y, 0.4, seed + cell + 7);
    });
  },

  display(kit, to, { filled }, seed) {
    const paint = (name: PlacePaint) => kit.paint(name, true);
    const high = ROWS[0] + 1.02;
    const low = LOWEST - 0.14;
    to.box(paint('wood'), [BAY - 0.04, low, 0.76], 0, 0, 0.39);
    to.box(paint('bark'), [BAY - 0.02, 0.1, 0.8], 0, 0, 0.41);
    to.box(paint('foam'), [BAY - 0.1, high - low - 0.04, 0.05], 0, low, 0.03);
    for (const x of [-BAY / 2 + 0.05, 0, BAY / 2 - 0.05]) {
      to.box(paint('wood'), [0.07, high - low - 0.08, 0.7], x, low, 0.36);
    }
    to.box(paint('wood'), [BAY - 0.02, 0.08, 0.78], 0, high - 0.08, 0.4);
    for (const y of ROWS) {
      to.box(paint('wood'), [BAY - 0.04, 0.05, 0.72], 0, y - 0.1, 0.38);
    }
    const light = kit.lamp(0xffdf9e, 0xffe9bd);
    filled.forEach((taken, cell) => {
      const [x, y] = [columnAt(cell % COLUMNS), ROWS[Math.floor(cell / COLUMNS)]];
      to.box(light, [CELL - 0.3, 0.02, 0.05], x, y + 0.84, 0.62);
      if (taken) {
        to.rod(paint('foam'), [0.33, 0.31, 0.05, 20], x, y - 0.05, OUT);
        return;
      }
      to.rod(paint('leaf'), [0.1, 0.13, 0.2, 9], x, y - 0.05, OUT);
      for (let leaf = 0; leaf < 5; leaf += 1) {
        const turn = leaf * 1.26 + vary(seed + cell, 2);
        to.ball(
          paint('lime'),
          0.13,
          x + Math.cos(turn) * 0.1,
          y + 0.28 + (leaf % 2) * 0.09,
          OUT + Math.sin(turn) * 0.1,
          [0.6, 1.3, 0.6]
        );
      }
    });
  },

  archive(kit, to, { filled }, seed) {
    const paint = (name: PlacePaint) => kit.paint(name, true);
    to.box(paint('ink'), [BAY - 0.04, 3.36, 0.04], 0, 0.02, 0.03);
    for (const x of [-BAY / 2 + 0.05, 0, BAY / 2 - 0.05]) {
      to.box(paint('bark'), [0.09, 3.4, 0.73], x, 0, 0.385);
    }
    for (const y of [...ROWS, LOWEST - 0.48]) {
      to.box(paint('bark'), [BAY - 0.05, 0.05, 0.7], 0, y - 0.05, 0.38);
    }
    to.box(paint('bark'), [BAY + 0.02, 0.1, 0.8], 0, 3.4, 0.4);
    const crate = (x: number, y: number, h: number, name: PlacePaint) => {
      for (const side of [-1, 1]) {
        to.box(paint(name), [0.03, h, 0.56], x + side * 0.42, y, 0.4);
      }
      for (let slat = 0; slat < Math.round(h / 0.09); slat += 1) {
        to.box(paint(name), [0.86, 0.07, 0.025], x, y + slat * 0.09, 0.69);
      }
      to.box(paint('paper'), [0.2, 0.075, 0.012], x, y + 0.02, 0.712);
    };
    // Low in front, so that what is inside shows.
    filled.forEach((taken, cell) => {
      const [x, y] = [columnAt(cell % COLUMNS), ROWS[Math.floor(cell / COLUMNS)]];
      crate(x, y, taken ? 0.12 : 0.45, taken || vary(seed + cell, 1) > 0.5 ? 'wood' : 'trail');
    });
    for (let column = 0; column < COLUMNS; column += 1) {
      crate(columnAt(column), LOWEST - 0.48, 0.36, column % 2 ? 'trail' : 'wood');
    }
  },
};

type Machine = (kit: PlaceKit, to: Joiner) => void;

/** What stands by the door, about 1.7 wide around x = 0, on the floor at y = 0. */
const drillPress: Machine = (kit, to) => {
  const paint = (name: PlacePaint) => kit.paint(name, true);
  to.box(paint('ink'), [0.7, 0.08, 0.6], 0, 0, 0.5);
  to.rod(paint('foam'), [0.07, 0.07, 1.9, 12], 0, 0.08, 0.36);
  to.rod(paint('ink'), [0.3, 0.3, 0.06, 18], 0, 0.95, 0.62);
  to.box(paint('leaf'), [0.36, 0.4, 0.7], 0, 1.62, 0.55);
  to.box(paint('ink'), [0.3, 0.12, 0.6], 0, 2.02, 0.5);
  to.rod(paint('ink'), [0.05, 0.09, 0.2, 10], 0, 1.43, 0.68);
  to.rod(paint('foam'), [0.012, 0.02, 0.26, 8], 0, 1.18, 0.68);
  for (const turn of [0, 2.1, 4.2]) {
    const [y, z] = [1.75 + Math.cos(turn) * 0.26, 0.6 + Math.sin(turn) * 0.26];
    to.bar(paint('foam'), 0.024, [0.22, 1.75, 0.6], [0.22, y, z]);
    to.ball(paint('red'), 0.045, 0.22, y, z);
  }
};

const printer: Machine = (kit, to) => {
  const paint = (name: PlacePaint) => kit.paint(name, true);
  to.box(paint('wood'), [1.5, 0.08, 0.8], 0, 0.74, 0.48);
  for (const x of [-0.66, 0.66])
    for (const z of [0.16, 0.8]) to.box(paint('bark'), [0.08, 0.74 - LAP, 0.08], x, 0, z);
  const at = to.at(-0.12, 0.82, 0.48);
  at.box(paint('ink'), [0.86, 0.12, 0.66]);
  for (const x of [-0.39, 0.39]) at.box(paint('ink'), [0.07, 0.86, 0.09], x, 0.12, -0.1);
  at.box(paint('ink'), [0.85, 0.08, 0.1], 0, 0.98, -0.1);
  at.box(paint('foam'), [0.72, 0.05, 0.05], 0, 0.6, -0.02);
  at.box(paint('accent'), [0.16, 0.18, 0.14], 0.08, 0.53, 0.06);
  at.rod(paint('sun'), [0.008, 0.03, 0.05, 8], 0.08, 0.48, 0.06);
  at.box(paint('slate'), [0.62, 0.03, 0.56], 0, 0.15);
  // Half of a tower that is on its way.
  for (let layer = 0; layer < 9; layer += 1) {
    const r = 0.16 - (layer % 3) * 0.018;
    at.rod(paint('sun'), [r, r, 0.03, 10], 0.02, 0.18 + layer * 0.031, 0.05);
  }
  at.box(kit.lamp(0x9fd8e8, 0x86b9c6), [0.2, 0.06, 0.01], 0.2, 0.03, 0.335);
  for (const [index, x] of [-0.4, 0, 0.4].entries()) {
    const color = (['red', 'sun', 'lake'] as const)[index];
    const spool = to.at(x, 2.5, 0.3);
    spool.rod(paint(color), [0.13, 0.13, 0.14, 16], 0, 0, -0.07, ACROSS);
    for (const z of [-0.08, 0.075]) {
      spool.rod(paint('ink'), [0.2, 0.2, 0.02, 18], 0, 0, z, ACROSS);
    }
    // The label says what is on it.
    spool.rod(paint(color), [0.12, 0.12, 0.02, 16], 0, 0, 0.09, ACROSS);
  }
  to.bar(paint('foam'), 0.03, [-0.72, 2.5, 0.3], [0.72, 2.5, 0.3]);
  for (const x of [-0.68, 0.68]) to.bar(paint('ink'), 0.04, [x, 2.5, 0], [x, 2.5, 0.32]);
};

const tableSaw: Machine = (kit, to) => {
  const { THREE } = kit;
  const paint = (name: PlacePaint) => kit.paint(name, true);
  to.box(paint('leaf'), [0.8, 0.72, 0.62], 0, 0.06, 0.55);
  to.box(paint('ink'), [0.86, 0.08, 0.68], 0, 0, 0.55);
  to.box(paint('foam'), [1.5, 0.06, 0.86], 0, 0.78, 0.55);
  to.box(paint('ink'), [0.05, 0.08, 0.9], 0.42, 0.84, 0.55);
  const blade = new THREE.CylinderGeometry(0.22, 0.22, 0.016, 24).rotateZ(Math.PI / 2);
  to.add(paint('stone'), blade, 0, 0.88, 0.5);
  to.box(paint('sun'), [0.36, 0.05, 0.6], -0.28, 0.84, 0.62);
  to.rod(paint('red'), [0.05, 0.05, 0.05, 12], 0.24, 0.5, 0.87, ACROSS);
  // Boards against the wall.
  for (const [index, x] of [-0.72, -0.52, -0.36, 0.55, 0.74].entries()) {
    const color = (['sun', 'wood', 'trail', 'bark', 'sun'] as const)[index];
    to.box(paint(color), [0.15, 2.3 + vary(index, 0.6), 0.05], x, 0, 0.34, [-0.1, 0, 0]);
  }
};

const testBench: Machine = (kit, to) => {
  const paint = (name: PlacePaint) => kit.paint(name, true);
  to.box(paint('wood'), [1.6, 0.08, 0.8], 0, 0.74, 0.48);
  for (const x of [-0.7, 0.7])
    for (const z of [0.16, 0.8]) to.box(paint('ink'), [0.06, 0.74 - LAP, 0.06], x, 0, z);
  to.box(paint('sky'), [0.7, 0.44, 0.36], -0.34, 0.82, 0.36);
  to.box(paint('ink'), [0.4, 0.3, 0.02], -0.44, 0.89, 0.545);
  const trace = kit.lamp(0x9dffb0, 0x9dffb0);
  const wave = (index: number): Turn => [
    -0.61 + index * 0.034,
    1.04 + Math.sin(index * 1.05) * 0.08,
    0.562,
  ];
  for (let index = 0; index < 10; index += 1) to.bar(trace, 0.012, wave(index), wave(index + 1));
  for (const [index, y] of [0.92, 1.02, 1.12].entries()) {
    to.rod(paint((['sun', 'foam', 'red'] as const)[index]), [0.03, 0.03, 0.03, 10], -0.1, y, 0.54, [
      Math.PI / 2,
      0,
      0,
    ]);
  }
  to.box(paint('leaf'), [0.4, 0.02, 0.28], 0.42, 0.82, 0.55);
  for (const [x, z] of [
    [0.32, 0.5],
    [0.5, 0.6],
    [0.48, 0.47],
  ])
    to.box(paint('ink'), [0.08, 0.03, 0.06], x, 0.84, z);
  // Drawers for a thousand small parts.
  to.box(paint('slate'), [1.4, 0.78, 0.24], 0, 1.7, 0.13);
  for (let row = 0; row < 5; row += 1) {
    for (let column = 0; column < 8; column += 1) {
      const color = vary(row * 8 + column, 1) > 0.75 ? 'sun' : 'foam';
      to.box(paint(color), [0.145, 0.12, 0.03], -0.595 + column * 0.17, 1.74 + row * 0.146, 0.25);
    }
  }
};

const router: Machine = (kit, to) => {
  const paint = (name: PlacePaint) => kit.paint(name, true);
  to.box(paint('slate'), [1.5, 0.12, 0.86], 0, 0.6, 0.52);
  for (const x of [-0.66, 0.66])
    for (const z of [0.18, 0.86]) to.box(paint('ink'), [0.09, 0.6 - LAP, 0.09], x, 0, z);
  to.box(paint('sun'), [1.1, 0.05, 0.6], 0, 0.72, 0.52);
  for (let ring = 0; ring < 4; ring += 1) {
    const round = new kit.THREE.TorusGeometry(0.06 + ring * 0.055, 0.009, 4, 24);
    to.add(paint('bark'), round.rotateX(Math.PI / 2), -0.15, 0.772, 0.54);
  }
  for (const z of [0.14, 0.92]) to.box(paint('ink'), [0.16, 0.6, 0.07], 0.22, 0.72, z);
  to.box(paint('ink'), [0.14, 0.18, 0.84], 0.22, 1.2, 0.53);
  to.box(paint('red'), [0.18, 0.34, 0.18], 0.1, 1.06, 0.56);
  to.rod(paint('foam'), [0.012, 0.03, 0.26, 8], 0.1, 0.82, 0.56);
  to.box(paint('accent'), [0.5, 0.36, 0.05], 0, 2.1, 0.07);
  to.box(kit.lamp(0x9fd8e8, 0x86b9c6), [0.42, 0.28, 0.02], 0, 2.14, 0.1);
};

const propeller: Machine = (kit, to) => {
  const paint = (name: PlacePaint) => kit.paint(name, true);
  for (const side of [-1, 1]) {
    to.box(paint('wood'), [0.86, 0.2, 0.05], side * 0.46, 1.9, 0.14, [side * 0.35, 0, 0]);
    to.box(paint('red'), [0.12, 0.21, 0.06], side * 0.92, 1.9, 0.14, [side * 0.35, 0, 0]);
  }
  to.rod(paint('foam'), [0.13, 0.13, 0.16, 16], 0, 2, 0.08, ACROSS);
  // An engine on its stand.
  to.box(paint('ink'), [0.9, 0.06, 0.7], 0, 0.1, 0.5);
  for (const x of [-0.38, 0.38]) to.box(paint('red'), [0.06, 0.6, 0.06], x, 0.16, 0.4);
  to.rod(paint('stone'), [0.24, 0.24, 0.3, 12], 0, 0.8, 0.36, ACROSS);
  for (let index = 0; index < 7; index += 1) {
    const turn = (index / 7) * Math.PI * 2;
    const out = (far: number): Turn => [Math.sin(turn) * far, 0.8 + Math.cos(turn) * far, 0.52];
    to.bar(paint('foam'), 0.13, out(0.2), out(0.4));
    to.bar(paint('ink'), 0.15, out(0.4), out(0.46));
  }
};

const treadmill: Machine = (kit, to) => {
  const paint = (name: PlacePaint) => kit.paint(name, true);
  to.box(paint('ink'), [1.5, 0.16, 0.66], -0.1, 0.04, 0.72);
  to.box(paint('stone'), [1.3, 0.03, 0.48], -0.12, 0.2, 0.72);
  for (const z of [0.44, 1]) {
    to.bar(paint('foam'), 0.06, [0.5, 0.18, z], [0.66, 1.28, z]);
    to.bar(paint('ink'), 0.05, [0.62, 1.02, z], [0.2, 0.98, z]);
  }
  to.box(paint('ink'), [0.1, 0.34, 0.66], 0.66, 1.2, 0.72, [0, 0, -0.3]);
  to.box(kit.lamp(0x9fd8e8, 0x86b9c6), [0.02, 0.2, 0.42], 0.62, 1.28, 0.72, [0, 0, -0.3]);
  // Weights on the wall.
  for (const [row, y] of [1.8, 2.2].entries()) {
    to.box(paint('ink'), [1.4, 0.04, 0.26], 0, y - 0.1, 0.17);
    for (let index = 0; index < 4; index += 1) {
      const x = -0.5 + index * 0.34;
      const heavy = 0.06 + index * 0.008 - row * 0.012;
      to.rod(paint('foam'), [0.018, 0.018, 0.24, 6], x + 0.12, y - 0.06 + heavy, 0.17, ALONG);
      for (const side of [-0.1, 0.05]) {
        const color = row ? 'accent' : 'stone';
        to.rod(
          paint(color),
          [heavy, heavy, 0.05, 10],
          x + side + 0.05,
          y - 0.06 + heavy,
          0.17,
          ALONG
        );
      }
    }
  }
};

const MACHINES: Partial<Record<WorldPlace['kind'], Machine>> = {
  printworks: printer,
  sawmill: tableSaw,
  station: testBench,
  observatory: testBench,
  cutshop: router,
  hangar: propeller,
  fitness: treadmill,
};

/** The glass of the windows by day. The hall gives it the color of the sky outside. */
export const GLASS = 0xcfe6ea;

/** A room's daylight: a window high in the wall between two areas or beside the door. */
function windowAt(kit: PlaceKit, to: Joiner, x: number, w: number) {
  const paint = (name: PlacePaint) => kit.paint(name, true);
  to.box(paint('foam'), [w + 0.12, 1.12, 0.06], x, 1.75, 0.02);
  to.box(kit.lamp(GLASS), [w, 1, 0.03], x, 1.81, 0.045);
  to.box(paint('foam'), [0.035, 1 - LAP, 0.03], x, 1.81, 0.07);
  to.box(paint('foam'), [w - LAP, 0.035, 0.03], x, 2.3, 0.07);
  to.box(paint('wood'), [w + 0.24, 0.05, 0.16], x, 1.7, 0.08);
}

/** Builds the hall in `group`, step by step: `breathe` lets the page go on in between. */
export async function buildHall(
  kit: PlaceKit,
  kind: WorldPlace['kind'],
  { bays, areas, end }: HallPlan,
  group: any,
  breathe: () => Promise<void>
): Promise<void> {
  const paint = (name: PlacePaint) => kit.paint(name, true);
  const [left, right] = [-ENTRANCE - 0.5, end + 0.6];
  const long = right - left;
  const middle = (left + right) / 2;

  const shell = joiner(kit, group);
  // Floorboards along the hall, with a joint here and there.
  const boards = 9;
  for (let index = 0; index < boards; index += 1) {
    const deep = DEEP / boards;
    const z = (index + 0.5) * deep;
    shell.box(
      paint(index % 3 === 1 ? 'trail' : 'wood'),
      [long, 0.1, deep - 0.012],
      middle,
      -0.1,
      z
    );
  }
  shell.box(paint('bark'), [long, 0.06, DEEP], middle, -0.18, DEEP / 2);
  for (const [x, turn] of [
    [left, 1],
    [right, -1],
  ]) {
    shell.box(paint('trail'), [0.1, HEIGHT, DEEP], x - turn * 0.05, 0, DEEP / 2);
    shell.box(paint('wood'), [0.12, 1 + LAP, DEEP - LAP], x - turn * 0.05, 0, DEEP / 2);
  }
  // Beams overhead, with a rail for the lamps.
  for (let x = left + 0.4; x < right; x += BAY / 2) {
    shell.box(paint('bark'), [0.12, 0.2, DEEP * 0.72], x, HEIGHT - 0.02, DEEP * 0.36);
  }
  shell.box(paint('ink'), [long, 0.04, 0.05], middle, HEIGHT - 0.1, 1.35);
  shell.done(false);
  await breathe();

  const wall = (from: number, to: number, look: Look) => {
    const made = joiner(kit, group);
    const [w, x] = [to - from, (from + to) / 2];
    made.box(paint(WALLS[look].above), [w, HEIGHT, 0.1], x, 0, -0.05);
    made.box(paint(WALLS[look].below), [w - LAP, 1, 0.12], x, 0, -0.045);
    made.box(paint('bark'), [w - 2 * LAP, 0.05, 0.16], x, 1, -0.04);
    made.done(false);
  };
  const inner = joiner(kit, group);
  const gap = (from: number, to: number) => {
    const x = (from + to) / 2;
    // A post where one area ends and the next begins.
    inner.box(paint('bark'), [0.16, HEIGHT + LAP, 0.3], x, 0, 0.1);
    inner.box(paint('accent'), [0.18, 0.12, 0.32], x, 1.5, 0.1);
  };
  areas.forEach(({ from, to, look }, index) => {
    const before = index ? (areas[index - 1].to + from) / 2 : left;
    const after = index + 1 < areas.length ? (to + areas[index + 1].from) / 2 : right;
    wall(before, after, look);
    if (index) gap(areas[index - 1].to, from);
  });

  // The way in and out, and what is made here.
  const door = -ENTRANCE + 0.55;
  inner.box(paint('bark'), [1.16, 2.36, 0.12], door, 0, 0.03);
  inner.box(paint('accent'), [0.96, 2.24, 0.1], door, 0, 0.07);
  for (const y of [0.3, 1.24]) {
    inner.box(paint('bark'), [0.68, 0.72, 0.03], door, y, 0.115);
    inner.box(paint('accent'), [0.6, 0.64, 0.03], door, y + 0.04, 0.125);
  }
  inner.ball(paint('sun'), 0.045, door + 0.38, 1.1, 0.16);
  inner.box(paint('red'), [1.1, 0.02, 0.6], door, 0, 0.62);
  inner.box(kit.lamp(0xffd993, 0xffe2ab), [0.5, 0.12, 0.05], door, 2.5, 0.05);
  windowAt(kit, inner, -0.2, 0.001 + 0.55);
  const machine = MACHINES[kind] ?? drillPress;
  machine(kit, inner.at(-1.18, 0, 0));
  inner.done();
  await breathe();

  for (const [index, bay] of bays.entries()) {
    const made = joiner(kit, group);
    const { look } = areas[bay.area];
    FURNITURE[look](kit, made.at(bay.x, 0, 0), bay, index * 13 + 5, kind);
    // A lamp beside each bay, where it doesn't hang in front of the sign.
    const hung = bay.x + BAY / 2;
    made.bar(paint('ink'), 0.02, [hung, HEIGHT - 0.5, 1.35], [hung, HEIGHT - 0.08, 1.35]);
    made.rod(paint('ink'), [0.2, 0.05, 0.16, 14], hung, HEIGHT - 0.62, 1.35);
    made.rod(kit.lamp(0xffd993, 0xffe2ab), [0.12, 0.12, 0.03, 12], hung, HEIGHT - 0.64, 1.35);
    made.done();
    await breathe();
  }
}
