/** The family's own island: a campsite with their trailer, and a small chapel in the trees. */
import type { Joiner, Turn } from './world-join.js';
import type { Waypoint } from './world-paths.js';
import type { PlaceKit } from './world-places.js';
import { gable } from './world-roofs.js';
import { fleet, hearth, standOn } from './world-scenery.js';
import { TINTS, type Scene, type Standing, type Theme } from './world-themes.js';
import { wheels } from './world-toys.js';

/** Where the camp's things stand around its middle; the fire is out in front. */
const TRAILER = { x: -0.1, z: -1.05 };
const FIRE = { x: 0.15, z: 1.2 };

/**
 * A small off-road camping trailer, its nose along x. The kitchen at the back stands open, and the
 * tent on its roof is folded out over the side, along z.
 */
function trailer(kit: PlaceKit, to: Joiner, small: Joiner) {
  const { THREE, paint } = kit;
  const half = 0.42;
  const slab = (surface: any, outline: Array<[number, number]>, thick: number, z = 0) => {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const cut = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false });
    to.add(surface, cut.translate(0, 0, -thick / 2), 0, 0, z);
  };
  const shell: Array<[number, number]> = [
    [-0.8, 0.34],
    [0.72, 0.34],
    [0.8, 0.46],
    [0.8, 0.78],
    [0.72, 0.98],
    [0.56, 1.1],
    [0.4, 1.14],
    [-0.52, 1.14],
    [-0.62, 1.09],
    [-0.8, 0.62],
  ];
  slab(paint('paper'), shell, half * 2);
  // The dark coat against stones, with a mountain range along its upper edge.
  const range: Array<[number, number]> = [
    [-0.8, 0.34],
    [0.72, 0.34],
    [0.8, 0.46],
    [0.8, 0.7],
    [0.62, 0.86],
    [0.48, 0.72],
    [0.34, 0.8],
    [0.12, 0.56],
    [-0.1, 0.62],
    [-0.3, 0.5],
    [-0.52, 0.6],
    [-0.8, 0.46],
  ];
  for (const side of [-1, 1]) slab(paint('ink'), range, 0.016, side * (half + 0.006));
  to.box(paint('slate'), [0.02, 0.34, half * 2 - 0.02], 0.8, 0.44);

  const glass = kit.lamp(0xffc878, 0x3b4648);
  for (const side of [-1, 1]) {
    const z = side * (half + 0.016);
    to.box(paint('ink'), [0.44, 0.62, 0.014], 0.2, 0.42, z);
    to.box(paint('paper'), [0.39, 0.57, 0.022], 0.2, 0.445, z);
    to.box(glass, [0.25, 0.2, 0.03], 0.2, 0.74, z);
    to.box(paint('paper'), [0.05, 0.02, 0.05], 0.05, 0.64, z);
    // A step over the wheel.
    to.box(paint('ink'), [0.42, 0.035, 0.18], -0.26, 0.47, side * (half + 0.09));
    for (const [from, end] of [
      [-0.47, -0.58],
      [-0.05, 0.06],
    ]) {
      to.add(
        paint('ink'),
        new THREE.BoxGeometry(0.19, 0.035, 0.18),
        (from + end) / 2,
        0.41,
        side * (half + 0.09),
        [0, 0, end > from ? -0.9 : 0.9]
      );
    }
    to.bar(paint('slate'), 0.03, [-0.72, 0.36, side * 0.34], [-0.78, 0, side * 0.36]);
  }
  wheels(kit, to, 0.21, [-0.26], half + 0.1);

  // The tongue, with a box on it and the spare wheel.
  for (const side of [-1, 1]) {
    to.bar(paint('ink'), 0.05, [0.7, 0.34, side * 0.32], [1.3, 0.34, 0]);
  }
  to.box(paint('ink'), [0.16, 0.07, 0.08], 1.34, 0.32);
  to.rod(paint('slate'), [0.022, 0.022, 0.42, 6], 1.2, 0, 0);
  to.box(paint('bark'), [0.2, 0.24, 0.46], 0.96, 0.37);
  to.rod(paint('ink'), [0.17, 0.17, 0.1, 12], 0.82, 0.76, 0, [0, 0, -Math.PI / 2]);
  to.rod(paint('paper'), [0.08, 0.08, 0.11, 8], 0.82, 0.76, 0, [0, 0, -Math.PI / 2]);

  // The kitchen under its hatch.
  const back = Math.atan2(0.18, 0.47);
  const lean: Turn = [0, 0, -back];
  to.add(paint('ink'), new THREE.BoxGeometry(0.02, 0.46, 0.76), -0.712, 0.86, 0, lean);
  to.box(paint('wood'), [0.2, 0.035, 0.8], -0.84, 0.6);
  to.box(paint('wood'), [0.1, 0.025, 0.74], -0.72, 0.84);
  for (const [z, name] of [
    [-0.24, 'sun'],
    [0, 'wood'],
    [0.22, 'red'],
  ] as const) {
    to.box(paint(name), [0.08, 0.1, 0.14], -0.74, 0.865, z);
  }
  to.rod(paint('slate'), [0.05, 0.05, 0.07, 8], -0.86, 0.635, 0.2);
  to.box(paint('ink'), [0.12, 0.03, 0.2], -0.86, 0.635, -0.14);
  to.add(paint('paper'), new THREE.BoxGeometry(0.56, 0.035, half * 2), -0.87, 1.2, 0, [0, 0, -0.2]);
  for (const side of [-1, 1]) {
    small.bar(paint('ink'), 0.018, [-0.72, 0.9, side * 0.39], [-0.98, 1.2, side * 0.39]);
  }
  to.add(
    kit.lamp(0xffd68a, 0xf4e3b4),
    new THREE.BoxGeometry(0.03, 0.02, 0.6),
    -0.8,
    1.155,
    0,
    [0, 0, -0.2]
  );

  // The rack, and the tent on it.
  for (const x of [-0.42, 0.42]) {
    for (const side of [-1, 1]) to.box(paint('ink'), [0.05, 0.12, 0.04], x, 1.12, side * 0.36);
    to.box(paint('ink'), [0.045, 0.035, 0.84], x, 1.22);
  }
  const [near, far, floor] = [-0.4, 1.06, 1.255];
  const wide = 0.86;
  to.box(paint('slate'), [wide + 0.06, 0.05, far - near + 0.06], 0, floor, (near + far) / 2);
  const across = (surface: any, outline: Array<[number, number]>, width: number, up: number) => {
    const shape = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(z, y)));
    const cut = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
    cut.translate(0, 0, -width / 2).rotateY(-Math.PI / 2);
    to.add(surface, cut, 0, floor + up, 0);
  };
  across(
    paint('trail'),
    [
      [near, 0],
      [far, 0],
      [far - 0.08, 0.42],
      [0.33, 0.72],
      [near + 0.08, 0.42],
    ],
    wide,
    0.05
  );
  // The fly over it, a little wider, held out over the way in.
  across(
    paint('leaf'),
    [
      [near - 0.03, 0.34],
      [near + 0.06, 0.46],
      [0.33, 0.77],
      [far - 0.06, 0.46],
      [far + 0.3, 0.44],
      [far + 0.3, 0.47],
      [far - 0.05, 0.5],
      [0.33, 0.82],
      [near + 0.05, 0.5],
      [near - 0.06, 0.35],
    ],
    wide + 0.1,
    0.05
  );
  for (const side of [-1, 1]) {
    small.bar(
      paint('slate'),
      0.018,
      [side * (wide / 2), floor + 0.1, far],
      [side * (wide / 2), floor + 0.5, far + 0.3]
    );
    to.box(glass, [0.02, 0.24, 0.34], side * (wide / 2), floor + 0.2, 0.33);
    small.box(paint('ink'), [0.03, 0.26, 0.02], side * (wide / 2), floor + 0.19, 0.33);
  }
  to.box(glass, [0.4, 0.3, 0.02], 0, floor + 0.09, far - 0.02);
  for (const side of [-1, 1]) {
    to.bar(paint('paper'), 0.03, [side * 0.13, floor, far + 0.02], [side * 0.13, 0, far + 0.3]);
  }
  for (let rung = 1; rung < 7; rung += 1) {
    const share = rung / 7;
    to.box(paint('paper'), [0.26, 0.02, 0.05], 0, floor * share, far + 0.3 - 0.28 * share);
  }
}

