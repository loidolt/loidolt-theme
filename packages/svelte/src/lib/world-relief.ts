/**
 * The lie of the land: each kind of island has a landform of its own, made for what happens there,
 * and seats for its buildings that keep it in balance. A seed only changes the details.
 *
 * Everything is drawn for an island with a radius of about 1, seen from above: x to the right, z
 * towards whoever is watching, and the dock on the left or in front. Where the dock is on the right,
 * the island is mirrored.
 */
import { hashSeed, noise, traceContours } from './terrain.js';
import type { WorldPlace } from './types.js';
import type { Waypoint } from './world-paths.js';

export type Seat = readonly [x: number, z: number];

export interface Relief {
  /** How far out the coast lies. 0 is to the right, a quarter turn is towards whoever is watching. */
  coast(turn: number): number;
  /** Layers of land there, on top of the shore. */
  ground(x: number, z: number): number;
  /** How far from the coast the land has its full height: less makes cliffs. */
  slope?: number;
  /** Layers of land right behind the shore. */
  rim?: number;
  /** How much a seed may change. */
  loose?: number;
  /** Where buildings may stand. There are more than usual islands need. */
  seats: readonly Seat[];
  /** Seats that are made for one kind of building, by their place in the list. */
  kept?: Record<string, number>;
  /** No trees above this layer. */
  trees?: number;
}

/** The most layers an island has. */
export const LAYERS = 7;
/** What is 1 in a drawing, next to the span of an island. */
export const UNIT = 0.4;

const ease = (value: number) => {
  const share = Math.min(1, Math.max(0, value));
  return share * share * (3 - 2 * share);
};
/** From 0 to 1 between two values, whichever is larger. */
const from = (start: number, end: number, value: number) => ease((value - start) / (end - start));
/** A round top that runs out on all sides. */
const hill = (x: number, z: number, cx: number, cz: number, wide: number, deep = wide) =>
  Math.exp(-(((x - cx) / wide) ** 2) - ((z - cz) / deep) ** 2);
/** Level on top, with a slope of `edge` around it. */
const mesa = (x: number, z: number, cx: number, cz: number, radius: number, edge = 0.1) =>
  from(radius + edge, radius, Math.hypot(x - cx, z - cz));
/** A cape, or with less than nothing a cove, in the coast. */
const cape = (turn: number, at: number, wide: number, out: number) => {
  const off = Math.atan2(Math.sin(turn - at), Math.cos(turn - at)) / wide;
  return out * Math.exp(-off * off);
};

/** The mountains in the journal: where each stands, how wide it is and how high. */
export const SUMMITS = [
  [-0.46, -0.44, 0.27, 4.3],
  [-0.2, -0.5, 0.2, 3],
  [-0.7, -0.5, 0.18, 2.3],
  [0.2, -0.5, 0.2, 2.7],
  [0.44, -0.45, 0.25, 3.7],
  [0.7, -0.5, 0.18, 2],
] as const;
/** How far out the cover of the journal lies. */
export const journal = (turn: number) =>
  (Math.abs(Math.cos(turn) / 0.95) ** 9 + Math.abs(Math.sin(turn) / 0.75) ** 9) ** (-1 / 9);
/** About how far a point lies from the edge of the cover, wherever that is nearest. */
export const inJournal = (x: number, z: number) =>
  (1 - Math.hypot(x, z) / journal(Math.atan2(z, x))) * WITHIN;
/** How far in its middle is, by that measure. */
export const WITHIN = 0.8;
/** How much of the cover shows around the pages, and where they are as high as elsewhere. */
export const MARGIN = [0.03, 0.12] as const;

