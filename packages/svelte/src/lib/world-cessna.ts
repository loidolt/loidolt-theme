import type { WorldKit } from './world-vehicles.js';

/**
 * A Cessna 195 on Edo 3430 floats, drawn in metres and scaled down at the end.
 *
 * `s` runs aft from the front of the cowl, `y` up from the keels, `z` to the right wing. The floats
 * lie level, which leaves the body about 5 degrees nose up, as on the water.
 *
 * Published: span 11.02 m, length 8.33 m, wing 20.3 m², NACA 2412, straight taper, no dihedral.
 * The rest was measured in side photos of floatplanes and a three-view, scaled to those figures.
 */
const METRES = 2.16;
/** Quarter chord of the mean wing chord, about where the airplane balances. */
const BALANCE = 1.98;
/** How deep the floats lie in the water at rest, and how the body sits on them. */
export const CESSNA = {
  draught: 0.46 / METRES,
  rigging: 0.087,
  /** Where its landing lights are, how far to either side, and how much they shine down. */
  lights: { x: (BALANCE - 1.58) / METRES, y: 2.66 / METRES, z: 3.2 / METRES, slope: -0.12 },
};

const SPAN = 11.02;
const LEADING = 1.52;
/** The wing root's leading edge, and how far the wing is turned up from the floats. */
const WING_TOP = 2.7;
const WING_TILT = 0.112;
/** From the leading edge to the hinges of ailerons and flaps. */
const HINGE = 1.3;
const TIP = 4.75;
/** The chord at the body, which makes the whole wing the published 218 square feet. */
const ROOT = 2.24;
const AILERON = 3.1;
const TRACK = 1.52;

type Point = [number, number, number];
type Paint = Parameters<WorldKit['paint']>[0] | 'glass';

/** Between the rows of a table, by its first column. */
function between(rows: number[][], at: number): number[] {
  const last = rows.length - 1;
  const next = Math.min(last, Math.max(1, rows.findIndex(([first]) => first >= at) >>> 0));
  const [a, b] = [rows[next - 1], rows[next]];
  const along = Math.min(1, Math.max(0, (at - a[0]) / (b[0] - a[0] || 1)));
  return a.map((value, index) => value + (b[index] - value) * along);
}

/** The body behind the cowl: s, top, bottom, half the width, and how square it is. */
const BODY = [
  [0.7, 2.57, 1.45, 0.56, 2],
  [1.2, 2.59, 1.42, 0.61, 2.3],
  [1.55, 2.67, 1.4, 0.64, 2.8],
  [2.3, 2.72, 1.385, 0.65, 3],
  [3, 2.6, 1.395, 0.64, 2.9],
  [3.7, 2.45, 1.44, 0.57, 2.5],
  [4.8, 2.34, 1.525, 0.455, 2.2],
  [5.8, 2.3, 1.62, 0.355, 2.1],
  [6.8, 2.23, 1.725, 0.24, 2],
  [7.5, 2.16, 1.82, 0.15, 2],
  [8.1, 2.09, 1.98, 0.03, 2],
];
/** On the skin of the body, by the angle from its top. */
function skin(s: number, angle: number, out = 0): Point {
  const [, top, bottom, half, square] = between(BODY, s);
  const round = (value: number) => Math.sign(value) * Math.abs(value) ** (2 / square);
  const high = (top - bottom) / 2;
  return [
    s,
    bottom + high + (high + out) * round(Math.cos(angle)),
    (half + out) * round(Math.sin(angle)),
  ];
}
/** The angle at which the skin is at a height. */
function angleAt(s: number, y: number) {
  const [, top, bottom, , square] = between(BODY, s);
  const up = Math.min(1, Math.max(-1, (2 * y - top - bottom) / (top - bottom)));
  return Math.acos(Math.sign(up) * Math.abs(up) ** (square / 2));
}