/** A folding chair that looks along z. Its cloth is `cloth`. */
function chair(kit: PlaceKit, to: Joiner, cloth: any) {
  for (const side of [-1, 1]) {
    to.bar(kit.paint('ink'), 0.022, [side * 0.14, 0, 0.13], [side * 0.14, 0.21, -0.12]);
    to.bar(kit.paint('ink'), 0.022, [side * 0.14, 0, -0.13], [side * 0.14, 0.21, 0.12]);
    to.bar(kit.paint('ink'), 0.022, [side * 0.14, 0.19, -0.1], [side * 0.14, 0.5, -0.19]);
  }
  to.box(cloth, [0.28, 0.025, 0.25], 0, 0.19, 0.01);
  to.bar(cloth, 0.02, [-0.13, 0.49, -0.19], [0.13, 0.49, -0.19]);
  to.add(cloth, new kit.THREE.BoxGeometry(0.27, 0.27, 0.02), 0, 0.36, -0.15, [-0.28, 0, 0]);
}

function campsite(scene: Scene, camp: Standing) {
  const { kit, to, small, group } = scene;
  const { THREE, paint } = kit;
  const here = standOn(to, camp);
  const fine = standOn(small, camp);
  const [cos, sin] = [Math.cos(camp.turn), Math.sin(camp.turn)];
  /** The same spot on the island itself. */
  const out = (x: number, z: number): [number, number] => [
    camp.x + x * cos + z * sin,
    camp.z - x * sin + z * cos,
  ];
  scene.cover(paint('trail'), camp, camp.radius * 0.84);
  trailer(kit, here.at(TRAILER.x, 0.04, TRAILER.z), fine.at(TRAILER.x, 0.04, TRAILER.z));

  hearth(kit, here.at(FIRE.x, 0.04, FIRE.z), 0.85);
  const flame = kit.lamp(0xff8f35, 0xe07a30);
  here.rod(flame, [0.16, 0.01, 0.44, 6], FIRE.x, 0.1, FIRE.z);
  const [fx, fz] = out(FIRE.x, FIRE.z);
  kit.glow(group, fx, camp.y + 0.45, fz, 1.3, 3.8);
  const mouth = new THREE.Object3D();
  mouth.position.set(fx, camp.y + 0.6, fz);
  group.add(mouth);
  kit.mouths.push(mouth);

  // A chair for each of the four, in their own colors.
  const cloth = paint('foam');
  const chairs = fleet(scene, 4, (seat) => chair(kit, seat, cloth), {
    surface: cloth,
    colors: Object.values(TINTS),
  });
  for (const [index, angle] of [-1.35, -2.2, 2.2, 1.35].entries()) {
    const [x, z] = out(FIRE.x + Math.sin(angle) * 0.86, FIRE.z + Math.cos(angle) * 0.86);
    // Its front looks along z, and a fleet goes along x.
    chairs.put(index, x, camp.y + 0.05, z, Math.PI / 2 - (angle + Math.PI + camp.turn));
  }
  chairs.done();

  // A table with a stove by the kitchen, wood for the fire, and a cooler.
  const table = here.at(-1.65, 0.04, -0.75, 0.25);
  table.box(paint('wood'), [0.34, 0.03, 0.62], 0, 0.36);
  for (const x of [-0.13, 0.13]) {
    for (const z of [-0.26, 0.26]) table.box(paint('ink'), [0.03, 0.36, 0.03], x, 0, z);
  }
  table.rod(paint('red'), [0.06, 0.05, 0.1, 8], 0, 0.39, 0.15);
  table.box(paint('leaf'), [0.2, 0.08, 0.22], 0, 0.39, -0.14);
  here.box(paint('foam'), [0.36, 0.2, 0.22], 1.35, 0.04, -0.4, [0, 0.3, 0]);
  here.box(paint('slate'), [0.38, 0.05, 0.24], 1.35, 0.24, -0.4, [0, 0.3, 0]);
  for (const [x, y] of [
    [0, 0.07],
    [0.13, 0.07],
    [0.26, 0.07],
    [0.065, 0.18],
    [0.195, 0.18],
  ]) {
    here.rod(paint('bark'), [0.06, 0.06, 0.42, 7], 1.4 + x, y + 0.03, 0.62, [Math.PI / 2, 0, 0]);
  }

  // A string of lights from the trailer to a post.
  const post = [1.75, 0.15];
  here.rod(paint('bark'), [0.045, 0.035, 1.75, 6], post[0], -0.1, post[1]);
  const bulbs = kit.lamp(0xffd68a, 0xf4e3b4);
  const from: Turn = [TRAILER.x + 0.42, 1.95, TRAILER.z + 0.34];
  let before = from;
  for (let drop = 1; drop <= 7; drop += 1) {
    const share = drop / 7;
    const next: Turn = [
      from[0] + (post[0] - from[0]) * share,
      from[1] + (1.6 - from[1]) * share - Math.sin(share * Math.PI) * 0.22,
      from[2] + (post[1] - from[2]) * share,
    ];
    fine.bar(paint('ink'), 0.014, before, next);
    if (drop < 7) fine.ball(bulbs, 0.042, next[0], next[1] - 0.045, next[2]);
    before = next;
  }
}

