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
export const CESSNA = { draught: 0.46 / METRES, rigging: 0.087 };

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

export function buildCessna({ THREE, mesh, paint, lamp, glow }: WorldKit) {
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

  const range = (from: number, to: number, steps: number) =>
    Array.from({ length: steps + 1 }, (_, step) => from + ((to - from) * step) / steps);
  const mirrored = (points: Point[]): Point[] => points.map(([s, y, z]) => [s, y, -z]);
  const airframe = part();

  // ---------- Body ----------
  const around = range(0, Math.PI, 9);
  /** Lies on the skin on both sides, from one height to another along the body. */
  const patch = (name: Paint, stops: number[], from: Edge, to: Edge, rows = 3, out = 0.012) => {
    // Bent wherever the body is, so that it never dips under it.
    const bends = BODY.map(([s]) => s).filter((s) => s > stops[0] && s < stops.at(-1)!);
    const lines = [...new Set([...stops, ...bends])]
      .sort((a, b) => a - b)
      .map((s) => {
        const [high, low] = [angle(from, s), angle(to, s)];
        return range(high, low, rows).map((turn) => skin(s, turn, out));
      });
    airframe.sheet(name, lines, true);
    airframe.sheet(name, lines.map(mirrored));
  };
  /** Heights along the body, or the angles themselves. */
  type Edge = number[][] | ((s: number) => number);
  const angle = (edge: Edge, s: number) => {
    if (typeof edge === 'function') return edge(s);
    const [, y] = between(edge, s);
    return angleAt(s, y);
  };
  const ribs = BODY.map(([s]) => around.map((turn) => skin(s, turn)));
  airframe.sheet('paper', ribs, true);
  airframe.sheet('paper', ribs.map(mirrored));

  // The colour over the nose, which runs out in a stripe under the windows.
  const nose = [0.7, 0.95, 1.2, 1.24, 1.28, 1.33, 1.38, 1.44, 1.6, 2, 2.6, 3.3, 4.2, 5.2, 6.2, 7.3];
  const sill: Edge = [
    [1.38, 2.27],
    [1.6, 2.17],
    [2, 2.1],
    [2.6, 2.05],
    [3.3, 2.02],
    [4.2, 2.03],
    [7.3, 2.05],
  ];
  /** How far round the windshield goes, and where it meets the cowl from its middle to its end. */
  const wrap = angleAt(1.4, 2.3);
  const base = (part: number) => 1.22 + 0.16 * part ** 2;
  const over = (s: number) => {
    if (s > 1.38) return angle(sill, s);
    return s > 1.22 ? Math.max(0, Math.sqrt((s - 1.22) / 0.16) - 0.12) * wrap : 0;
  };
  const under = [
    [0.7, 2.0],
    [1.4, 1.96],
    [2.6, 1.92],
    [3.3, 1.92],
    [4.2, 1.95],
    [7.3, 2.03],
  ];
  patch('accent', nose, over, under, 7);
  const thread = (drop: number): Edge => under.map(([s, y]) => [s, y - drop]);
  patch('accent', nose.slice(7), thread(0.045), thread(0.075), 1);

  // Windshield: it wraps round the cabin, from the cowl to the wing.
  const panes = range(0.04, 1, 5);
  const post = (part: number) => 1.56 - 0.13 * part ** 2;
  const screen = panes.map((part) => {
    return range(base(part), post(part), 3).map((s) => skin(s, wrap * part, 0.024));
  });
  airframe.sheet('glass', screen);
  airframe.sheet('glass', screen.map(mirrored), true);
  // Four windows on each side; the last one ends round.
  const windows: Array<[number, number, number][]> = [
    [
      [1.5, 2.25, 2.28],
      [1.58, 2.23, 2.44],
      [1.68, 2.22, 2.49],
      [1.86, 2.21, 2.47],
      [1.93, 2.31, 2.45],
    ],
    [
      [1.98, 2.2, 2.27],
      [2.03, 2.17, 2.37],
      [2.1, 2.16, 2.43],
      [2.4, 2.13, 2.42],
      [2.5, 2.14, 2.2],
    ],
    [
      [2.52, 2.33, 2.39],
      [2.57, 2.21, 2.4],
      [2.65, 2.11, 2.39],
      [2.82, 2.1, 2.38],
      [2.86, 2.13, 2.35],
    ],
    [
      [2.9, 2.13, 2.33],
      [2.95, 2.09, 2.35],
      [3.1, 2.07, 2.34],
      [3.24, 2.09, 2.29],
      [3.33, 2.15, 2.21],
    ],
  ];
  for (const pane of windows) {
    const low: Edge = pane.map(([s, y]) => [s, y]);
    const high: Edge = pane.map(([s, , y]) => [s, y]);
    patch(
      'glass',
      pane.map(([s]) => s),
      high,
      low,
      2
    );
  }

  // ---------- Engine ----------
  // Turned round the engine's axis, which points up with the body.
  const [axisS, axisY] = [0.68, 2.015];
  const tilted = (made: any) => made.rotateZ(-CESSNA.rigging).translate(axisS, axisY, 0);
  const COWL = [
    [0.34, 0.07],
    [0.36, 0],
    [0.45, 0.11],
    [0.535, 0.34],
    [0.57, 0.56],
    [0.57, 0.65],
  ];
  const turned = (points: number[][], from = 0, to = 2 * Math.PI, sides = 20) => {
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
  airframe.shape('accent', turned(COWL, seam, seam + Math.PI, 10));
  airframe.shape('paper', turned(COWL, seam + Math.PI, seam + 2 * Math.PI, 10));
  airframe.shape(
    'ink',
    turned([
      [0.57, 0.65],
      [0.556, 0.66],
      [0.568, 0.705],
      [0.535, 0.76],
    ])
  );
  airframe.shape(
    'ink',
    turned(
      [
        [0.001, 0.2],
        [0.36, 0.2],
        [0.34, 0.07],
      ],
      0,
      2 * Math.PI,
      14
    )
  );
  // The oil cooler's slot in its chin.
  airframe.shape(
    'ink',
    turned(
      [
        [0.375, -0.006],
        [0.42, 0.05],
      ],
      Math.PI / 2 - 0.38,
      Math.PI / 2 + 0.38,
      4
    )
  );
  // The bumps over the rocker boxes, two for each of the seven cylinders.
  for (let bump = 0; bump < 14; bump += 1) {
    const turn = ((bump + 0.5) / 14) * 2 * Math.PI;
    const made = new THREE.SphereGeometry(1, 6, 4).scale(0.1, 0.05, 0.05);
    made.translate(0.32 - axisS, Math.cos(turn) * 0.53, Math.sin(turn) * 0.53);
    airframe.shape(Math.cos(turn) > 0 ? 'accent' : 'paper', tilted(made));
  }
  for (let cylinder = 0; cylinder < 7; cylinder += 1) {
    const made = new THREE.CylinderGeometry(0.055, 0.065, 0.2, 6).translate(0, 0.23, 0);
    made.rotateX((cylinder / 7) * 2 * Math.PI).translate(0.13 - axisS, 0, 0);
    airframe.shape('stone', tilted(made));
  }
  const crankcase = new THREE.CylinderGeometry(0.15, 0.07, 0.2, 9).rotateZ(-Math.PI / 2);
  airframe.shape('slate', tilted(crankcase.translate(0.06 - axisS, 0, 0)));
  // Exhaust, under the cowl.
  airframe.bar('ink', [0.6, 1.47, 0.22], [0.95, 1.36, 0.24], 0.05);

  const hub: Point = [-0.1, axisY + 0.81 * Math.sin(CESSNA.rigging), 0];
  const spinning = part(hub);
  // Two blades that twist, with a painted tip.
  const BLADE = [
    [0.08, 0.035, 0.03, 1.2],
    [0.3, 0.075, 0.022, 0.85],
    [0.65, 0.112, 0.014, 0.55],
    [1.04, 0.1, 0.009, 0.36],
    [1.15, 0.078, 0.007, 0.32],
    [1.18, 0.03, 0.005, 0.3],
  ];
  for (const way of [1, -1]) {
    const rings = BLADE.map(([out, wide, thick, twist]) =>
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
    spinning.sheet('stone', rings.slice(0, 4));
    spinning.sheet('accent', rings.slice(3));
    spinning.cap('accent', rings[5].slice(0, 4), true);
  }
  const along = (made: any, s: number) => made.rotateZ(Math.PI / 2).translate(s, hub[1], 0);
  spinning.shape('stone', along(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 8), hub[0]));
  spinning.shape('stone', along(new THREE.CylinderGeometry(0.03, 0.075, 0.05, 8), hub[0] - 0.12));

  // ---------- Wing ----------
  const CUTS = [0, 0.03, 0.12, 0.35, 0.8, HINGE];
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
    const tip = [TIP, 4.98, 5.2, 5.38, 5.48, SPAN / 2].map((z) => whole(at(z)));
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
    // A stripe along the leading edge.
    airframe.sheet(
      'accent',
      [0.7, AILERON, TIP].map((z) =>
        [
          [0.12, 0],
          [0.03, 0],
          [0, 0],
          [0.03, 1],
        ].map(([x, face]) => {
          const [s, y, across] = wingAt(x, at(z), face as 0 | 1, 0.008);
          return [s - (x ? 0 : 0.008), y, across] as Point;
        })
      ),
      !flip
    );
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
  // Pitot mast on the left wing, and the radio's whips on the cabin.
  const [mast] = [wingAt(0.02, -2.25, 1)];
  airframe.bar('stone', mast, [mast[0] - 0.5, mast[1] + 0.03, -2.25], 0.018, 5);
  airframe.bar('ink', [2.2, 2.76, 0.2], [2.45, 3.14, 0.2], 0.009, 4);
  airframe.bar('ink', [2.9, 2.68, -0.2], [3.15, 3.04, -0.2], 0.009, 4);

  // ---------- Tail ----------
  airframe.plate(
    'paper',
    [
      [5.7, 2.24],
      [6.05, 2.36],
      [6.4, 2.46],
      [6.66, 2.6],
      [6.85, 2.8],
      [7.02, 3.05],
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
    [7.2, 3.26],
    [7.34, 3.31],
    [7.5, 3.32],
    [7.66, 3.28],
    [7.8, 3.17],
    [7.95, 2.94],
    [8.07, 2.68],
    [8.13, 2.4],
    [8.11, 2.15],
  ];
  rudder.plate('accent', RUDDER, 0.06, 0);
  // The beads pressed into its skin.
  for (const y of range(2.27, 3.07, 6)) {
    const end = between(
      RUDDER.slice(7)
        .map(([s, high]) => [high, s])
        .reverse(),
      y
    )[1];
    rudder.bar('accent', [7.52, y, 0], [end - 0.09, y, 0], 0.042, 4);
  }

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
        [6.85, 0.75],
        [7.04, 1.4],
        [7.2, 1.66],
        [7.4, 1.72],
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
        [7.72, 1.68],
        [7.9, 1.52],
        [8.03, 1.28],
        [8.08, 1],
        [8.06, 0.72],
        [7.98, 0.45],
        [7.86, 0.24],
      ]),
      0.05,
      level,
      true
    );
    for (const [z, end] of [
      [0.45, 7.88],
      [0.75, 7.97],
      [1.05, 7.98],
      [1.35, 7.88],
    ]) {
      elevator.bar('accent', [7.6, level, z * side], [end, level, z * side], 0.036, 4);
    }
    // The extra fins that a 195 needs with floats.
    airframe.plate(
      'paper',
      [
        [6.95, 2.12],
        [7.0, 2.34],
        [7.12, 2.55],
        [7.28, 2.66],
        [7.46, 2.68],
        [7.62, 2.6],
        [7.7, 2.44],
        [7.72, 2.2],
        [7.64, 2.0],
        [7.48, 1.85],
        [7.28, 1.79],
        [7.1, 1.85],
        [6.99, 1.97],
      ],
      0.04,
      1.75 * side
    );
    airframe.plate(
      'accent',
      [
        [7.14, 2.5],
        [7.28, 2.63],
        [7.46, 2.65],
        [7.6, 2.58],
        [7.65, 2.5],
      ],
      0.046,
      1.75 * side
    );
  }

  // ---------- Floats ----------
  // s, deck, chine, keel, half the beam. The step is where two lie together.
  const HULL = [
    [-0.78, 0.56, 0.5, 0.46, 0.1],
    [-0.62, 0.65, 0.42, 0.35, 0.2],
    [-0.25, 0.73, 0.34, 0.225, 0.32],
    [0.35, 0.77, 0.24, 0.1, 0.385],
    [1.2, 0.78, 0.17, 0.02, 0.4],
    [2.1, 0.765, 0.15, 0, 0.4],
    [2.1, 0.765, 0.205, 0.07, 0.395],
    [3.2, 0.74, 0.325, 0.2, 0.35],
    [4.3, 0.71, 0.425, 0.33, 0.27],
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
      airframe.cap('paper', shifted(across(HULL[9], 0, 4), mirror), mirror > 0);
    }

    // Struts: a V from the front fitting, and one from the rear that meets it on the deck.
    const foot = 1.4 * side;
    const [front, rear]: Point[] = [
      [1.41, 1.5, 0.45 * side],
      [2.72, 1.44, 0.45 * side],
    ];
    airframe.bar('stone', front, [0.99, 0.79, foot], 0.045, 6);
    airframe.bar('stone', front, [2.25, 0.77, foot], 0.045, 6);
    airframe.bar('stone', rear, [2.38, 0.77, foot], 0.045, 6);
    // Steps up to the door.
    for (const up of [0.38, 0.72]) {
      const mix = (from: Point, to: Point) =>
        from.map((value, index) => value + (to[index] - value) * up) as Point;
      airframe.bar('stone', mix([2.25, 0.77, foot], front), mix([2.38, 0.77, foot], rear), 0.02, 4);
    }
    // Bracing wires, across to the other float.
    airframe.bar('ink', front, [0.99, 0.8, -foot * 0.86], 0.008, 3);
    airframe.bar('ink', rear, [2.38, 0.79, -foot * 0.86], 0.008, 3);

    const pivot: Point = [5.16, 0.62, middleZ];
    const water = part(pivot);
    water.plate(
      'stone',
      [
        [5.13, 0.68],
        [5.23, 0.68],
        [5.4, 0.56],
        [5.46, 0.42],
        [5.42, 0.29],
        [5.31, 0.21],
        [5.18, 0.22],
        [5.13, 0.34],
      ],
      0.025,
      middleZ
    );
    const made = water.finish();
    // Up and down first, then left and right.
    made.rotation.order = 'YZX';
    waterRudders.push(made);
  }
  for (const s of [0.99, 2.32]) {
    airframe.bar('stone', [s, 0.81, -1.36], [s, 0.81, 1.36], 0.045, 6);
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

  // Red on the left, green on the right, white on the tail.
  for (const [colour, s, y, z] of [
    [0xff5a48, 2.2, 2.62, -SPAN / 2],
    [0x6fe08a, 2.2, 2.62, SPAN / 2],
    [0xfff0d0, 8.13, 2.06, 0],
  ]) {
    const [x, high, across] = [(BALANCE - s) / METRES, y / METRES, z / METRES];
    plane.add(mesh(new THREE.SphereGeometry(0.018, 6, 4), lamp(colour), x, high, across));
    glow(plane, x, high, across, 0.34);
  }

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
    /** Turns the propeller on by an angle. */
    spin(angle: number) {
      blades.rotation.x += angle;
    },
  };
}