/** Half the thickness and the camber line of a NACA 2412, for a chord of 1. */
function airfoil(x: number) {
  const thick =
    0.6 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x ** 2 + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  const camber = x < 0.4 ? 0.125 * (0.8 * x - x * x) : 0.0556 * (0.2 + 0.8 * x - x * x);
  return [camber + thick, camber - thick];
}
/** Where the wing begins and ends at a distance from the middle. */
function chordAt(z: number) {
  const out = Math.max(0, z - 0.65) / (TIP - 0.65);
  const chord = ROOT - 0.7 * Math.min(1, out);
  const round = 1 - Math.sqrt(Math.max(0, 1 - (Math.max(0, z - TIP) / (SPAN / 2 - TIP)) ** 2));
  return [0.42 * chord * round, chord - 0.58 * chord * round];
}
/** On the wing, `x` metres behind the straight line of its leading edge. */
function wingAt(x: number, z: number, side: 0 | 1, out = 0): Point {
  const [from, to] = chordAt(Math.abs(z));
  const chord = Math.max(0.001, to - from);
  const along = Math.min(1, Math.max(0, (x - from) / chord));
  // It gets thinner outward but stays level on top, so its middle rises a little.
  const rise = 0.08 * (ROOT - chordAt(Math.min(Math.abs(z), TIP))[1]);
  const y = airfoil(along)[side] * chord + rise + (side ? -out : out);
  const [level, steep] = [Math.cos(WING_TILT), Math.sin(WING_TILT)];
  return [LEADING + x * level + y * steep, WING_TOP + y * level - x * steep, z];
}