export const RELIEFS = {
  /** A crescent of hills around a green that is open to the front. */
  village: {
    coast: (turn) => 0.94 + cape(turn, 1.2, 0.35, -0.1) + cape(turn, 0.1, 0.4, 0.1),
    ground: (x, z) =>
      3.6 * hill(x, z, 0, -0.52, 0.55, 0.26) +
      1.8 * hill(x, z, 0.66, -0.08, 0.24, 0.34) +
      1.4 * hill(x, z, -0.66, -0.12, 0.22, 0.3),
    seats: [
      [0.42, 0.34],
      [-0.44, 0.3],
      [0, -0.3],
      [0.62, -0.12],
      [-0.6, -0.16],
      [0.05, 0.62],
      [0.3, -0.58],
      [-0.3, -0.6],
      [0.74, 0.3],
    ],
  },
  /** A sheltered meadow in a horseshoe of hills, the chapel on one end and a cape for the light. */
  homestead: {
    coast: (turn) =>
      0.93 +
      cape(turn, 2.75, 0.24, 0.2) +
      cape(turn, 2.1, 0.3, -0.08) +
      cape(turn, 0.75, 0.32, -0.08) +
      cape(turn, 0.1, 0.4, 0.08),
    ground: (x, z) => {
      const out = Math.hypot(x, (z - 0.1) * 1.05);
      const back = from(0.3, -0.25, z - Math.abs(x) * 0.25);
      return (
        3 * Math.exp(-(((out - 0.66) / 0.2) ** 2)) * back +
        1.1 * hill(x, z, 0, -0.62, 0.3, 0.2) +
        0.8 * mesa(x, z, 0.56, -0.26, 0.16, 0.12)
      );
    },
    kept: { lighthouse: 0 },
    seats: [
      [-0.86, 0.33],
      [-0.4, -0.3],
      [0.5, 0.5],
      [-0.42, 0.42],
      [0.04, -0.56],
      [0.74, 0.12],
      [-0.7, -0.05],
      [0.3, -0.62],
      [0, 0.62],
    ],
  },
  /** A flat valley with the runway along it, terraces for the workshops around it, a ridge behind. */
  airfield: {
    coast: (turn) => 0.98 + cape(turn, 0.15, 0.5, 0.08) + cape(turn, 2.9, 0.5, 0.08),
    ground: (x, z) => {
      // The terraces bend around the valley.
      const up = -z + 0.42 * x * x;
      return (
        0.5 +
        1.25 * from(-0.02, 0.08, up) +
        1.25 * from(0.36, 0.46, up) +
        1.9 * hill(x, z, 0.06, -0.86, 0.5, 0.17)
      );
    },
    slope: 0.16,
    loose: 0.5,
    kept: { hangar: 0 },
    seats: [
      [0.62, 0.14],
      [-0.34, -0.22],
      [0.3, -0.22],
      [0.02, -0.62],
      [0.6, 0.62],
      [-0.42, 0.68],
      [0.7, -0.24],
      [-0.44, -0.62],
      [0.46, -0.66],
      [0.03, 0.78],
    ],
  },
  /** A mountain with three ridges, and valleys at its foot for the lodges. */
  resort: {
    coast: (turn) => 0.98 + 0.07 * Math.cos(turn * 3 + 0.5),
    ground: (x, z) => {
      const [dx, dz] = [x - 0.02, z + 0.24];
      const out = Math.hypot(dx, dz);
      const ridge = 0.5 + 0.5 * Math.cos(Math.atan2(dz, dx) * 3 - 0.4);
      const near = 1 - out / (0.46 + ridge * 0.24);
      return near > 0 ? 1.8 + near * 4.5 : 0.7 + 1.1 * from(0.24, 0, -near);
    },
    slope: 0.2,
    loose: 0.6,
    kept: { fitness: 0 },
    trees: 4.2,
    seats: [
      // At the foot of the mountain, where everyone passes.
      [-0.06, 0.42],
      [0.62, 0.3],
      [-0.66, 0.1],
      [0.02, 0.8],
      [0.72, -0.22],
      [-0.56, -0.5],
      [0.46, 0.72],
      [0.46, -0.66],
      [-0.44, 0.56],
      [0.0, -0.84],
    ],
  },
  /** A large crater in the middle, high plateaus behind it, and a plain for the animals. */
  cosmos: {
    coast: (turn) => 0.98 + cape(turn, 0.65, 0.42, 0.08) + cape(turn, 3.3, 0.3, 0.07),
    ground: (x, z) => {
      const out = Math.hypot(x, z + 0.02);
      // Open to the front, where the trail goes in.
      const open = 1 - 0.85 * Math.exp(-(((x + 0.1) / 0.16) ** 2)) * from(0, 0.2, z);
      return (
        0.7 +
        1.7 * Math.exp(-(((out - 0.31) / 0.085) ** 2)) * open +
        2.6 * mesa(x, z, 0.58, -0.42, 0.2, 0.12) +
        2.2 * mesa(x, z, -0.52, -0.46, 0.24, 0.12) +
        1.1 * hill(x, z, 0.02, -0.66, 0.4, 0.2)
      );
    },
    slope: 0.17,
    kept: { rocket: 0 },
    seats: [
      [0.58, -0.42],
      [-0.36, 0.52],
      [0.04, -0.68],
      [0.1, 0.66],
      [-0.76, 0.06],
      [0.8, -0.04],
      [-0.2, -0.86],
      [0.34, 0.8],
      [-0.62, 0.36],
    ],
  },
  /** A quarry: benches dug into a hill, with a rough mound beside it to drive over. */
  worksite: {
    coast: (turn) => 0.99 + 0.05 * Math.cos(turn * 4 + 0.6),
    ground: (x, z) => {
      const out = Math.hypot(x * 0.92, z - 0.12);
      const back = from(0.42, -0.1, z);
      return (
        0.5 +
        (1.3 * from(0.34, 0.4, out) + 1.3 * from(0.62, 0.68, out)) * back +
        1.1 * hill(x, z, 0, -0.86, 0.4, 0.16) +
        1.7 * hill(x, z, 0.5, 0.4, 0.17, 0.15)
      );
    },
    slope: 0.17,
    seats: [
      [0.02, -0.52],
      [-0.52, 0.44],
      [0.5, -0.16],
      [-0.54, -0.2],
      [0.12, 0.66],
      [0.44, -0.62],
      [-0.42, -0.66],
      [0.78, 0.2],
      [-0.8, 0.12],
    ],
  },
  /** A lake in a ring of sheets, with the peak behind it. */
  plywood: {
    coast: (turn) => 0.97 + 0.07 * Math.cos(turn * 3 + 1.4) + cape(turn, 0.5, 0.4, 0.06),
    ground: (x, z) => {
      const out = Math.hypot(x, z + 0.04);
      return (
        0.7 +
        1.7 * from(0.72, 0.4, out) +
        3.6 * hill(x, z, 0.12, -0.62, 0.3, 0.2) +
        1.3 * hill(x, z, -0.52, -0.4, 0.2, 0.2)
      );
    },
    slope: 0.2,
    loose: 0.5,
    seats: [
      [0.58, 0.18],
      [-0.56, -0.36],
      [0.12, 0.64],
      [0.56, -0.4],
      [-0.6, 0.12],
      [0.06, -0.66],
      [0.46, 0.62],
      [-0.2, -0.78],
      [0.8, -0.08],
    ],
  },
  /** One round hill, with the road on a level shelf around it. */
  toytown: {
    coast: (turn) => 0.98 + 0.04 * Math.cos(turn * 5 + 0.3),
    ground: (x, z) => {
      const out = Math.hypot(x, z);
      return 0.5 + 1.3 * from(0.72, 0.62, out) + 1.5 * from(0.4, 0.29, out);
    },
    slope: 0.16,
    loose: 0.25,
    seats: [
      [0.76, 0.2],
      [-0.62, -0.48],
      [0.62, -0.48],
      [-0.68, 0.46],
      [0.52, 0.62],
      [-0.82, 0.02],
      [-0.3, 0.8],
      [0.86, -0.14],
      [-0.34, -0.8],
    ],
  },
  /** An open journal: two pages that rise from the fold, and mountains that are drawn on them. */
  campfire: {
    coast: journal,
    ground: (x, z) => {
      const fold = Math.abs(x);
      const page = 0.85 + 1.1 * from(0, 0.26, fold) - 0.3 * from(0.35, 0.9, fold);
      const foot = SUMMITS.map(
        ([cx, cz, wide, high]) => 0.5 * high * from(wide, wide * 0.2, Math.hypot(x - cx, z - cz))
      );
      return (page + Math.max(...foot)) * from(0.06, 0.115, inJournal(x, z));
    },
    slope: 0.09,
    rim: 0.3,
    loose: 0,
    seats: [
      // None of them looks into the mountains.
      [0.34, 0.03],
      [-0.34, 0.03],
      [0, 0.56],
      [0.74, 0.54],
      [-0.74, 0.54],
      [0.16, 0.6],
      [-0.16, 0.6],
      [0.84, 0],
      [-0.84, 0],
    ],
  },
} satisfies Record<string, Relief>;

