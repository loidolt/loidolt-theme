/** What stands, lies and moves around the buildings of each themed island. */
import { joiner, type Joiner, type Turn } from './world-join.js';
import { moving } from './world-bake.js';
import { bedOf, headingAt, PACE, type Step } from './world-paths.js';
import type { PlaceKit, PlacePaint } from './world-places.js';
import { type Scene, type Standing, type Theme } from './world-themes.js';
import { savanna, waters } from './world-creatures.js';
import { climbSheets, paveTrails, trailsTo } from './world-trails.js';
import { buildSock } from './world-vehicles.js';
import { dirtTrack, logCrossing, OFFROADERS } from './world-offroad.js';
import { hikers } from './world-walkers.js';
import { workyard } from './world-workyard.js';
import { smallAnimal, smallCar, smallPlane, smallTent } from './world-toys.js';

const TURN = Math.PI * 2;
/** Turns something that lies along z around x, and back. */
const ACROSS: Turn = [Math.PI / 2, 0, 0];

/** A joiner whose middle is a site, turned the way the site looks. */
export const standOn = (to: Joiner, { x, y, z, turn }: Standing, more = 0, scale = 1) =>
  to.at(x, y, z, turn + more, scale);

/** Several of the same thing that go about, in one draw for each of their paints. */
export function fleet(
  { kit, group }: Scene,
  count: number,
  build: (to: Joiner) => void,
  /** One surface that differs from one to the next. */
  coat?: { surface: any; colors: string[] }
) {
  const { THREE } = kit;
  const mold = new THREE.Group();
  const to = joiner(kit, mold);
  build(to);
  const parts = to.done().map((part) => {
    const made = new THREE.InstancedMesh(part.geometry, part.material, count);
    if (part.material === coat?.surface) {
      const tone = new THREE.Color();
      for (let index = 0; index < count; index += 1) {
        made.setColorAt(index, tone.set(coat!.colors[index % coat!.colors.length]));
      }
    }
    // Shadows are only drawn anew when the sun moves, so theirs would stay behind.
    made.castShadow = false;
    made.frustumCulled = false;
    group.add(made);
    return made;
  });
  const place = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const angle = new THREE.Euler(0, 0, 0, 'YZX');
  const one = new THREE.Vector3(1, 1, 1);
  return {
    put(index: number, x: number, y: number, z: number, heading: number, pitch = 0, size = 1) {
      turn.setFromEuler(angle.set(0, -heading, pitch));
      place.compose(at.set(x, y, z), turn, one.setScalar(size));
      for (const part of parts) part.setMatrixAt(index, place);
    },
    done() {
      for (const part of parts) part.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Lets something follow a path: where it is after so many steps, and which way it goes. */
function follower(path: Step[], groundAt: Scene['groundAt'], width: number) {
  const bed = bedOf(path, groundAt, width);
  const last = path.length - 1;
  return {
    length: last * PACE,
    at(distance: number, side = 0) {
      const along = Math.min(last - 0.001, Math.max(0, distance / PACE));
      const index = Math.floor(along);
      const share = along - index;
      const [a, b] = [path[index], path[index + 1]];
      const before = headingAt(path, index);
      let swing = headingAt(path, index + 1) - before;
      swing -= Math.round(swing / TURN) * TURN;
      const heading = before + swing * share;
      const rise = bed[index + 1] - bed[index];
      return {
        x: a.x + (b.x - a.x) * share - Math.sin(heading) * side,
        y: bed[index] + rise * share,
        z: a.z + (b.z - a.z) * share + Math.cos(heading) * side,
        heading,
        pitch: Math.atan2(rise, PACE),
      };
    },
  };
}

/**
 * Goes there and back again. At either end it takes as long as for `rest` more to look around, and
 * `turned` goes from 0 to 1 on the way back.
 */
function pace(distance: number, length: number, rest: number) {
  const round = (length + rest) * 2;
  const along = ((distance % round) + round) % round;
  const back = along >= length + rest;
  const here = back ? along - length - rest : along;
  const share = Math.max(0, here - length) / rest;
  const swing = share * share * (3 - 2 * share);
  const at = Math.min(length, here);
  return {
    at: back ? length - at : at,
    turned: back ? 1 + swing : swing,
    walks: here < length,
  };
}

/** Something along a path, every so many steps. */
function* along(scene: Scene, path: Step[], every: number, side: number, from = 2) {
  for (let index = from; index < path.length - 2; index += every) {
    const heading = headingAt(path, index);
    const x = path[index].x - Math.sin(heading) * side;
    const z = path[index].z + Math.cos(heading) * side;
    yield { x, y: scene.groundAt(x, z), z, heading, index };
  }
}

const isFree = ({ places, dock }: Scene, x: number, z: number, gap = 0) =>
  places.every((place) => Math.hypot(place.x - x, place.z - z) > place.radius + gap) &&
  Math.hypot(dock.x - x, dock.z - z) > 1 + gap;

/** A ring of stones around a fire, with logs in it. */
export function hearth(kit: PlaceKit, to: Joiner, size = 1) {
  const { paint } = kit;
  for (let index = 0; index < 9; index += 1) {
    const turn = (index / 9) * TURN;
    to.ball(
      paint('stone'),
      0.11 * size,
      Math.cos(turn) * 0.38 * size,
      0.04,
      Math.sin(turn) * 0.38 * size
    );
  }
  for (let index = 0; index < 5; index += 1) {
    const turn = (index / 5) * TURN;
    to.bar(
      paint('bark'),
      0.075 * size,
      [Math.cos(turn) * 0.27 * size, 0.02, Math.sin(turn) * 0.27 * size],
      [Math.cos(turn) * 0.02, 0.44 * size, Math.sin(turn) * 0.02]
    );
  }
}

/** A log to sit on. */
const bench = (kit: PlaceKit, to: Joiner, x: number, z: number, long = 0.8) => {
  const turn = Math.atan2(x, z);
  to.rod(
    kit.paint('bark'),
    [0.1, 0.1, long, 7],
    x - (Math.cos(turn) * long) / 2,
    0.09,
    z + (Math.sin(turn) * long) / 2,
    [0, turn, -Math.PI / 2]
  );
};

function cone(kit: PlaceKit, to: Joiner, x: number, y: number, z: number) {
  to.box(kit.paint('ink'), [0.17, 0.02, 0.17], x, y, z);
  to.rod(kit.paint('red'), [0.07, 0.05, 0.1, 8], x, y + 0.02, z);
  to.rod(kit.paint('foam'), [0.05, 0.037, 0.06, 8], x, y + 0.12, z);
  to.rod(kit.paint('red'), [0.037, 0.012, 0.1, 8], x, y + 0.18, z);
}

/** A banner on two posts over a path. */
function arch(kit: PlaceKit, to: Joiner, wide: number) {
  const { paint } = kit;
  for (const side of [-1, 1]) {
    to.box(paint('red'), [0.13, 1.15, 0.13], 0, -0.1, (side * wide) / 2);
    to.ball(paint('sun'), 0.09, 0, 1.12, (side * wide) / 2);
  }
  to.box(paint('red'), [0.09, 0.34, wide], 0, 0.8);
  const squares = 8;
  for (let index = 0; index < squares; index += 1) {
    for (const row of [0, 1]) {
      const dark = (index + row) % 2;
      const z = ((index + 0.5) / squares - 0.5) * (wide - 0.2);
      to.box(
        paint(dark ? 'ink' : 'foam'),
        [0.12, 0.11, (wide - 0.2) / squares],
        0,
        0.86 + row * 0.11,
        z
      );
    }
  }
}

// ---------- Chris: aviation, a workshop for everything, computers, and the outdoors ----------

/** A strip of mown grass in a meadow, for planes that don't need more than that. */
function airstrip(scene: Scene, spot: Standing) {
  const { kit, to, small, group } = scene;
  const { paint } = kit;
  const [cos, sin] = [Math.cos(spot.turn), Math.sin(spot.turn)];
  const world = (x: number, z: number) => ({
    x: spot.x + cos * x + sin * z,
    z: spot.z - sin * x + cos * z,
  });
  const [middle, half] = [-0.95, 3.7];
  const line = Array.from({ length: 21 }, (_, at) => world((at / 10 - 1) * half, middle));
  scene.pave(paint('lime'), line, { width: 1.62, lift: 0.036 });
  scene.pave(paint('trail'), line, { width: 1.26, bed: 1.62, lift: 0.044 });
  const field = standOn(to, spot);
  const fine = standOn(small, spot);
  // Bars at both ends, and dashes between them.
  for (const end of [-1, 1]) {
    for (let bar = 0; bar < 4; bar += 1) {
      fine.box(
        paint('foam'),
        [0.42, 0.012, 0.13],
        end * (half - 0.32),
        0.05,
        middle + (bar - 1.5) * 0.32
      );
    }
  }
  for (let dash = -2; dash <= 2; dash += 1)
    fine.box(paint('foam'), [0.42, 0.012, 0.05], dash * 0.85, 0.05, middle);
  const edge = kit.lamp(0xffe9b8, 0xf1ead8);
  for (let index = 0; index <= 6; index += 1) {
    for (const side of [-0.84, 0.84]) {
      const x = (index / 3 - 1) * half;
      fine.rod(paint('foam'), [0.07, 0.05, 0.06, 6], x, 0, middle + side);
      fine.ball(edge, 0.045, x, 0.08, middle + side);
    }
  }
  const sock = buildSock(kit as any, kit.fabric);
  const pole = world(half - 0.3, middle + 1.35);
  sock.position.set(pole.x, spot.y - 0.35, pole.z);
  sock.scale.setScalar(0.72);
  group.add(sock);
  kit.vanes.push(sock);
  // Parked beside it, tied down, its nose to the strip.
  const parked = field.at(-0.75, 0.02, 1.05, 0.95, 0.86);
  smallPlane(kit, parked);
  for (const side of [-1, 1]) {
    parked.bar(paint('foam'), 0.014, [0.06, 0.8, side * 0.95], [0.3, 0, side * 1.05]);
    parked.box(paint('sun'), [0.1, 0.06, 0.12], 0.42, 0, side * 0.36);
  }
  for (const [x, z, color] of [
    [1.35, 1, 'red'],
    [1.62, 1.12, 'red'],
    [1.45, 1.32, 'slate'],
  ] as const) {
    field.rod(paint(color), [0.13, 0.13, 0.36, 10], x, 0, z);
    field.rod(paint('ink'), [0.135, 0.135, 0.02, 10], x, 0.17, z);
  }
  bench(kit, field, 0.75, 1.85, 0.6);
}

export const airfield: Theme = {
  room: 11,
  pines: 120,
  land: { terrace: 0.95, tall: 0.95, rough: 0.8 },
  sites: [
    { id: 'yard', radius: 2.2, at: [-0.66, 0.2] },
    { id: 'strip', radius: 3.8, at: [0, 0.24] },
    { id: 'desk', radius: 1.35, at: [-0.1, -0.32] },
    { id: 'camp', radius: 1.45, at: [0.7, -0.62] },
  ],
  routes: ({ dock, front, doors }) =>
    trailsTo([front('strip', 0.5), front('yard'), front('desk'), front('camp'), ...doors], {
      dock,
    }),
  furnish(scene) {
    const { kit, to, small, group, site } = scene;
    const { paint } = kit;
    paveTrails(scene, paint('trail'));
    airstrip(scene, site('strip'));
    workyard(scene, site('yard'));

    // A computer as big as a shed, with a keyboard to sit on.
    const desk = standOn(to, site('desk'));
    desk.box(paint('wood'), [2, 0.12, 1.5], 0, 0, 0);
    desk.box(paint('foam'), [1.15, 0.2, 0.82], 0, 0.12, -0.25);
    desk.box(paint('foam'), [1.2, 0.95, 0.72], 0, 0.36, -0.25, [-0.06, 0, 0]);
    desk.box(paint('foam'), [0.8, 0.62, 0.4], 0, 0.5, -0.72);
    desk.box(paint('ink'), [0.98, 0.7, 0.05], 0, 0.5, 0.115, [-0.06, 0, 0]);
    const screen = kit.lamp(0x7dffcf, 0x5fd8ae);
    for (const [row, [from, long]] of [
      [0, 0.5],
      [0.1, 0.62],
      [0.1, 0.34],
      [0, 0.44],
      [0, 0.12],
    ].entries()) {
      desk.box(
        screen,
        [long, 0.05, 0.02],
        -0.38 + from + long / 2,
        1.05 - row * 0.12,
        0.13,
        [-0.06, 0, 0]
      );
    }
    desk.box(paint('sun'), [0.22, 0.03, 0.02], 0.32, 0.4, 0.13);
    desk.box(paint('foam'), [1.2, 0.09, 0.42], 0, 0.12, 0.52, [0.06, 0, 0]);
    for (let row = 0; row < 3; row += 1) {
      for (let key = 0; key < 9; key += 1) {
        const special = (row === 0 && key === 0) || (row === 2 && key === 8);
        small
          .at(site('desk').x, site('desk').y, site('desk').z, site('desk').turn)
          .box(
            paint(special ? 'red' : 'stone'),
            [0.09, 0.04, 0.085],
            (key - 4) * 0.12,
            0.2,
            0.41 + row * 0.115
          );
      }
    }
    kit.glow(group, site('desk').x, site('desk').y + 0.9, site('desk').z, 1.6, 1.6);

    const camp = standOn(to, site('camp'));
    smallTent(kit, camp.at(-0.55, 0, -0.35, -0.7, 1));
    hearth(kit, camp.at(0.6, 0, 0.4), 0.7);
    bench(kit, camp.at(0.6, 0, 0.4), 0, 0.72, 0.6);
    camp.box(paint('red'), [0.4, 0.22, 0.24], 0.55, 0, -0.55);
    camp.box(paint('paper'), [0.42, 0.07, 0.26], 0.55, 0.22, -0.55);
    const fire = kit.lamp(0xff9a3c, 0xf0842c);
    camp.rod(fire, [0.12, 0.01, 0.28, 6], 0.6, 0.06, 0.4);
    const { x, y, z, turn } = site('camp');
    kit.glow(
      group,
      x + Math.cos(turn) * 0.6 + Math.sin(turn) * 0.4,
      y + 0.3,
      z - Math.sin(turn) * 0.6 + Math.cos(turn) * 0.4,
      1.8,
      2
    );
  },
};

// ---------- Julia: trail running, ultra marathons, the mountains ----------

export const resort: Theme = {
  room: 11,
  pines: 120,
  land: {
    // Gentle where the lodges are, and then a mountain.
    lift: (level) => Math.max(0, level - 3) ** 1.6 * 0.72,
    terrace: 0.35,
    tall: 0.8,
    rough: 1.4,
    crest: 6.6,
    settled: 3,
  },
  sites: [
    { id: 'summit', radius: 0.55, at: [0.02, -0.24], firm: true },
    { id: 'finish', radius: 1.7, at: [-0.52, 0.42] },
    { id: 'valley', radius: 1, at: [0.36, 0.42] },
    { id: 'camp', radius: 1.4, at: [0.72, 0.08] },
  ],
  routes: ({ site, front, at, dock, doors }) => [
    { id: 'start', width: 0.6, stops: [dock, site('finish')] },
    {
      id: 'trail',
      width: 0.5,
      steep: 9,
      // In zigzags up the side that everyone sees.
      stops: [
        site('finish'),
        front('camp'),
        at([0.32, 0.04]),
        at([-0.2, 0]),
        at([0.14, -0.12]),
        site('summit'),
      ],
    },
    ...trailsTo([...doors, front('valley')], { off: ['start', 'trail'] }, { steep: 12 }),
  ],
  furnish(scene) {
    const { kit, to, small, group, site, path, pave, move, groundAt } = scene;
    const { THREE, paint } = kit;
    const trail = path('trail');
    paveTrails(scene, paint('trail'), 0.36);
    pave(paint('trail'), path('start'), { width: 0.6, lift: 0.04 });
    pave(paint('trail'), trail, { width: 0.4, lift: 0.05 });
    // Little flags show the way to the top.
    for (const side of [-0.36, 0.36]) {
      for (const { x, y, z, heading } of along(scene, trail, 7, side, side > 0 ? 3 : 6)) {
        small.rod(paint('ink'), [0.012, 0.012, 0.3, 4], x, y - 0.03, z);
        small.box(
          paint('red'),
          [0.14, 0.09, 0.012],
          x + Math.cos(heading) * 0.07,
          y + 0.18,
          z + Math.sin(heading) * 0.07,
          [0, -heading, 0]
        );
      }
    }
    // The finish, with tents for whoever comes in.
    const finish = site('finish');
    const way = headingAt(trail, 3);
    arch(kit, to.at(finish.x, finish.y, finish.z, -way), 1.15);
    const aid = to.at(finish.x, finish.y, finish.z, -way);
    for (const [x, z] of [
      [-0.95, 1.05],
      [-0.95, -1.05],
    ]) {
      const tent = aid.at(x, 0, z);
      tent.rod(paint(z > 0 ? 'stone' : 'foam'), [0.62, 0.04, 0.36, 4], 0, 0.68, 0, [
        0,
        Math.PI / 4,
        0,
      ]);
      for (const px of [-0.38, 0.38]) {
        for (const pz of [-0.38, 0.38]) tent.box(paint('paper'), [0.035, 0.7, 0.035], px, 0, pz);
      }
      tent.box(paint('foam'), [0.6, 0.3, 0.26], 0, 0, 0);
      for (const [index, cup] of [-0.2, -0.07, 0.06, 0.19].entries()) {
        tent.rod(paint(index % 2 ? 'red' : 'sun'), [0.028, 0.035, 0.07, 6], cup, 0.3, 0);
      }
    }
    // Medals wait on a rack.
    for (const z of [-0.5, 0.5]) aid.box(paint('bark'), [0.04, 0.5, 0.04], 1, 0, z * 0.6);
    aid.box(paint('bark'), [0.04, 0.04, 0.7], 1, 0.5);
    for (let index = 0; index < 5; index += 1) {
      const z = (index - 2) * 0.12;
      aid.box(paint('red'), [0.012, 0.16, 0.03], 1, 0.34, z);
      aid.add(
        paint('sun'),
        new THREE.CylinderGeometry(0.045, 0.045, 0.022, 10).rotateZ(Math.PI / 2),
        1,
        0.31,
        z
      );
    }
    // The top: a cairn and a flag.
    const top = site('summit');
    const cairn = to.at(top.x, top.y, top.z);
    [0.26, 0.21, 0.16, 0.12, 0.08].reduce((y, wide) => {
      cairn.ball(paint('stone'), wide, 0.3, y + wide * 0.45, 0, [1.15, 0.6, 1]);
      return y + wide * 0.85;
    }, 0);
    cairn.rod(paint('paper'), [0.03, 0.025, 1.6, 6], -0.12, -0.1);
    cairn.ball(paint('sun'), 0.05, -0.12, 1.52);
    const banner = kit.mesh(
      new THREE.PlaneGeometry(0.8, 0.46, 10, 2).translate(0.4, 0, 0),
      kit.fabric,
      top.x - 0.12,
      top.y + 1.24,
      top.z
    );
    banner.castShadow = false;
    group.add(banner);
    kit.vanes.push(banner);

    const camp = standOn(to, site('camp'));
    smallTent(kit, camp.at(-0.5, 0, -0.45, -0.9));
    smallTent(kit, camp.at(0.6, 0, -0.35, -2.1, 0.85), 'sun');
    hearth(kit, camp.at(0.05, 0, 0.7), 0.6);

    // The lift: towers up the slope, two ropes and chairs that go round.
    const [low, high] = [site('valley'), { ...top }];
    // It ends below the top, beside the trail.
    const slope = Math.atan2(low.z - high.z, low.x - high.x);
    high.x += Math.cos(slope) * 1.7;
    high.z += Math.sin(slope) * 1.7;
    high.y = groundAt(high.x, high.z);
    const length = Math.hypot(high.x - low.x, high.z - low.z);
    const [ux, uz] = [(high.x - low.x) / length, (high.z - low.z) / length];
    const gauge = 0.32;
    const count = Math.max(3, Math.round(length / 2.6));
    const tops: Array<[number, number, number]> = [];
    for (let index = 0; index <= count; index += 1) {
      const share = index / count;
      const [x, z] = [low.x + ux * length * share, low.z + uz * length * share];
      const ground = groundAt(x, z);
      const line = low.y + (high.y - low.y) * share;
      const y = Math.max(ground + 1.15, line + 1.15);
      tops.push([x, y, z]);
      const end = index === 0 || index === count;
      to.rod(
        paint(end ? 'slate' : 'slate'),
        [end ? 0.12 : 0.07, 0.05, y - ground + 0.3, 7],
        x,
        ground - 0.3,
        z
      );
      const turned = Math.atan2(ux, uz);
      if (end) to.rod(paint('stone'), [gauge + 0.04, gauge + 0.04, 0.09, 16], x, y - 0.04, z);
      else to.box(paint('slate'), [gauge * 2 + 0.16, 0.06, 0.08], x, y, z, [0, turned, 0]);
    }
    for (const side of [-gauge, gauge]) {
      tops.slice(1).forEach(([x, y, z], index) => {
        const [fx, fy, fz] = tops[index];
        small.bar(
          paint('ink'),
          0.022,
          [fx - uz * side, fy, fz + ux * side],
          [x - uz * side, y, z + ux * side]
        );
      });
    }
    const hut = to.at(low.x, low.y, low.z, Math.atan2(ux, uz));
    hut.box(paint('wood'), [0.5, 0.5, 0.5], 0.72, -0.05, -0.1);
    hut.rod(paint('bark'), [0.44, 0.03, 0.3, 4], 0.72, 0.45, -0.1, [0, Math.PI / 4, 0]);
    const chairs = 2 * count + 2;
    const riding = fleet(scene, chairs, (chair) => {
      chair.box(paint('ink'), [0.02, 0.42, 0.02], 0, -0.44);
      chair.box(paint('bark'), [0.16, 0.035, 0.34], 0.04, -0.5);
      chair.box(paint('bark'), [0.03, 0.2, 0.34], -0.04, -0.48);
    });
    const ropeAt = (share: number) => {
      const place = Math.min(count - 0.001, Math.max(0, share * count));
      const index = Math.floor(place);
      const [a, b] = [tops[index], tops[index + 1]];
      return a.map((value, axis) => value + (b[axis] - value) * (place - index));
    };
    move((clock) => {
      for (let index = 0; index < chairs; index += 1) {
        const round = ((index / chairs + (clock * 0.32) / (length * 2)) % 1) * 2;
        const up = round < 1;
        const [x, y, z] = ropeAt(up ? round : 2 - round);
        const side = up ? gauge : -gauge;
        const heading = Math.atan2(uz, ux) + (up ? 0 : Math.PI);
        riding.put(index, x - uz * side, y, z + ux * side, heading);
      }
      riding.done();
    });
    // Hikers, on their way up and down.
    const line = follower(trail, groundAt, 0.4);
    const colors = ['#a84f38', '#c9993f', '#5f7f86', '#e8e0d0', '#6f8050', '#8a5f44', '#557892'];
    const people = hikers(scene, colors.length, colors);
    const rest = 0.7;
    move((clock) => {
      for (const index of colors.keys()) {
        const far = clock * (0.15 + (index % 3) * 0.02);
        const from = (index / colors.length) * (line.length + rest) * 2;
        const { at, turned, walks } = pace(far + from, line.length, rest);
        // Everyone keeps right, and crosses over while turning around.
        const { x, y, z, heading } = line.at(at, 0.09 * Math.cos(turned * Math.PI));
        people.put(index, x, y + 0.05, z, heading + turned * Math.PI, walks ? far : null);
      }
      people.done();
    });
  },
};

// ---------- Theo: space, and all kinds of animals ----------

/** The sun and all eight planets, going round it, the near ones faster. */
function solarSystem(scene: Scene, spot: Standing) {
  const { kit, to, group, move } = scene;
  const { THREE, paint } = kit;
  const model = standOn(to, spot);
  model.rod(paint('ink'), [0.5, 0.42, 0.14, 12], 0, 0);
  model.rod(paint('ink'), [0.06, 0.04, 1.1, 8], 0, 0.1);
  model.ball(kit.lamp(0xffc24a, 0xf2b92f), 0.32, 0, 1.4);
  kit.glow(group, spot.x, spot.y + 1.4, spot.z, 3, 3);
  /** How far out, how large, its color, and how fast. */
  const planets: Array<[string, number, number, PlacePaint, number]> = [
    ['Mercury', 0.5, 0.05, 'stone', 0.52],
    ['Venus', 0.7, 0.08, 'trail', 0.4],
    ['Earth', 0.93, 0.085, 'lake', 0.32],
    ['Mars', 1.14, 0.062, 'red', 0.26],
    ['Jupiter', 1.44, 0.19, 'wood', 0.17],
    ['Saturn', 1.83, 0.155, 'sun', 0.13],
    ['Uranus', 2.15, 0.11, 'ice', 0.1],
    ['Neptune', 2.4, 0.105, 'lake', 0.08],
  ];
  for (const [index, [name, out, size, color, speed]] of planets.entries()) {
    const arm = moving(new THREE.Group());
    const low = 0.42 + index * 0.075;
    arm.position.set(spot.x, spot.y + low, spot.z);
    const parts = joiner(kit, arm);
    const y = 1.4 - low;
    parts.bar(paint('ink'), 0.022, [0, 0, 0], [out, 0, 0]);
    parts.bar(paint('ink'), 0.022, [out, 0, 0], [out, y, 0]);
    parts.ball(paint(color), size, out, y);
    if (name === 'Earth') {
      parts.ball(paint('leaf'), size * 0.7, out + size * 0.34, y + size * 0.3, size * 0.2);
      parts.ball(paint('foam'), 0.028, out + 0.13, y + 0.06, 0.05);
    }
    if (name === 'Jupiter') {
      for (const [band, wide] of [
        [-0.08, 0.176],
        [0.045, 0.188],
      ]) {
        parts.rod(paint('paper'), [wide, wide, 0.035, 14], out, y + band);
      }
    }
    if (name === 'Saturn' || name === 'Uranus') {
      // Uranus lies on its side, and its ring with it.
      const thick = name === 'Saturn' ? 0.032 : 0.008;
      const ring = new THREE.TorusGeometry(size * 1.6, thick, 4, 22);
      ring.scale(1, 1, 0.35).rotateX(name === 'Saturn' ? 1.3 : 0.15);
      parts.add(paint('foam'), ring, out, y);
    }
    parts.done(false);
    group.add(arm);
    move((clock) => (arm.rotation.y = index * 2.4 + clock * speed));
  }
}

export const cosmos: Theme = {
  room: 11,
  pines: 22,
  land: { terrace: 0.8, rough: 1.1, tall: 0.95 },
  sites: [
    { id: 'crater', radius: 2, at: [0, -0.02] },
    { id: 'savanna', radius: 2.8, at: [0.52, 0.42] },
    { id: 'planets', radius: 2.3, at: [-0.52, -0.46] },
    { id: 'dent', radius: 1.1, at: [-0.4, 0.14] },
    { id: 'ice', radius: 1.2, at: [0.86, 0.02] },
  ],
  routes: ({ dock, front, doors }) =>
    trailsTo(
      [front('savanna'), front('crater'), front('planets'), front('dent'), front('ice'), ...doors],
      { dock },
      { width: 0.5 }
    ),
  furnish(scene) {
    const { kit, to, small, group, site, path, random } = scene;
    const { THREE, paint } = kit;
    paveTrails(scene, paint('foam'), 0.4, 0.035);
    // Stars light the way.
    const star = new THREE.Shape();
    for (let index = 0; index < 10; index += 1) {
      const turn = (index / 10) * TURN + Math.PI / 2;
      const wide = index % 2 ? 0.05 : 0.115;
      star[index ? 'lineTo' : 'moveTo'](Math.cos(turn) * wide, Math.sin(turn) * wide);
    }
    const shine = kit.lamp(0xffe08a, 0xf0c440);
    const lit: Array<{ x: number; z: number }> = [];
    const trails = Array.from({ length: scene.places.length + 5 }, (_, at) => path(`trail-${at}`));
    for (const { x, y, z, heading, index } of trails.flatMap((each) => [
      ...along(scene, each, 9, 0.42, 5),
    ])) {
      if (!isFree(scene, x, z, -0.7)) continue;
      // Not on another trail, nor next to another star.
      if (trails.some((each) => each.some((step) => Math.hypot(step.x - x, step.z - z) < 0.36)))
        continue;
      if (lit.some((other) => Math.hypot(other.x - x, other.z - z) < 1.6)) continue;
      lit.push({ x, z });
      small.rod(paint('ink'), [0.018, 0.018, 0.5, 5], x, y - 0.05, z);
      const shape = new THREE.ExtrudeGeometry(star, { depth: 0.04, bevelEnabled: false });
      small.add(shine, shape, x, y + 0.55, z, [0, Math.PI / 2 - heading, 0]);
      if (index % 27 === 5) kit.glow(group, x, y + 0.55, z, 1.3, 1.8);
    }

    // Craters in grey dust, dry and level inside, with a rim that something threw up.
    for (const [id, wide] of [
      ['crater', 1.62],
      ['dent', 0.82],
    ] as const) {
      const hole = site(id);
      scene.cover(paint('stone'), hole, wide);
      const rim = new THREE.TorusGeometry(wide * 0.94, wide * 0.1, 5, 22).rotateX(Math.PI / 2);
      to.add(paint('stone'), rim.scale(1, 0.8, 1), hole.x, hole.y, hole.z);
    }

    // A lander in the crater, with a flag.
    const crater = site('crater');
    const lander = standOn(to, { ...crater, y: crater.y });
    lander.rod(paint('sun'), [0.42, 0.42, 0.26, 8], 0, 0.32);
    lander.rod(paint('foam'), [0.36, 0.22, 0.34, 8], 0, 0.58);
    lander.box(paint('ink'), [0.16, 0.12, 0.03], 0, 0.7, 0.29);
    lander.rod(paint('ink'), [0.16, 0.08, 0.14, 8], 0, 0.18);
    for (let leg = 0; leg < 4; leg += 1) {
      const turn = (leg / 4) * TURN + 0.785;
      const [x, z] = [Math.cos(turn), Math.sin(turn)];
      lander.bar(paint('slate'), 0.045, [x * 0.36, 0.42, z * 0.36], [x * 0.66, 0.04, z * 0.66]);
      lander.rod(paint('sun'), [0.1, 0.1, 0.035, 8], x * 0.66, 0.02, z * 0.66);
    }
    lander.rod(paint('foam'), [0.012, 0.012, 0.7, 5], 0.95, 0, 0.35);
    lander.box(paint('sky'), [0.34, 0.22, 0.015], 1.13, 0.46, 0.35);
    // Someone in a suit.
    lander.rod(paint('foam'), [0.08, 0.1, 0.24, 7], 0.72, 0.1, 0.62);
    lander.ball(paint('foam'), 0.12, 0.72, 0.44, 0.62);
    lander.ball(paint('sun'), 0.085, 0.72, 0.44, 0.68, [1, 0.8, 0.8]);
    lander.box(paint('stone'), [0.16, 0.2, 0.08], 0.72, 0.18, 0.51);
    for (const x of [-0.045, 0.045])
      lander.rod(paint('foam'), [0.05, 0.04, 0.14, 6], 0.72 + x, 0, 0.62);
    // Rocks thrown out around the craters.
    for (const id of ['crater', 'dent']) {
      const { x, z, radius } = site(id);
      for (let index = 0; index < 12; index += 1) {
        const turn = random() * TURN;
        const out = radius * (0.92 + random() * 0.3);
        const [rx, rz] = [x + Math.cos(turn) * out, z + Math.sin(turn) * out];
        if (!isFree(scene, rx, rz)) continue;
        small.ball(
          paint('stone'),
          0.06 + random() * 0.11,
          rx,
          scene.groundAt(rx, rz) + 0.02,
          rz,
          [1.2, 0.8, 1]
        );
      }
    }
    // Something small and round has landed in the other one.
    const dent = standOn(to, site('dent'));
    dent.ball(paint('slate'), 0.34, 0, 0.16);
    for (const [x, y, z] of [
      [0.2, 0.3, 0.12],
      [-0.12, 0.36, 0.16],
      [0.02, 0.2, 0.3],
    ]) {
      dent.ball(paint('ink'), 0.07, x, y, z, [1, 1, 1]);
    }

    solarSystem(scene, site('planets'));
    savanna(scene, site('savanna'));
    waters(scene);
    const ice = standOn(to, site('ice'));
    ice.rod(paint('foam'), [1.1, 0.95, 0.24, 8], 0, -0.1);
    ice.rod(paint('foam'), [0.5, 0.38, 0.26, 7], -0.35, 0.12, -0.35);
    for (const [x, y, z, turn, size] of [
      [-0.35, 0.38, -0.35, -1.2, 0.85],
      [0.25, 0.14, 0.1, -1.8, 0.75],
      [0.55, 0.14, 0.42, -2.4, 0.5],
      [-0.2, 0.14, 0.5, -1.1, 0.7],
    ]) {
      smallAnimal(kit, ice.at(x, y, z, turn, size), 'penguin');
    }
    for (const { x, y, z } of scene.scatter(2, 1))
      smallAnimal(kit, to.at(x, y, z, random() * TURN, 0.9), 'bear');
  },
};

// ---------- Jack: construction, vehicles, fire engines ----------

/** A digger on its tracks, its arm reaching ahead along x. */
function digger(kit: PlaceKit, to: Joiner) {
  const { paint } = kit;
  for (const side of [-0.26, 0.26]) {
    to.box(paint('ink'), [0.9, 0.2, 0.18], 0, 0.02, side);
    for (const x of [-0.38, 0.38])
      to.rod(paint('ink'), [0.12, 0.12, 0.18, 10], x, 0.12, side - 0.09, ACROSS);
  }
  to.rod(paint('stone'), [0.22, 0.22, 0.08, 10], 0, 0.22);
  const top = to.at(0, 0.3, 0, 0.35);
  top.box(paint('sun'), [0.82, 0.3, 0.6], -0.08, 0);
  top.box(paint('sun'), [0.36, 0.12, 0.6], -0.36, 0.3);
  top.box(paint('ink'), [0.34, 0.36, 0.28], 0.12, 0.3, 0.14);
  top.box(paint('sun'), [0.38, 0.05, 0.32], 0.12, 0.66, 0.14);
  top.bar(paint('sun'), 0.13, [0.3, 0.2, -0.12], [0.85, 0.95, -0.12]);
  top.bar(paint('sun'), 0.1, [0.82, 0.95, -0.12], [1.42, 0.5, -0.12]);
  top.bar(paint('foam'), 0.05, [0.42, 0.24, -0.12], [0.74, 0.7, -0.12]);
  top.bar(paint('foam'), 0.05, [0.72, 0.98, -0.12], [1.1, 0.84, -0.12]);
  top.box(paint('stone'), [0.24, 0.26, 0.3], 1.42, 0.2, -0.12, [0, 0, -0.5]);
}

export const worksite: Theme = {
  room: 9,
  pines: 44,
  land: { terrace: 0.9, tall: 0.95, rough: 1.1 },
  sites: [
    { id: 'frame', radius: 2, at: [-0.56, -0.5] },
    { id: 'dig', radius: 2, bowl: 0.7, at: [0, 0.12] },
    { id: 'drill', radius: 1.3, at: [0.62, -0.44] },
    { id: 'top', radius: 0.95, at: [0.5, 0.42] },
  ],
  routes: ({ round, dock, site, front, doors }) => [
    { id: 'road', width: 0.95, stops: round(0.68, 9), steep: 2 },
    // Both leave the round, so that they always meet it.
    { id: 'ramp', width: 0.95, stops: [dock], off: ['road'] },
    { id: 'climb', width: 0.95, stops: [site('top')], off: ['road'] },
    ...trailsTo([front('frame'), front('dig'), front('drill'), ...doors], {
      off: ['ramp', 'road'],
    }),
  ],
  furnish(scene) {
    const { kit, to, small, site, path, move, groundAt, random } = scene;
    const { paint } = kit;
    const road = path('road');
    paveTrails(scene, paint('trail'), 0.42, 0.025);
    for (const each of ['ramp', 'climb', 'road']) dirtTrack(scene, path(each));
    const bed = bedOf(road, groundAt, 0.95);
    for (const share of [0.3, 0.72]) {
      const index = Math.round(road.length * share);
      logCrossing(scene, road, index, bed[index]);
    }

    // Whoever got up the mound first.
    const top = standOn(to, site('top'));
    smallCar(kit, top.at(0, 0.06, 0.1, 0.5, 1.15), paint('red'));
    top.rod(paint('foam'), [0.02, 0.016, 1.1, 5], -0.5, 0, -0.4);
    top.box(paint('sun'), [0.36, 0.22, 0.015], -0.31, 0.86, -0.4);
    for (const [x, z, size] of [
      [0.8, 0.3, 0.2],
      [0.55, 0.75, 0.27],
      [-0.75, 0.35, 0.18],
      [-0.5, 0.75, 0.22],
    ])
      top.ball(paint('stone'), size, x, 0, z, [1.2, 0.8, 1]);

    // A house that isn't finished yet.
    const frame = standOn(to, site('frame'));
    frame.box(paint('stone'), [2.5, 0.34, 1.8], 0, -0.24);
    const [w, d] = [1.12, 0.78];
    for (const x of [-w, -w / 3, w / 3, w]) {
      for (const z of [-d, d]) frame.box(paint('wood'), [0.08, 1, 0.08], x, 0.1, z);
    }
    for (const z of [-d, d]) frame.box(paint('wood'), [w * 2 + 0.1, 0.08, 0.1], 0, 1.1, z);
    for (const x of [-w, w]) {
      frame.box(paint('wood'), [0.1, 0.08, d * 2], x, 1.1);
      frame.box(paint('wood'), [0.08, 1, 0.08], x, 0.1, 0);
    }
    for (const x of [-w, -w / 2, 0]) {
      for (const side of [-1, 1])
        frame.bar(paint('wood'), 0.075, [x, 1.16, side * d], [x, 1.85, 0]);
    }
    frame.box(paint('wood'), [w + 0.1, 0.08, 0.08], -w / 2, 1.82);
    for (let row = 0; row < 4; row += 1) {
      for (let brick = 0; brick < 7 - row; brick += 1) {
        frame.box(
          paint(brick % 2 ? 'red' : 'wood'),
          [0.18, 0.1, 0.1],
          -1.02 + brick * 0.2 + (row % 2) * 0.1,
          0.1 + row * 0.11,
          d + 0.02
        );
      }
    }
    for (const x of [0.75, 1.15]) {
      for (const z of [d + 0.18, d + 0.5])
        frame.box(paint('slate'), [0.04, 1.3, 0.04], x, -0.05, z);
    }
    for (const y of [0.55, 1.1]) frame.box(paint('sun'), [0.5, 0.05, 0.42], 0.95, y, d + 0.34);

    // A digger in its pit, and what it has dug out.
    const dig = site('dig');
    digger(kit, standOn(to, dig, -0.6));
    for (const [x, z, size] of [
      [-1.5, -0.7, 0.55],
      [-1.1, -1.25, 0.42],
    ]) {
      const heap = standOn(to, dig);
      heap.rod(paint('bark'), [size, 0.05, size * 0.9, 8], x, 0.3, z);
    }
    for (let index = 0; index < 7; index += 1) {
      const turn = (index / 7) * TURN;
      const [x, z] = [dig.x + Math.cos(turn) * 1.95, dig.z + Math.sin(turn) * 1.95];
      if (index % 3) cone(kit, small, x, groundAt(x, z), z);
    }
    for (const side of [0, 1]) {
      const turn = 1.4 + side * 1.2;
      const [x, z] = [dig.x + Math.cos(turn) * 2.05, dig.z + Math.sin(turn) * 2.05];
      const fence = to.at(x, groundAt(x, z), z, -turn + Math.PI / 2);
      for (const px of [-0.4, 0.4]) fence.box(paint('ink'), [0.05, 0.4, 0.2], px, 0);
      for (let bar = 0; bar < 5; bar += 1) {
        fence.box(paint(bar % 2 ? 'foam' : 'red'), [0.18, 0.14, 0.04], (bar - 2) * 0.18, 0.24);
      }
    }

    // Where firefighters practice: a tower with a fire that is only painted, and hoses.
    const drill = standOn(to, site('drill'));
    drill.box(paint('stone'), [1.1, 0.3, 1], 0, -0.2);
    for (let floor = 0; floor < 3; floor += 1) {
      drill.box(paint('stone'), [0.9, 0.62, 0.8], 0, 0.1 + floor * 0.7, -0.05);
      drill.box(paint('red'), [1, 0.08, 0.9], 0, 0.72 + floor * 0.7, -0.05);
      drill.box(paint('ink'), [0.34, 0.36, 0.03], 0, 0.22 + floor * 0.7, 0.355);
      if (floor) {
        drill.rod(paint('red'), [0.12, 0.01, 0.3, 5], -0.03, 0.24 + floor * 0.7, 0.37);
        drill.rod(paint('sun'), [0.07, 0.01, 0.18, 5], 0.03, 0.24 + floor * 0.7, 0.4);
      }
    }
    for (const x of [-0.12, 0.12])
      drill.bar(paint('foam'), 0.04, [0.68 + x, 0, 0.75], [0.36 + x * 0.6, 2.2, 0.36]);
    for (let rung = 1; rung < 9; rung += 1) {
      const share = rung / 9;
      drill.box(
        paint('foam'),
        [0.2, 0.025, 0.025],
        0.68 - share * 0.32,
        share * 2.2,
        0.75 - share * 0.39
      );
    }
    drill.rod(paint('red'), [0.09, 0.075, 0.32, 8], -0.72, 0, 0.5);
    drill.ball(paint('red'), 0.09, -0.72, 0.34, 0.5);
    drill.bar(paint('sun'), 0.05, [-0.66, 0.2, 0.52], [-0.2, 0.06, 0.8]);

    // Pipes and boards that wait their turn.
    for (const [index, { x, y, z }] of scene.scatter(5, 0.9).entries()) {
      const pile = to.at(x, y, z, random() * TURN);
      if (index % 2) {
        for (const [px, py] of [
          [-0.14, 0],
          [0.14, 0],
          [0, 0.22],
        ]) {
          pile.rod(paint('stone'), [0.13, 0.13, 0.9, 10], px, 0.12 + py, -0.45, ACROSS);
          pile.rod(paint('ink'), [0.09, 0.09, 0.92, 8], px, 0.12 + py, -0.46, ACROSS);
        }
      } else {
        for (let layer = 0; layer < 3; layer += 1)
          pile.box(paint('wood'), [0.9, 0.08, 0.5 - layer * 0.08], 0, layer * 0.09);
      }
    }

    // Slowly over stones and logs, each rocking in its own way.
    const line = follower(road, groundAt, 0.95);
    const convoy = OFFROADERS.map((build, kind) => ({
      trucks: fleet(scene, 1, (to) => build(kit, to.at(0, 0, 0, 0, 0.8))),
      from: (kind / OFFROADERS.length) * line.length,
    }));
    move((clock) => {
      for (const [kind, { trucks, from }] of convoy.entries()) {
        const far = from + clock * 0.42;
        const { x, y, z, heading, pitch } = line.at(far % line.length);
        const rock = Math.sin(far * 5.3 + kind) * 0.045 + Math.sin(far * 3.1) * 0.03;
        trucks.put(0, x, y + 0.045 + Math.abs(rock) * 0.3, z, heading, pitch + rock);
        trucks.done();
      }
    });
  },
};

// ---------- TopoStack: maps cut from sheets of wood ----------

export const plywood: Theme = {
  room: 9,
  pines: 0,
  finish: 'ply',
  sheets: true,
  sites: [
    { id: 'lake', radius: 2.5, at: [0, -0.04] },
    { id: 'laser', radius: 1.7, at: [-0.5, 0.46] },
    { id: 'compass', radius: 1.25, at: [0.22, 0.66] },
  ],
  routes: ({ dock, front, doors }) =>
    trailsTo([front('compass'), front('lake'), ...doors], { dock }, { steep: 24 }),
  furnish(scene) {
    const { kit, to, small, site, move, group, random } = scene;
    const { THREE, paint } = kit;
    // Burnt into the wood, as the laser does it.
    paveTrails(scene, paint('bark'), 0.16);
    climbSheets(scene, paint('wood'));
    // The laser at work over a small island.
    const laser = site('laser');
    const bed = standOn(to, laser);
    bed.box(paint('ink'), [2.3, 0.16, 1.8], 0, 0);
    bed.box(paint('wood'), [1.9, 0.05, 1.45], 0, 0.16);
    for (const x of [-1.08, 1.08]) bed.box(paint('slate'), [0.13, 0.42, 1.82], x, 0.1);
    const cut = new THREE.CylinderGeometry(0.5, 0.5, 0.06, 9).scale(1.2, 1, 0.85);
    bed.add(paint('bark'), cut, -0.1, 0.22);
    bed.add(
      paint('wood'),
      new THREE.CylinderGeometry(0.32, 0.32, 0.06, 8).scale(1.2, 1, 0.85),
      -0.14,
      0.28
    );
    const gantry = new THREE.Group();
    gantry.position.set(laser.x, laser.y, laser.z);
    gantry.rotation.y = laser.turn;
    const beam = moving(new THREE.Group());
    gantry.add(beam);
    const rail = joiner(kit, beam);
    rail.box(paint('slate'), [2.3, 0.12, 0.14], 0, 0.6);
    for (const x of [-1.08, 1.08]) rail.box(paint('slate'), [0.12, 0.18, 0.2], x, 0.46);
    rail.done(false);
    const head = new THREE.Group();
    beam.add(head);
    const tool = joiner(kit, head);
    tool.box(paint('red'), [0.24, 0.28, 0.24], 0, 0.5, 0.06);
    tool.rod(paint('ink'), [0.02, 0.06, 0.1, 8], 0, 0.4, 0.06);
    const spark = kit.lamp(0xff5a3c, 0xe8432c);
    tool.rod(spark, [0.014, 0.014, 0.2, 5], 0, 0.22, 0.06);
    tool.done(false);
    kit.glow(head, 0, 0.26, 0.06, 0.9, 1.4);
    group.add(gantry);
    move((clock) => {
      beam.position.z = Math.sin(clock * 0.31) * 0.48;
      head.position.x = Math.cos(clock * 0.47) * 0.6;
    });

    // North, as on every map.
    const compass = standOn(small, site('compass'));
    for (let index = 0; index < 4; index += 1) {
      for (const side of [-1, 1]) {
        const half = new THREE.Shape([
          new THREE.Vector2(0, index ? 0.72 : 1.1),
          new THREE.Vector2(side * 0.16, 0.16),
          new THREE.Vector2(0, 0),
        ]);
        compass.add(
          paint(side > 0 ? 'bark' : index ? 'foam' : 'red'),
          new THREE.ExtrudeGeometry(half, { depth: 0.05, bevelEnabled: false }),
          0,
          0.005,
          0,
          [-Math.PI / 2, 0, (index / 4) * TURN]
        );
      }
    }
    compass.add(paint('bark'), new THREE.TorusGeometry(0.62, 0.025, 4, 32), 0, 0.02, 0, ACROSS);

    // Trees of two boards slotted into each other.
    const tree = (scale: number) => {
      const shape = new THREE.Shape([
        new THREE.Vector2(-0.07, -0.05),
        new THREE.Vector2(0.07, -0.05),
        new THREE.Vector2(0.07, 0.25),
        new THREE.Vector2(0.46, 0.25),
        new THREE.Vector2(0.2, 0.72),
        new THREE.Vector2(0.34, 0.72),
        new THREE.Vector2(0.12, 1.14),
        new THREE.Vector2(0.22, 1.14),
        new THREE.Vector2(0, 1.65),
        new THREE.Vector2(-0.22, 1.14),
        new THREE.Vector2(-0.12, 1.14),
        new THREE.Vector2(-0.34, 0.72),
        new THREE.Vector2(-0.2, 0.72),
        new THREE.Vector2(-0.46, 0.25),
        new THREE.Vector2(-0.07, 0.25),
      ]);
      return new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false })
        .translate(0, 0, -0.035)
        .scale(scale, scale, scale);
    };
    for (const [index, { x, y, z }] of scene.scatter(34, 0.55).entries()) {
      const size = 0.6 + random() * 0.55;
      const turn = random() * TURN;
      const color = paint(index % 5 === 0 ? 'leaf' : index % 2 ? 'leaf' : 'lime');
      for (const more of [0, Math.PI / 2]) to.add(color, tree(size), x, y, z, [0, turn + more, 0]);
    }
    // Pins, as on the map someone plans a trip with.
    for (const { x, y, z } of scene.scatter(3, 1)) {
      to.rod(paint('red'), [0.01, 0.17, 0.42, 10], x, y, z);
      to.ball(paint('red'), 0.18, x, y + 0.5, z);
      to.ball(paint('foam'), 0.075, x, y + 0.5, z + 0.13);
    }
  },
};

// ---------- Beepwick: a town of toy vehicles ----------

/** The vehicles that Beepwick prints. */
const PRINTED = [
  ...['sunny', 'penny', 'ridge', 'coral', 'clover', 'kit'],
  ...['ember', 'sprinkle', 'belle', 'dash', 'skipper', 'bramble'],
];

export const toytown: Theme = {
  room: 11,
  pines: 0,
  finish: 'print',
  land: { terrace: 0.9, rough: 0.2, tall: 0.9 },
  sites: [
    { id: 'street', radius: 1.95, at: [0, 0] },
    { id: 'raceway', radius: 1.95, at: [0.03, -0.78] },
    { id: 'spool', radius: 1.1, at: [-0.8, 0.24] },
    { id: 'square', radius: 1.2, at: [0.08, 0.76] },
  ],
  routes: ({ round, dock, front, doors }) => [
    { id: 'road', width: 1.05, stops: round(0.52, 9), steep: 2 },
    // It leaves the road, so that the two always meet.
    { id: 'ramp', width: 0.8, stops: [dock], off: ['road'] },
    ...trailsTo(
      [front('street'), front('raceway'), front('spool'), front('square'), ...doors],
      { off: ['ramp', 'road'] },
      { width: 0.55 }
    ),
  ],
  furnish(scene) {
    const { kit, to, small, group, site, path, pave, put, move, groundAt, random } = scene;
    const { paint, THREE } = kit;
    const road = path('road');
    pave(paint('slate'), path('ramp'), { width: 0.8, lift: 0.035 });
    paveTrails(scene, paint('trail'), 0.46, 0.035);
    for (const side of [-0.55, 0.55])
      pave(paint('foam'), road, { width: 0.09, side, bed: 1.02, lift: 0.075 });
    pave(paint('slate'), road, { width: 1.02, lift: 0.06 });
    pave(paint('sun'), road, { width: 0.06, bed: 1.02, lift: 0.085, dash: [2, 2] });

    // The town itself: its scenery stands back to back, so that it is a town from both sides.
    for (const [id, before, behind] of [
      ['street', 'shops', 'station'],
      ['raceway', 'speedway', 'peaks'],
    ]) {
      const spot = site(id);
      const slab = to.at(spot.x, spot.y, spot.z);
      slab.box(paint('stone'), [3.84, 0.34, 1.1], 0, -0.24);
      for (const [name, z, turn] of [
        [before, 0.07, 0],
        [behind, -0.07, Math.PI],
      ] as const)
        put(name, spot.x, spot.y + 0.1, spot.z + z, turn);
      for (const x of [-1.5, 1.5]) {
        put('lantern', spot.x + x, spot.y + 0.1, spot.z + 0.4);
        kit.glow(group, spot.x + x, spot.y + 0.75, spot.z + 0.42, 1, 2);
      }
    }

    const woods = ['tree', 'fir', 'tree', 'bend', 'fir-small'];
    for (const [index, { x, y, z }] of scene.scatter(56, 1.25).entries()) {
      const size = 0.85 + random() * 0.5;
      const turn = random() * TURN;
      if (put(woods[index % woods.length], x, y - 0.04, z, turn, size * 1.75)) continue;
      to.rod(paint('wood'), [0.06 * size, 0.05 * size, 0.55 * size, 6], x, y - 0.05, z);
      to.ball(paint(index % 3 ? 'leaf' : 'lime'), 0.36 * size, x, y + 0.78 * size, z);
    }
    // Lights at the crossing, and what else stands beside a road.
    const square = site('square');
    const corner = standOn(to, square);
    corner.rod(paint('foam'), [1.05, 1, 0.12, 20], 0, -0.04);
    corner.rod(paint('lime'), [0.7, 0.68, 0.1, 16], 0, 0.06);
    corner.rod(paint('ink'), [0.05, 0.05, 1.5, 8], 0, 0.1);
    corner.box(paint('ink'), [0.3, 0.78, 0.26], 0, 1.3);
    for (const [index, color] of [0xff6a5a, 0xffd25a, 0x7de08a].entries()) {
      const lens = kit.lamp(color, color);
      corner.ball(lens, 0.09, 0, 1.95 - index * 0.23, 0.12, [1, 1, 0.5]);
    }
    for (const [index, name] of ['hydrant', 'flag', 'barrier', 'barrier'].entries()) {
      const turn = square.turn + index * 1.45 + 0.7;
      const [x, z] = [square.x + Math.sin(turn) * 0.8, square.z + Math.cos(turn) * 0.8];
      if (!put(name, x, square.y + 0.08, z, turn)) cone(kit, small.at(x, square.y, z), 0, 0.08, 0);
    }
    // The spool all of it was printed from.
    const spool = standOn(to, site('spool'));
    const across: Turn = [0, 0, -Math.PI / 2];
    for (const x of [-0.42, 0.34])
      spool.rod(paint('foam'), [0.85, 0.85, 0.09, 24], x, 0.82, 0, across);
    spool.rod(paint('sun'), [0.7, 0.7, 0.68, 24], -0.34, 0.82, 0, across);
    for (const x of [-0.24, -0.06, 0.12]) {
      spool.add(
        paint('sun'),
        new THREE.TorusGeometry(0.7, 0.05, 5, 24).rotateY(Math.PI / 2),
        x,
        0.82
      );
    }
    spool.rod(paint('ink'), [0.2, 0.2, 0.9, 12], -0.46, 0.82, 0, across);
    spool.bar(paint('sun'), 0.06, [0.1, 0.06, 0.72], [0.5, 0.05, 1.15]);

    // They never stop, one behind the other in both lanes.
    const line = follower(road, groundAt, 1.02);
    const cars = PRINTED.map((name) => {
      const real = put(name, 0, 0, 0);
      if (real) {
        moving(real);
        real.castShadow = false;
        real.rotation.order = 'YZX';
        return (x: number, y: number, z: number, heading: number, pitch: number) => {
          real.position.set(x, y, z);
          real.rotation.set(0, -heading, pitch);
        };
      }
      const plain = fleet(scene, 1, (car) => smallCar(kit, car.at(0, 0, 0, 0, 0.62), paint('sun')));
      return (x: number, y: number, z: number, heading: number, pitch: number) => {
        plain.put(0, x, y, z, heading, pitch);
        plain.done();
      };
    });
    move((clock) => {
      for (const [index, drive] of cars.entries()) {
        const back = index % 2 === 1;
        const from = (index / cars.length) * line.length;
        const way = (from + clock * (back ? 0.62 : 0.74)) % line.length;
        const { x, y, z, heading, pitch } = line.at(
          back ? line.length - way : way,
          back ? -0.25 : 0.25
        );
        drive(x, y + 0.065, z, heading + (back ? Math.PI : 0), back ? -pitch : pitch);
      }
    });
  },
};

// ---------- Open Logbook: songs around a fire ----------

export const campfire: Theme = {
  room: 9,
  pines: 34,
  land: { terrace: 0.95, rough: 0.6, tall: 0.95 },
  sites: [
    { id: 'fire', radius: 2.2, at: [0, 0.24] },
    { id: 'book', radius: 1.7, at: [-0.62, 0.36] },
    { id: 'camp', radius: 1.7, at: [0.02, -0.62] },
  ],
  routes: ({ dock, front, doors }) =>
    trailsTo([front('book'), front('fire'), front('camp'), ...doors], { dock }),
  furnish(scene) {
    const { kit, to, small, group, site, random } = scene;
    const { THREE, paint } = kit;
    paveTrails(scene, paint('trail'));

    const fire = site('fire');
    const ring = standOn(to, fire);
    hearth(kit, ring, 1.25);
    const flame = kit.lamp(0xff8f35, 0xf0782a);
    ring.rod(flame, [0.24, 0.01, 0.62, 6], 0, 0.08);
    ring.rod(paint('sun'), [0.13, 0.01, 0.42, 5], 0.06, 0.1, 0.05);
    kit.glow(group, fire.x, fire.y + 0.5, fire.z, 1.7, 4.6);
    const mouth = new THREE.Object3D();
    mouth.position.set(fire.x, fire.y + 0.7, fire.z);
    mouth.userData.fire = true;
    group.add(mouth);
    kit.mouths.push(mouth);
    for (let index = 0; index < 6; index += 1) {
      const turn = (index / 6) * TURN;
      bench(kit, ring, Math.sin(turn) * 1.12, Math.cos(turn) * 1.12, 0.78);
    }
    // A guitar leans on one of them.
    const guitar = ring.at(1.18, 0.2, -0.35, 0.8, 0.42);
    guitar.rod(paint('wood'), [0.42, 0.42, 0.18, 14], 0, 0.42, -0.09, ACROSS);
    guitar.rod(paint('wood'), [0.31, 0.31, 0.18, 12], 0, 0.92, -0.09, ACROSS);
    guitar.rod(paint('ink'), [0.14, 0.14, 0.02, 10], 0, 0.76, 0.09, ACROSS);
    guitar.box(paint('bark'), [0.11, 1, 0.07], 0, 0.9, 0.09);
    guitar.box(paint('bark'), [0.18, 0.26, 0.08], 0, 1.86, 0.07);

    // Strings of lights between poles around the fire.
    const posts = Array.from({ length: 5 }, (_, index) => {
      const turn = (index / 5) * TURN + 0.3;
      return [Math.cos(turn) * 2, Math.sin(turn) * 2];
    });
    const bulbs = kit.lamp(0xffd68a, 0xf4e3b4);
    const lights = standOn(small, fire);
    for (const [index, [x, z]] of posts.entries()) {
      ring.rod(paint('bark'), [0.05, 0.035, 1.75, 6], x, -0.15, z);
      const [nx, nz] = posts[(index + 1) % posts.length];
      const drops = 7;
      let before: Turn = [x, 1.55, z];
      for (let drop = 1; drop <= drops; drop += 1) {
        const share = drop / drops;
        const next: Turn = [
          x + (nx - x) * share,
          1.55 - Math.sin(share * Math.PI) * 0.38,
          z + (nz - z) * share,
        ];
        lights.bar(paint('ink'), 0.015, before, next);
        if (drop < drops) lights.ball(bulbs, 0.05, next[0], next[1] - 0.05, next[2]);
        before = next;
      }
    }

    // The notebook, as big as a stage, with a pencil on it.
    const book = standOn(to, site('book')).at(0, 0.12, 0, 0, 1);
    const lean = 0.5;
    const page = (surface: any, w: number, d: number, up: number, side: number) =>
      book.add(
        surface,
        new THREE.BoxGeometry(w, 0.07, d)
          .translate((side * w) / 2, up, 0)
          .rotateZ(side * 0.1)
          .rotateX(lean),
        0,
        0.32,
        0
      );
    for (const side of [-1, 1]) {
      page(paint('bark'), 1.18, 1.6, 0, side);
      page(paint('foam'), 1.1, 1.5, 0.07, side);
      for (let line = 0; line < 6; line += 1) {
        const long = side < 0 || line < 4 ? 0.8 : 0.5;
        book.add(
          paint(side < 0 && line === 0 ? 'red' : 'slate'),
          new THREE.BoxGeometry(long, 0.012, 0.035)
            .translate(side * 0.15 + (side * long) / 2, 0.112, -0.52 + line * 0.2)
            .rotateZ(side * 0.1)
            .rotateX(lean),
          0,
          0.32,
          0
        );
      }
      book.box(paint('bark'), [0.12, 0.8, 0.12], side * 0.8, -0.2, -0.45);
    }
    for (let coil = 0; coil < 8; coil += 1) {
      const z = (coil - 3.5) * 0.19;
      book.add(
        paint('ink'),
        new THREE.TorusGeometry(0.07, 0.015, 4, 10).translate(0, 0.08, z).rotateX(lean),
        0,
        0.32
      );
    }
    const pencil = (surface: any, shape: any) =>
      book.add(
        surface,
        shape
          .rotateZ(Math.PI / 2 - 0.5)
          .translate(0.62, 0.2, 0.2)
          .rotateX(lean),
        0,
        0.32
      );
    pencil(paint('sun'), new THREE.CylinderGeometry(0.055, 0.055, 0.9, 6));
    pencil(paint('wood'), new THREE.CylinderGeometry(0.055, 0.01, 0.16, 6).translate(0, -0.53, 0));
    pencil(paint('red'), new THREE.CylinderGeometry(0.056, 0.056, 0.1, 6).translate(0, 0.5, 0));

    const camp = standOn(to, site('camp'));
    smallTent(kit, camp.at(-0.75, 0, -0.35, -0.8, 1.1));
    smallTent(kit, camp.at(0.7, 0, -0.45, -2.2), 'sun');
    camp.rod(paint('red'), [0.3, 0.3, 0.26, 14], 0, 0, 0.7);
    for (const y of [0, 0.24]) camp.rod(paint('foam'), [0.32, 0.32, 0.05, 14], 0, y, 0.7);

    // Round trees, and poppies in the grass.
    for (const { x, y, z } of scene.scatter(14, 0.9)) {
      const size = 0.8 + random() * 0.5;
      to.rod(paint('bark'), [0.07 * size, 0.05 * size, 0.6 * size, 6], x, y - 0.05, z);
      to.ball(
        paint(random() < 0.5 ? 'slate' : 'leaf'),
        0.42 * size,
        x,
        y + 0.86 * size,
        z,
        [1, 1.05, 1]
      );
    }
    for (const { x, y, z } of scene.scatter(70, 0.35)) {
      for (let bloom = 0; bloom < 3; bloom += 1) {
        const [px, pz] = [x + (random() - 0.5) * 0.4, z + (random() - 0.5) * 0.4];
        small.add(
          paint(random() < 0.75 ? 'red' : 'sun'),
          new THREE.ConeGeometry(0.06, 0.06, 5).rotateX(Math.PI),
          px,
          // Each at a height of its own, for where two of them meet.
          y + 0.16 + bloom * 0.012,
          pz
        );
        small.add(paint('leaf'), new THREE.BoxGeometry(0.014, 0.16, 0.014), px, y + 0.07, pz);
      }
    }
  },
};