export function buildCessna({ THREE, mesh, paint, lamp, signal }: WorldKit) {
  const glass = lamp();

  /** Something that is one mesh for each paint, however many pieces it has. */
  function part(hinge: Point = [BALANCE, 0, 0]) {
    const paints = new Map<Paint, number[]>();
    const triangle = (name: Paint, ...corners: Point[]) => {
      if (!paints.has(name)) paints.set(name, []);
      for (const [s, y, z] of corners) {
        paints
          .get(name)!
          .push((hinge[0] - s) / METRES, (y - hinge[1]) / METRES, (z - hinge[2]) / METRES);
      }
    };
    /** A surface through rows of points: seen from outside, rows go right and points go down. */
    const sheet = (name: Paint, rows: Point[][], flip = false) => {
      for (let row = 0; row + 1 < rows.length; row += 1) {
        for (let at = 0; at + 1 < rows[row].length; at += 1) {
          const [a, b] = [rows[row][at], rows[row][at + 1]];
          const [c, d] = [rows[row + 1][at], rows[row + 1][at + 1]];
          if (flip) {
            triangle(name, a, c, b);
            triangle(name, b, c, d);
          } else {
            triangle(name, a, b, c);
            triangle(name, b, d, c);
          }
        }
      }
    };
    /** Closes a flat outline. */
    const cap = (name: Paint, ring: Point[], flip = false) => {
      for (let at = 1; at + 1 < ring.length; at += 1) {
        if (flip) triangle(name, ring[0], ring[at + 1], ring[at]);
        else triangle(name, ring[0], ring[at], ring[at + 1]);
      }
    };
    /** Takes in a shape of three.js that is drawn in s, y, z. */
    const shape = (name: Paint, made: any) => {
      const flat = made.index ? made.toNonIndexed() : made;
      const { position } = flat.attributes;
      const corner = (at: number): Point => [
        position.getX(at),
        position.getY(at),
        position.getZ(at),
      ];
      // s runs against x, so every triangle turns round.
      for (let at = 0; at < position.count; at += 3) {
        triangle(name, corner(at), corner(at + 2), corner(at + 1));
      }
      made.dispose();
      if (flat !== made) flat.dispose();
    };
    /** A round bar from one point to another. */
    const bar = (name: Paint, from: Point, to: Point, radius: number, sides = 6, flat = 1) => {
      const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
      const way = b.clone().sub(a);
      const made = new THREE.CylinderGeometry(radius, radius, way.length(), sides, 1);
      made.scale(1, 1, flat);
      made.applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())
      );
      made.translate(...a.add(b).multiplyScalar(0.5).toArray());
      shape(name, made);
    };
    /** A thin plate with worn edges, upright at a `z` or lying at a height. */
    const plate = (name: Paint, outline: number[][], thick: number, at: number, lying = false) => {
      const made = new THREE.ExtrudeGeometry(
        new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))),
        {
          depth: thick * 0.3,
          bevelThickness: thick * 0.35,
          bevelSize: thick * 1.2,
          bevelOffset: -thick * 1.2,
          bevelSegments: 1,
        }
      );
      made.translate(0, 0, -thick * 0.15);
      if (lying) made.rotateX(Math.PI / 2);
      made.translate(0, lying ? at : 0, lying ? 0 : at);
      shape(name, made);
    };
    const finish = () => {
      const group = new THREE.Group();
      group.position.set((BALANCE - hinge[0]) / METRES, hinge[1] / METRES, hinge[2] / METRES);
      for (const [name, points] of paints) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
        geometry.computeVertexNormals();
        group.add(mesh(geometry, name === 'glass' ? glass : paint(name)));
      }
      return group;
    };
    return { triangle, sheet, cap, shape, bar, plate, finish };
  }

  const mirrored = (points: Point[]): Point[] => points.map(([s, y, z]) => [s, y, -z]);
  const airframe = part();

  // ---------- Body ----------
  // Its facets end where its colours do, so that nothing has to be laid over them.
  const LINES = [
    // s, top and bottom of the windows, top and bottom of the stripe.
    [0.7, 2.44, 2.32, 2.24, 2],
    [1.38, 2.46, 2.31, 2.24, 1.96],
    [1.6, 2.47, 2.25, 2.17, 1.95],
    [2.3, 2.46, 2.16, 2.08, 1.92],
    [3.3, 2.32, 2.11, 2.02, 1.92],
    [4.4, 2.24, 2.1, 2.03, 1.94],
    [5.8, 2.17, 2.1, 2.05, 1.98],
    [7.4, 2.1, 2.05, 2.02, 2],
    [8.1, 2.06, 2.05, 2.04, 2.03],
  ];
  /** Half a ring round the body, from the top to the bottom. */
  const ring = (stop: number | number[]) => {
    const at = (row: number) => (typeof stop === 'number' ? stop : stop[Math.min(row, 3)]);
    const line = (row: number) => angleAt(at(row), between(LINES, at(row))[row - 1]);
    const [top, low] = [line(2), line(5)];
    const turns = [0, top * 0.55, top, line(3), line(4), low, (low + Math.PI) / 2, Math.PI];
    return turns.map((turn, row) => skin(at(row), turn));
  };
  /** The glass wraps round the front of the cabin: further back at its sides, and it leans. */
  const [sill, brow] = [
    [1.18, 1.22, 1.32, 1.4],
    [1.56, 1.54, 1.48, 1.44],
  ];
  const NOSE: Paint[] = ['accent', 'accent', 'accent', 'accent', 'accent', 'paper', 'paper'];
  const SCREEN: Paint[] = ['glass', 'glass', 'glass', 'accent', 'accent', 'paper', 'paper'];
  const CABIN: Paint[] = ['paper', 'paper', 'glass', 'paper', 'accent', 'paper', 'paper'];
  const PLAIN: Paint[] = ['paper', 'paper', 'paper', 'paper', 'accent', 'paper', 'paper'];
  const sections: Array<[number | number[], Paint[]]> = [
    [0.7, NOSE],
    [sill, SCREEN],
    [brow, PLAIN],
    [1.56, CABIN],
    [2.04, PLAIN],
    [2.13, CABIN],
    [2.62, PLAIN],
    [2.71, CABIN],
    [3.3, PLAIN],
    [4.4, PLAIN],
    [5.8, PLAIN],
    [7.4, Array(7).fill('paper')],
    [8.1, []],
  ];
  const rings = sections.map(([stop]) => ring(stop));
  for (const [section, [, colours]] of sections.entries()) {
    for (const [row, colour] of colours.entries()) {
      const panel = [rings[section], rings[section + 1]].map((each) => each.slice(row, row + 2));
      airframe.sheet(colour, panel, true);
      airframe.sheet(colour, panel.map(mirrored));
    }
  }

  // ---------- Engine ----------
  // Turned round the engine's axis, which points up with the body.
  const [axisS, axisY] = [0.68, 2.015];
  const tilted = (made: any) => made.rotateZ(-CESSNA.rigging).translate(axisS, axisY, 0);
  const COWL = [
    [0.33, 0.1],
    [0.37, 0],
    [0.5, 0.14],
    [0.58, 0.42],
    [0.58, 0.64],
  ];
  const turned = (points: number[][], from = 0, to = 2 * Math.PI, sides = 12) => {
    const made = new THREE.LatheGeometry(
      points.map(([radius, s]) => new THREE.Vector2(radius, s - axisS)),
      sides,
      from,
      to - from
    );
    // The lathe turns round y: that becomes s, with its start at the bottom.
    return tilted(made.rotateZ(-Math.PI / 2));
  };
  // White below, the colour of the nose above.
  const seam = Math.PI;
  airframe.shape('accent', turned(COWL, seam, seam + Math.PI, 6));
  airframe.shape('paper', turned(COWL, seam + Math.PI, seam + 2 * Math.PI, 6));
  airframe.shape(
    'ink',
    turned([
      [0.58, 0.64],
      [0.5, 0.78],
    ])
  );
  airframe.shape(
    'ink',
    turned([
      [0.001, 0.2],
      [0.36, 0.2],
      [0.33, 0.1],
    ])
  );
  for (let cylinder = 0; cylinder < 7; cylinder += 1) {
    const made = new THREE.BoxGeometry(0.12, 0.24, 0.12).translate(0, 0.21, 0);
    made.rotateX((cylinder / 7) * 2 * Math.PI).translate(0.14 - axisS, 0, 0);
    airframe.shape('stone', tilted(made));
  }

  const hub: Point = [-0.1, axisY + 0.81 * Math.sin(CESSNA.rigging), 0];
  const spinning = part(hub);
  // Two blades that twist, with a painted tip.
  const BLADE = [
    [0.05, 0.05, 0.04, 1.1],
    [0.55, 0.125, 0.025, 0.6],
    [0.98, 0.115, 0.018, 0.4],
    [1.18, 0.07, 0.012, 0.32],
  ];
  for (const way of [1, -1]) {
    const blade = BLADE.map(([out, wide, thick, twist]) =>
      [0, 1, 2, 3, 4].map((corner): Point => {
        const turn = (corner * Math.PI) / 2;
        const [across, through] = [Math.cos(turn) * wide, Math.sin(turn) * thick];
        const [flat, steep] = [Math.cos(twist), Math.sin(twist)];
        return [
          hub[0] + across * steep + through * flat,
          hub[1] + out * way,
          (across * flat - through * steep) * way,
        ];
      })
    );
    spinning.sheet('stone', blade.slice(0, 3));
    spinning.sheet('accent', blade.slice(2));
    spinning.cap('accent', blade[3].slice(0, 4), true);
  }
  const boss = new THREE.CylinderGeometry(0.05, 0.12, 0.28, 6).rotateZ(Math.PI / 2);
  spinning.shape('stone', boss.translate(hub[0] - 0.005, hub[1], 0));

  // ---------- Wing ----------
  const CUTS = [0, 0.06, 0.45, HINGE];
  const slice = (z: number, stops: number[]) => {
    const [from, to] = chordAt(Math.abs(z));
    const at = stops.map((x) => Math.min(to, Math.max(from, from + x * ((to - from) / to))));
    return [
      ...[...at].reverse().map((x) => wingAt(x, z, 0)),
      ...at.slice(1).map((x) => wingAt(x, z, 1)),
    ];
  };
  const whole = (z: number) => slice(z, [...CUTS, chordAt(z)[1]]);
  for (const side of [1, -1]) {
    const flip = side < 0;
    const at = (z: number) => z * side;
    airframe.sheet('paper', [whole(0), whole(at(0.65)), whole(at(AILERON))], !flip);
    airframe.sheet('paper', [slice(at(AILERON), CUTS), slice(at(TIP), CUTS)], !flip);
    // The round tip.
    const tip = [TIP, 5.15, 5.4, SPAN / 2].map((z) => whole(at(z)));
    airframe.sheet('accent', tip, !flip);
    // What the aileron leaves open.
    airframe.sheet(
      'ink',
      [AILERON, TIP].map((z) => [wingAt(HINGE, at(z), 1), wingAt(HINGE, at(z), 0)]),
      !flip
    );
    for (const [z, inner] of [
      [AILERON, true],
      [TIP, false],
    ] as const) {
      const end = chordAt(z)[1];
      const gap = [wingAt(HINGE, at(z), 0), wingAt(end, at(z), 0), wingAt(HINGE, at(z), 1)];
      airframe.cap('paper', gap, inner === flip);
    }
  }
  const middle = (x: number, z: number): Point => {
    const [a, b] = [wingAt(x, z, 0), wingAt(x, z, 1)];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z];
  };
  /** Turns round the line of its hinge, which is square to the body. */
  const [ailerons, flaps] = [[-1, 1] as const, [-1, 1] as const].map((sides, kind) =>
    sides.map((side) => {
      const inner = kind ? 0.72 : AILERON + 0.008;
      const outer = kind ? AILERON - 0.05 : TIP - 0.008;
      const hinge = kind ? wingAt(HINGE, 0.7, 1) : middle(HINGE, (inner + outer) / 2);
      const moving = part([hinge[0], hinge[1], 0]);
      const rows = [inner, outer].map((z): Point[] => {
        const end = chordAt(z)[1];
        const across = z * side;
        return kind
          ? [
              wingAt(HINGE, across, 1, 0),
              wingAt(HINGE, across, 1, 0.012),
              wingAt(HINGE + 0.38, across, 1, 0.012),
              wingAt(HINGE + 0.38, across, 1, 0),
              wingAt(HINGE, across, 1, 0),
            ].reverse()
          : ([
              wingAt(HINGE + 0.004, across, 1),
              wingAt(HINGE + 0.004, across, 0),
              wingAt(end, across, 0),
              wingAt(HINGE + 0.004, across, 1),
            ].reverse() as Point[]);
      });
      // In the accent colour, like the rudder, so that they show from behind when they move.
      const colour = kind ? 'paper' : 'accent';
      moving.sheet(colour, rows, side > 0);
      moving.cap(colour, rows[0].slice(0, -1), side < 0);
      moving.cap(colour, rows[1].slice(0, -1), side > 0);
      return moving.finish();
    })
  );
  // ---------- Tail ----------
  airframe.plate(
    'paper',
    [
      [5.7, 2.22],
      [6.5, 2.48],
      [6.85, 2.78],
      [7.09, 3.155],
      [7.476, 3.155],
      [7.476, 2.1],
      [6.6, 2.1],
    ],
    0.07,
    0
  );
  const rudder = part([7.47, 2.1, 0]);
  const RUDDER = [
    [7.48, 2.15],
    [7.48, 3.17],
    [7.1, 3.17],
    [7.28, 3.3],
    [7.55, 3.32],
    [7.85, 3.13],
    [8.08, 2.66],
    [8.13, 2.15],
  ];
  rudder.plate('accent', RUDDER, 0.06, 0);

  const elevator = part([7.55, 2.13, 0]);
  /** Lies level but for a little lift at its nose. */
  const level = 2.13;
  for (const side of [-1, 1]) {
    const out = (outline: number[][]) => {
      const turned = outline.map(([s, z]) => [s, z * side]);
      return side > 0 ? turned : turned.reverse();
    };
    airframe.plate(
      'paper',
      out([
        [6.62, 0.12],
        [7.04, 1.4],
        [7.28, 1.72],
        [7.54, 1.72],
        [7.54, 0.1],
      ]),
      0.055,
      level,
      true
    );
    elevator.plate(
      'accent',
      out([
        [7.543, 0.17],
        [7.543, 1.72],
        [7.86, 1.58],
        [8.08, 1.05],
        [7.98, 0.4],
      ]),
      0.05,
      level,
      true
    );
    // The extra fins that a 195 needs with floats.
    airframe.plate(
      'paper',
      [
        [6.96, 2.12],
        [7.1, 2.54],
        [7.42, 2.68],
        [7.68, 2.48],
        [7.7, 2.08],
        [7.46, 1.82],
        [7.12, 1.83],
      ],
      0.04,
      1.75 * side
    );
  }

  // ---------- Floats ----------
  // s, deck, chine, keel, half the beam. The step is where two lie together.
  const HULL = [
    [-0.78, 0.56, 0.5, 0.46, 0.1],
    [-0.5, 0.68, 0.4, 0.3, 0.25],
    [0.5, 0.78, 0.23, 0.08, 0.39],
    [2.1, 0.765, 0.15, 0, 0.4],
    [2.1, 0.765, 0.205, 0.07, 0.395],
    [5.12, 0.67, 0.49, 0.41, 0.19],
  ];
  const waterRudders: any[] = [];
  for (const side of [-1, 1]) {
    const middleZ = TRACK * side;
    const across = (row: number[], from: number, to: number) => {
      const [s, deck, chine, keel, half] = row;
      const points: Point[] = [
        [s, deck + half * 0.12, 0],
        [s, deck, half * 0.72],
        [s, chine, half],
        [s, keel, 0],
      ];
      return points.slice(from, to).map(([a, b, z]): Point => [a, b, z]);
    };
    const shifted = (points: Point[], mirror: 1 | -1) =>
      points.map(([s, y, z]): Point => [s, y, middleZ + z * mirror]);
    for (const mirror of [1, -1] as const) {
      const lay = (name: Paint, rows: number[][], from: number, to: number) =>
        airframe.sheet(
          name,
          rows.map((row) => shifted(across(row, from, to), mirror)),
          mirror > 0
        );
      // Rubber on the bow, metal above the chine, dark paint below it.
      lay('ink', HULL.slice(0, 2), 0, 4);
      lay('paper', HULL.slice(1), 0, 3);
      lay('slate', HULL.slice(1), 2, 4);
      airframe.cap('ink', shifted(across(HULL[0], 0, 4), mirror), mirror < 0);
      airframe.cap('paper', shifted(across(HULL[5], 0, 4), mirror), mirror > 0);
    }

    // Struts: a V from the front fitting, and one from the rear that meets it on the deck.
    const foot = 1.4 * side;
    const [front, rear]: Point[] = [
      [1.41, 1.5, 0.45 * side],
      [2.72, 1.44, 0.45 * side],
    ];
    airframe.bar('stone', front, [0.99, 0.79, foot], 0.06, 5);
    airframe.bar('stone', front, [2.25, 0.77, foot], 0.06, 5);
    airframe.bar('stone', rear, [2.38, 0.77, foot], 0.06, 5);
    const pivot: Point = [5.16, 0.62, middleZ];
    const water = part(pivot);
    water.plate(
      'stone',
      [
        [5.13, 0.68],
        [5.24, 0.68],
        [5.46, 0.44],
        [5.32, 0.21],
        [5.13, 0.28],
      ],
      0.04,
      middleZ
    );
    const made = water.finish();
    // Up and down first, then left and right.
    made.rotation.order = 'YZX';
    waterRudders.push(made);
  }
  for (const s of [0.99, 2.32]) {
    airframe.bar('stone', [s, 0.81, -1.36], [s, 0.81, 1.36], 0.06, 5);
  }

  // ---------- All together ----------
  const plane = new THREE.Group();
  const body = airframe.finish();
  const propeller = new THREE.Group();
  const blades = spinning.finish();
  propeller.position.copy(blades.position);
  // The axis stays with the engine, and the blades turn round it.
  propeller.rotation.z = CESSNA.rigging;
  blades.position.set(0, 0, 0);
  propeller.add(blades);
  const moving = { rudder: rudder.finish(), elevator: elevator.finish() };
  plane.add(body, propeller, ...ailerons, ...flaps, ...Object.values(moving), ...waterRudders);

  // ---------- Lights ----------
  const light = ([s, y, z]: Point, color: number, size: number, more: object = {}) =>
    signal(plane, {
      ...{ x: (BALANCE - s) / METRES, y: y / METRES, z: z / METRES, color, size },
      ...more,
    });
  // As the rules have it: red on the left and green on the right, each from straight ahead to 110
  // degrees, and white over the 140 degrees behind that are left. From close by in front, a little
  // past the middle still has to show both.
  const ahead = (110 / 180) * Math.PI;
  const across = 0.2;
  const position = [
    light([2.2, 2.62, -SPAN / 2], 0xff3b30, 0.6, {
      facing: (across - ahead) / 2,
      arc: ahead + across,
    }),
    light([2.2, 2.62, SPAN / 2], 0x2fe070, 0.6, {
      facing: (ahead - across) / 2,
      arc: ahead + across,
    }),
    light([8.13, 2.02, 0], 0xffffff, 0.5, { facing: Math.PI, arc: Math.PI * 2 - ahead * 2 }),
  ];
  const beacon = light([7.4, 3.36, 0], 0xff3b30, 0.8, { always: true });
  const landing = [-1, 1].map((side) => {
    const { x, y, z } = CESSNA.lights;
    return light([BALANCE - x * METRES, y * METRES, side * z * METRES], 0xfff1d6, 1.1, {
      arc: 2.2,
    });
  });
  let pulse = 0;

  let raised = 0;
  return {
    plane,
    /** Moves what moves. `down` is how far the water rudders are let down, 0 to 1. */
    pose(
      {
        aileron = 0,
        elevator: pull = 0,
        rudder: yaw = 0,
        flaps: drop = 0,
      }: { aileron?: number; elevator?: number; rudder?: number; flaps?: number },
      down: number
    ) {
      raised = 1 - Math.min(1, Math.max(0, down));
      // About half as far again as on the real one, to be seen from the camera behind it. Ailerons
      // go further up than down.
      const roll = (way: number) => way * (way < 0 ? 0.55 : 0.4);
      ailerons[0].rotation.z = roll(aileron);
      ailerons[1].rotation.z = roll(-aileron);
      moving.elevator.rotation.z = -pull * 0.65;
      moving.rudder.rotation.y = yaw * 0.6;
      for (const flap of flaps) flap.rotation.z = drop * 0.785;
      for (const each of waterRudders)
        each.rotation.set(0, yaw * 0.5 * (1 - raised), -raised * 1.9);
    },
    /**
     * Switches its lights. The beacon comes and goes slowly and softly, because flashing light is a
     * danger to some people, and stays on when no time goes by.
     */
    light(running: boolean, down: number, seconds: number) {
      pulse += seconds;
      for (const each of position) each.on = running ? 1 : 0;
      beacon.on = running ? (seconds ? 0.1 + 0.9 * Math.max(0, Math.sin(pulse * 2)) ** 0.7 : 1) : 0;
      for (const each of landing) each.on = down;
    },
    /** Turns the propeller on by an angle. */
    spin(angle: number) {
      blades.rotation.x += angle;
    },
  };
}