/** Where something in a drawing lies on its island, and back. */
export interface Frame {
  unit: number;
  /** -1 where the dock is on the right. */
  side: 1 | -1;
}
export const frameOf = (span: number, dockAngle: number): Frame => ({
  unit: span * UNIT,
  side: Math.cos(dockAngle) > 0.2 ? -1 : 1,
});
export const placed = ([x, z]: Seat, { unit, side }: Frame): Waypoint => ({
  x: x * unit * side,
  z: z * unit,
});

/** The layers of land under each point of an island, of which 0 is water. */
export function landOf(
  relief: Relief,
  seed: string,
  frame: Frame,
  /** Where the dock is: there is always a way up from it. */
  dockAngle: number
): (x: number, z: number) => number {
  const key = hashSeed(seed);
  const { slope = 0.22, loose = 1, rim = 0.8 } = relief;
  const [dockX, dockZ] = [Math.cos(dockAngle) * 0.92, Math.sin(dockAngle) * 0.92];
  return (x, z) => {
    const [right, front] = [x / frame.unit, z / frame.unit];
    const turn = Math.atan2(front, right * frame.side);
    const coast =
      relief.coast(turn) +
      (noise(key, Math.cos(turn) * 1.6 + 20, Math.sin(turn) * 1.6 + 20) - 0.5) * 0.14 * loose +
      (noise(key + 1, right * 5 + 40, front * 5 + 40) - 0.5) * (loose && 0.05);
    // No point of it so far out that it would be cut off.
    const inland = Math.min(1.1, coast) - Math.hypot(right, front);
    if (inland < 0) return 0;
    const low = 1 - 0.85 * mesa(right, front, dockX, dockZ, 0.12, 0.32);
    const rough = (noise(key + 2, right * 3 + 60, front * 3 + 60) - 0.5) * 0.7 * loose;
    const high = relief.ground(right * frame.side, front) + rough;
    return Math.min(
      LAYERS + 0.4,
      0.5 + rim * from(0, 0.09, inland) + Math.max(0, high) * from(0, slope, inland) * low
    );
  };
}