/** A cross of two beams that stands on `y`. */
function cross(kit: PlaceKit, to: Joiner, y: number, z: number, high: number) {
  const thick = high * 0.12;
  to.box(kit.paint('paper'), [thick, high, thick], 0, y, z);
  to.box(kit.paint('paper'), [high * 0.62, thick, thick], 0, y + high * 0.62, z);
}

function chapel(scene: Scene, spot: Standing) {
  const { kit, to, group } = scene;
  const { THREE, paint } = kit;
  const here = standOn(to, spot).at(0, 0, -0.15);
  const [w, d, base, wall] = [1.14, 1.6, 0.16, 0.86];
  here.box(paint('stone'), [w + 0.16, base + 0.25, d + 0.16], 0, -0.25);
  here.box(paint('wood'), [w, wall, d], 0, base);
  // Boards, and posts at the corners.
  for (const side of [-1, 1]) {
    for (let row = 1; row < 6; row += 1) {
      here.box(paint('bark'), [0.012, 0.012, d], side * (w / 2 + 0.002), base + (row * wall) / 6);
    }
    for (const end of [-1, 1]) {
      here.box(paint('bark'), [0.09, wall, 0.09], (side * w) / 2, base, (end * d) / 2);
    }
  }
  // The usual roof, turned so that its gable is the front, and steeper.
  const scale = 0.58;
  const roof = here.at(0, base + wall, 0, Math.PI / 2, scale).at(0, 0, -1.05);
  gable(kit, roof, d / scale + 0.06, 1.75, 'stone', 'wood');
  const ridge = base + wall + 1.75 * scale;

  const front = d / 2;
  here.box(paint('bark'), [0.42, 0.62, 0.05], 0, base, front + 0.01);
  here.rod(paint('bark'), [0.21, 0.21, 0.05, 14], 0, base + 0.62, front - 0.015, [
    Math.PI / 2,
    0,
    0,
  ]);
  for (const side of [-1, 1]) {
    here.box(paint('wood'), [0.165, 0.58, 0.02], side * 0.088, base + 0.02, front + 0.035);
  }
  here.box(paint('stone'), [0.7, 0.1, 0.3], 0, -0.02, front + 0.24);
  here.box(paint('stone'), [0.56, 0.09, 0.16], 0, 0.07, front + 0.18);
  // Warm glass: three narrow windows on each side, and a round one over the door.
  const glass = kit.lamp(0xffc163, 0x8a7350);
  for (const side of [-1, 1]) {
    for (const z of [-0.48, 0, 0.48]) {
      const x = side * (w / 2);
      here.box(paint('bark'), [0.03, 0.54, 0.2], x, base + 0.18, z);
      here.box(glass, [0.045, 0.4, 0.13], x, base + 0.22, z);
      here.rod(glass, [0.065, 0.065, 0.045, 10], x + 0.0225, base + 0.62, z, [0, 0, Math.PI / 2]);
    }
  }
  const round: Turn = [Math.PI / 2, 0, 0];
  here.rod(paint('bark'), [0.17, 0.17, 0.05, 16], 0, base + wall + 0.3, front + 0.005, round);
  here.rod(glass, [0.13, 0.13, 0.06, 16], 0, base + wall + 0.3, front + 0.01, round);
  here.box(paint('bark'), [0.02, 0.26, 0.02], 0, base + wall + 0.17, front + 0.07);
  here.box(paint('bark'), [0.26, 0.02, 0.02], 0, base + wall + 0.31, front + 0.07);

  // The bell under its own small roof, and the cross on top.
  const tower = front - 0.36;
  here.box(paint('wood'), [0.34, 0.26, 0.34], 0, ridge - 0.12, tower);
  for (const x of [-0.13, 0.13]) {
    for (const z of [-0.13, 0.13]) {
      here.box(paint('bark'), [0.05, 0.28, 0.05], x, ridge + 0.14, tower + z);
    }
  }
  here.rod(paint('sun'), [0.09, 0.04, 0.13, 10], 0, ridge + 0.2, tower);
  const cap = new THREE.ConeGeometry(0.32, 0.36, 4).rotateY(Math.PI / 4);
  here.add(paint('stone'), cap, 0, ridge + 0.6, tower);
  cross(kit, here, ridge + 0.74, tower, 0.5);

  // A lantern by the door, and a bench to sit in the quiet.
  const [cos, sin] = [Math.cos(spot.turn), Math.sin(spot.turn)];
  const ahead = front + 0.1;
  kit.glow(group, spot.x + ahead * sin, spot.y + 0.95, spot.z + ahead * cos, 0.9, 2.8);
  here.box(paint('ink'), [0.05, 0.03, 0.12], 0.36, base + 0.62, front + 0.05);
  here.box(kit.lamp(0xffc163, 0xe9d6a6), [0.07, 0.11, 0.07], 0.36, base + 0.5, front + 0.09);
  const seat = here.at(-0.95, 0, 0.75, 0.5);
  seat.box(paint('wood'), [0.6, 0.04, 0.18], 0, 0.2);
  seat.box(paint('wood'), [0.6, 0.12, 0.03], 0, 0.32, -0.09);
  for (const x of [-0.24, 0.24]) seat.box(paint('bark'), [0.05, 0.36, 0.16], x, -0.1, -0.02);
}