/** Where trees grow: in groves, most of them behind, so that nobody has to look past them. */
export function woodsOf(
  { trees = LAYERS }: Relief,
  seed: string,
  { unit }: Frame,
  levelAt: (x: number, z: number) => number
) {
  const key = hashSeed(seed) + 7;
  return (x: number, z: number) => {
    const [right, front] = [x / unit, z / unit];
    const grove = noise(key, right * 2.6 + 30, front * 2.6 + 30);
    const out = Math.hypot(right, front);
    return grove - front * 0.3 + from(0.5, 0.85, out) * 0.12 > 0.6 && levelAt(x, z) < trees;
  };
}

/** The outline of each layer, from the coast up. */
export function outlines(levelAt: (x: number, z: number) => number, span: number) {
  const cells = 64;
  const size = span * 1.1;
  const at = (index: number) => (index / cells) * size - size / 2;
  const grid = Array.from({ length: cells + 1 }, (_, row) =>
    Array.from({ length: cells + 1 }, (_, column) => {
      const rim = row === 0 || column === 0 || row === cells || column === cells;
      return rim ? -1 : levelAt(at(column), at(row));
    })
  );
  const layers = Array.from({ length: LAYERS }, (_, layer) =>
    traceContours(grid, layer + 0.5).map((loop) =>
      loop.map(([x, y]): [number, number] => [at(x), at(y)])
    )
  );
  return layers.filter((loops) => loops.length > 0);
}