/** The nearest door first, then the nearest from there, so that the walk doesn't cross the hill twice. */
function inTurn(from: Waypoint, doors: Waypoint[]): Waypoint[] {
  const left = [...doors];
  const order: Waypoint[] = [];
  let here = from;
  while (left.length) {
    const far = left.map(({ x, z }) => Math.hypot(x - here.x, z - here.z));
    [here] = left.splice(far.indexOf(Math.min(...far)), 1);
    order.push(here);
  }
  return order;
}

export const homestead: Theme = {
  room: 5,
  pines: 86,
  land: { terrace: 0.55, rough: 0.8, tall: 0.74 },
  sites: [
    { id: 'camp', radius: 2.3, where: 'front' },
    { id: 'chapel', radius: 1.5, where: 'high' },
  ],
  routes: ({ dock, site, doors }) => [
    {
      id: 'walk',
      width: 0.5,
      steep: 4,
      stops: [dock, site('camp'), ...inTurn(site('camp'), doors)],
    },
    { id: 'quiet', width: 0.4, steep: 3, stops: [site('camp'), site('chapel')] },
  ],
  furnish(scene) {
    const { kit, small, site, path, pave, random } = scene;
    const { THREE, paint } = kit;
    pave(paint('trail'), path('walk'), { width: 0.42, lift: 0.03 });
    pave(paint('trail'), path('quiet'), { width: 0.32, lift: 0.03 });
    campsite(scene, site('camp'));
    // Its door is where the path from the camp arrives.
    const spot = site('chapel');
    const camp = site('camp');
    chapel(scene, { ...spot, turn: Math.atan2(camp.x - spot.x, camp.z - spot.z) });
    // Wild flowers and grass.
    for (const { x, y, z } of scene.scatter(60, 0.35)) {
      for (let stem = 0; stem < 3; stem += 1) {
        const [px, pz] = [x + (random() - 0.5) * 0.4, z + (random() - 0.5) * 0.4];
        small.add(paint('leaf'), new THREE.BoxGeometry(0.014, 0.16, 0.014), px, y + 0.07, pz);
        if (random() < 0.7) {
          const bloom = new THREE.ConeGeometry(0.05, 0.05, 5).rotateX(Math.PI);
          small.add(paint(random() < 0.7 ? 'paper' : 'sun'), bloom, px, y + 0.16, pz);
        }
      }
    }
  },
};