/** Something that weighs on an island: the wider, the more. */
interface Load extends Waypoint {
  radius: number;
}
/** How far the middle of everything lies from the middle of the island. */
export function lean(loads: Load[]): number {
  let [x, z, all] = [0, 0, 0];
  for (const load of loads) {
    const weight = load.radius ** 2;
    x += load.x * weight;
    z += load.z * weight;
    all += weight;
  }
  return all ? Math.hypot(x, z) / all : 0;
}

const HIGH: Array<WorldPlace['kind']> = ['lookout', 'observatory', 'dome', 'station'];
const LOW: Array<WorldPlace['kind']> = ['hangar', 'garage', 'bandstand', 'post'];

/**
 * Gives each building a seat, so that nothing is crowded and the island doesn't lean to one side.
 * What stands there anyway counts too. A building with no seat left gets none.
 */
export function seatPlaces(
  { seats, kept = {} }: Pick<Relief, 'seats' | 'kept'>,
  places: Array<{ kind: WorldPlace['kind']; radius: number }>,
  fixed: Load[],
  frame: Frame,
  dock: Waypoint,
  levelAt: (x: number, z: number) => number
): Array<Waypoint | undefined> {
  const spots = seats.map((seat) => placed(seat, frame));
  const levels = spots.map(({ x, z }) => levelAt(x, z));
  const { unit } = frame;
  const fits = (kind: WorldPlace['kind'], seat: number) => {
    const { x, z } = spots[seat];
    if (kept[kind] !== undefined) return kept[kind] === seat ? 0 : 5;
    if (kind === 'lighthouse') return -Math.hypot(x, z) / unit;
    const near = Math.hypot(x - dock.x, z - dock.z) / unit;
    if (kind === 'post') return near * 0.5 + levels[seat] * 0.05;
    const level = levels[seat] * 0.12;
    return HIGH.includes(kind) ? -level : LOW.includes(kind) ? level : 0;
  };
  const taken = places.map((_, index) => (index < seats.length ? index : -1));
  const cost = () => {
    const loads = [...fixed];
    let sum = 0;
    places.forEach(({ kind, radius }, index) => {
      if (taken[index] < 0) return;
      const spot = spots[taken[index]];
      sum += fits(kind, taken[index]);
      for (const other of loads) {
        const gap = (Math.hypot(other.x - spot.x, other.z - spot.z) - other.radius - radius) / unit;
        sum += gap < 0 ? 0.4 - gap * 6 : 0.02 / (gap + 0.05);
      }
      loads.push({ ...spot, radius });
    });
    return sum + (lean(loads) / unit) * 5;
  };
  // Try every change of one building or two, as long as one of them helps.
  let best = cost();
  for (let round = 0; round < 12; round += 1) {
    let better = false;
    for (let index = 0; index < places.length; index += 1) {
      if (taken[index] < 0) continue;
      for (let seat = 0; seat < seats.length; seat += 1) {
        const before = taken[index];
        if (seat === before) continue;
        const other = taken.indexOf(seat);
        taken[index] = seat;
        if (other >= 0) taken[other] = before;
        const now = cost();
        if (now < best - 1e-6) [best, better] = [now, true];
        else {
          taken[index] = before;
          if (other >= 0) taken[other] = seat;
        }
      }
    }
    if (!better) break;
  }
  return taken.map((seat) => spots[seat]);
}
