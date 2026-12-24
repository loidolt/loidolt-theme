/** What stands, lies and moves around the buildings of each themed island. */
import { joiner, type Joiner, type Turn } from './world-join.js';
import { moving } from './world-bake.js';
import { bedOf, headingAt, PACE, type Step } from './world-paths.js';
import type { PlaceKit, PlacePaint } from './world-places.js';
import { TINTS, type Scene, type Standing, type Theme } from './world-themes.js';
import { smallAnimal, smallCar, smallPerson, smallPlane, smallTent, wheels } from './world-toys.js';

const TURN = Math.PI * 2;
/** Turns something that lies along z around x, and back. */
const FLAT: Turn = [-Math.PI / 2, 0, 0];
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
    put(index: number, x: number, y: number, z: number, heading: number, pitch = 0) {
      place.compose(at.set(x, y, z), turn.setFromEuler(angle.set(0, -heading, pitch)), one);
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

/** Goes there and back again, turning around at the ends. */
function pace(distance: number, length: number) {
  const along = ((distance % (length * 2)) + length * 2) % (length * 2);
  return along < length ? { at: along, back: false } : { at: length * 2 - along, back: true };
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
    to.box(paint('accent'), [0.13, 1.15, 0.13], 0, -0.1, (side * wide) / 2);
    to.ball(paint('sun'), 0.09, 0, 1.12, (side * wide) / 2);
  }
  to.box(paint('accent'), [0.09, 0.34, wide], 0, 0.8);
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

// ---------- Chris: aviation, a workshop, computers, and the outdoors ----------

export const airfield: Theme = {
  room: 9,
  pines: 130,
  land: { terrace: 0.8, tall: 0.62 },
  sites: [
    { id: 'apron', radius: 2.7, where: 'front' },
    { id: 'desk', radius: 1.35 },
    { id: 'camp', radius: 1.45, where: 'high' },
  ],
  routes: ({ dock, site, doors }) => [
    { id: 'taxiway', width: 1, stops: [dock, site('apron')], steep: 1.5 },
    ...doors
      .slice(0, 4)
      .map((door, index) => ({ id: `walk-${index}`, width: 0.42, stops: [site('apron'), door] })),
    { id: 'hike', width: 0.36, stops: [site('desk'), site('camp')] },
  ],
  furnish(scene) {
    const { kit, to, small, group, site, path, pave, places } = scene;
    const { THREE, paint } = kit;
    const apron = site('apron');
    for (let index = 0; index < Math.min(4, places.length); index += 1)
      pave(paint('trail'), path(`walk-${index}`), { width: 0.42, lift: 0.03 });
    pave(paint('trail'), path('hike'), { width: 0.34, lift: 0.03 });
    const taxiway = path('taxiway');
    pave(paint('slate'), taxiway, { width: 1.05, lift: 0.045 });
    const outside = taxiway.filter(({ x, z }) => Math.hypot(x - apron.x, z - apron.z) > 2.3);
    pave(paint('sun'), outside, { width: 0.07, bed: 1.05, lift: 0.075 });
    // Blue lights along both edges, as at any airport.
    const blue = kit.lamp(0x5f9bff, 0x3f6fc8);
    for (const side of [-0.62, 0.62]) {
      for (const { x, y, z } of along(scene, taxiway, 4, side)) {
        if (Math.hypot(x - apron.x, z - apron.z) < apron.radius * 0.86) continue;
        small.rod(paint('ink'), [0.03, 0.03, 0.09, 5], x, y, z);
        small.ball(blue, 0.055, x, y + 0.12, z);
      }
    }
    const field = standOn(to, apron);
    field.rod(paint('slate'), [2.35, 2.3, 0.5, 28], 0, -0.44);
    for (let index = 0; index < 14; index += 1) {
      const turn = (index / 14) * TURN;
      standOn(small, apron).ball(blue, 0.055, Math.cos(turn) * 2.2, 0.1, Math.sin(turn) * 2.2);
    }
    // A wind rose on the ground, for setting a compass by.
    const rose = standOn(small, apron);
    rose.add(paint('foam'), new THREE.RingGeometry(1.42, 1.52, 40), 0, 0.075, 0, FLAT);
    for (let index = 0; index < 8; index += 1) {
      const long = index % 2 ? 0.85 : 1.36;
      for (const side of [-1, 1]) {
        const half = new THREE.Shape([
          new THREE.Vector2(0, long),
          new THREE.Vector2(side * 0.17, 0.3),
          new THREE.Vector2(0, 0),
        ]);
        rose.add(
          paint(side > 0 ? 'foam' : index % 2 ? 'sun' : 'accent'),
          new THREE.ExtrudeGeometry(half, { depth: 0.012, bevelEnabled: false }),
          0,
          0.066,
          0,
          [-Math.PI / 2, 0, (index / 8) * TURN]
        );
      }
    }
    smallPlane(kit, standOn(to, apron, -0.9).at(0.1, 0.06, 0.1, 0, 0.92));
    // Fuel, a cart and chocks beside it.
    const edge = standOn(to, apron, 2.4);
    edge.rod(paint('red'), [0.24, 0.24, 0.8, 12], 0, 0.42, 1.55, [0, 0, -Math.PI / 2]);
    edge.box(paint('ink'), [0.7, 0.12, 0.3], 0.4, 0.1, 1.55);
    edge.box(paint('sun'), [0.26, 0.3, 0.3], -0.25, 0.08, 1.55);
    for (const x of [-0.8, -0.62])
      cone(kit, small.at(apron.x, apron.y, apron.z, apron.turn + 2.4), x, 0.07, 1.7);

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
    desk.box(paint('accent'), [0.22, 0.03, 0.02], 0.32, 0.4, 0.13);
    desk.box(paint('foam'), [1.2, 0.09, 0.42], 0, 0.12, 0.52, [0.06, 0, 0]);
    for (let row = 0; row < 3; row += 1) {
      for (let key = 0; key < 9; key += 1) {
        const special = (row === 0 && key === 0) || (row === 2 && key === 8);
        small
          .at(site('desk').x, site('desk').y, site('desk').z, site('desk').turn)
          .box(
            paint(special ? 'accent' : 'stone'),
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
    tall: 0.72,
    rough: 1.4,
    crest: 6.6,
    settled: 3,
  },
  sites: [
    { id: 'summit', radius: 0.55, where: 'summit' },
    { id: 'finish', radius: 1.7, where: 'front' },
    { id: 'valley', radius: 1, where: 'low' },
    { id: 'camp', radius: 1.4 },
  ],
  routes: ({ site, dock, doors }) => [
    { id: 'start', width: 0.6, stops: [dock, site('finish')] },
    { id: 'trail', width: 0.5, stops: [site('finish'), site('camp'), site('summit')], steep: 24 },
    ...doors.map((door, index) => ({
      id: `walk-${index}`,
      width: 0.4,
      stops: [site('finish'), door],
    })),
  ],
  furnish(scene) {
    const { kit, to, small, group, site, path, pave, places, move, groundAt } = scene;
    const { THREE, paint } = kit;
    const trail = path('trail');
    places.forEach((_, index) =>
      pave(paint('trail'), path(`walk-${index}`), { width: 0.36, lift: 0.03 })
    );
    pave(paint('trail'), path('start'), { width: 0.6, lift: 0.04 });
    pave(paint('trail'), trail, { width: 0.4, lift: 0.05 });
    // Little flags show the way to the top.
    for (const side of [-0.36, 0.36]) {
      for (const { x, y, z, heading } of along(scene, trail, 7, side, side > 0 ? 3 : 6)) {
        small.rod(paint('ink'), [0.012, 0.012, 0.3, 4], x, y - 0.03, z);
        small.box(
          paint('accent'),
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
      tent.rod(paint(z > 0 ? 'accent' : 'foam'), [0.62, 0.04, 0.36, 4], 0, 0.68, 0, [
        0,
        Math.PI / 4,
        0,
      ]);
      for (const px of [-0.38, 0.38]) {
        for (const pz of [-0.38, 0.38]) tent.box(paint('paper'), [0.035, 0.7, 0.035], px, 0, pz);
      }
      tent.box(paint('foam'), [0.6, 0.3, 0.26], 0, 0, 0);
      for (const [index, cup] of [-0.2, -0.07, 0.06, 0.19].entries()) {
        tent.rod(paint(index % 2 ? 'accent' : 'sun'), [0.028, 0.035, 0.07, 6], cup, 0.3, 0);
      }
    }
    // Medals wait on a rack.
    for (const z of [-0.5, 0.5]) aid.box(paint('bark'), [0.04, 0.5, 0.04], 1, 0, z * 0.6);
    aid.box(paint('bark'), [0.04, 0.04, 0.7], 1, 0.5);
    for (let index = 0; index < 5; index += 1) {
      const z = (index - 2) * 0.12;
      aid.box(paint('accent'), [0.012, 0.16, 0.03], 1, 0.34, z);
      aid.add(
        paint('sun'),
        new THREE.CylinderGeometry(0.045, 0.045, 0.015, 10).rotateZ(Math.PI / 2),
        1,
        0.31,
        z
      );
    }
    // The top: a cairn and a flag in her color.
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
        paint(end ? 'accent' : 'slate'),
        [end ? 0.12 : 0.07, 0.05, y - ground + 0.3, 7],
        x,
        ground - 0.3,
        z
      );
      const turned = Math.atan2(ux, uz);
      if (end) to.rod(paint('accent'), [gauge + 0.04, gauge + 0.04, 0.09, 16], x, y - 0.04, z);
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
    hut.rod(paint('accent'), [0.44, 0.03, 0.3, 4], 0.72, 0.45, -0.1, [0, Math.PI / 4, 0]);
    const chairs = 2 * count + 2;
    const riding = fleet(scene, chairs, (chair) => {
      chair.box(paint('ink'), [0.02, 0.42, 0.02], 0, -0.44);
      chair.box(paint('accent'), [0.16, 0.035, 0.34], 0.04, -0.5);
      chair.box(paint('accent'), [0.03, 0.2, 0.34], -0.04, -0.48);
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
    // Runners, on their way up and down.
    const line = follower(trail, groundAt, 0.4);
    const shirt = paint('foam');
    const colors = [TINTS.purple, '#c9993f', '#a84f38', TINTS.teal, TINTS.purple, '#e8e0d0'];
    const runners = fleet(scene, 7, (runner) => smallPerson(kit, runner, shirt), {
      surface: shirt,
      colors,
    });
    move((clock) => {
      for (let index = 0; index < 7; index += 1) {
        const speed = 0.42 + (index % 3) * 0.07;
        const { at, back } = pace(clock * speed + (index / 7) * line.length * 2, line.length);
        const { x, y, z, heading } = line.at(at, back ? -0.09 : 0.09);
        const hop = Math.abs(Math.sin(clock * 5.2 + index)) * 0.035;
        runners.put(index, x, y + 0.05 + hop, z, heading + (back ? Math.PI : 0));
      }
      runners.done();
    });
  },
};

// ---------- Theo: space, and all kinds of animals ----------

export const cosmos: Theme = {
  room: 11,
  pines: 22,
  land: { terrace: 0.7, rough: 1.2, tall: 0.6 },
  sites: [
    { id: 'crater', radius: 2.3, bowl: 0.75 },
    { id: 'savanna', radius: 2.3, where: 'low' },
    { id: 'planets', radius: 1.5, where: 'high' },
    { id: 'dent', radius: 1.1, bowl: 0.45 },
    { id: 'ice', radius: 1.2, where: 'shore' },
  ],
  routes: ({ dock, site, doors }) => [
    { id: 'walk', width: 0.5, stops: [dock, site('savanna'), ...doors, site('planets')] },
  ],
  furnish(scene) {
    const { kit, to, small, group, site, path, pave, move, random } = scene;
    const { THREE, paint } = kit;
    const walk = path('walk');
    pave(paint('foam'), walk, { width: 0.42, lift: 0.035 });
    // Stars light the way.
    const star = new THREE.Shape();
    for (let index = 0; index < 10; index += 1) {
      const turn = (index / 10) * TURN + Math.PI / 2;
      const wide = index % 2 ? 0.05 : 0.115;
      star[index ? 'lineTo' : 'moveTo'](Math.cos(turn) * wide, Math.sin(turn) * wide);
    }
    const shine = kit.lamp(0xffe08a, 0xf0c440);
    for (const { x, y, z, heading, index } of along(scene, walk, 9, 0.42)) {
      if (!isFree(scene, x, z, -0.7)) continue;
      small.rod(paint('ink'), [0.018, 0.018, 0.5, 5], x, y - 0.05, z);
      const shape = new THREE.ExtrudeGeometry(star, { depth: 0.04, bevelEnabled: false });
      small.add(shine, shape, x, y + 0.55, z, [0, Math.PI / 2 - heading, 0]);
      if (index % 27 === 2) kit.glow(group, x, y + 0.55, z, 1.3, 1.8);
    }

    // A lander in the crater, with its tracks and a flag.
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
    lander.box(paint('accent'), [0.34, 0.22, 0.015], 1.13, 0.46, 0.35);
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
        const out = radius * (0.95 + random() * 0.35);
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
    dent.ball(paint('slate'), 0.34, 0, 0.12);
    for (const [x, y, z] of [
      [0.2, 0.3, 0.12],
      [-0.12, 0.36, 0.16],
      [0.02, 0.2, 0.3],
    ]) {
      dent.ball(paint('ink'), 0.07, x, y, z, [1, 1, 1]);
    }

    // The sun and its planets, going round.
    const planets = site('planets');
    const model = standOn(to, planets);
    model.rod(paint('ink'), [0.5, 0.42, 0.14, 12], 0, 0);
    model.rod(paint('ink'), [0.06, 0.04, 1.1, 8], 0, 0.1);
    model.ball(kit.lamp(0xffc24a, 0xf2b92f), 0.3, 0, 1.35);
    kit.glow(group, planets.x, planets.y + 1.35, planets.z, 3, 3);
    const orbits: Array<[number, number, PlacePaint, number]> = [
      [0.56, 0.08, 'stone', 0.5],
      [0.82, 0.13, 'accent', 0.33],
      [1.12, 0.1, 'red', 0.24],
      [1.45, 0.2, 'sun', 0.15],
    ];
    for (const [index, [out, size, color, speed]] of orbits.entries()) {
      const arm = moving(new THREE.Group());
      arm.position.set(planets.x, planets.y + 0.62 + index * 0.13, planets.z);
      const parts = joiner(kit, arm);
      parts.bar(paint('ink'), 0.03, [0, 0, 0], [out, 0, 0]);
      parts.bar(paint('ink'), 0.03, [out, 0, 0], [out, 0.6 - index * 0.13, 0]);
      parts.ball(paint(color), size, out, 0.7 - index * 0.13);
      if (index === 3) {
        const ring = new THREE.TorusGeometry(0.31, 0.03, 4, 20).rotateX(1.35);
        parts.add(paint('foam'), ring, out, 0.7 - index * 0.13);
      }
      parts.done(false);
      arm.rotation.y = index * 1.9;
      group.add(arm);
      move((clock) => (arm.rotation.y = index * 1.9 + clock * speed));
    }

    // Animals from everywhere, on grass of their own.
    const savanna = site('savanna');
    scene.cover(paint('lime'), savanna, savanna.radius * 1.05);
    const herd = standOn(to, savanna);
    for (const [name, x, z, turn, size] of [
      ['giraffe', -1.2, -0.7, -0.5, 1.15],
      ['giraffe', -0.45, -1.2, -0.9, 0.85],
      ['elephant', 0.95, -0.6, -2.3, 1.15],
      ['elephant', 0.35, -0.15, -2, 0.65],
      ['lion', -0.9, 0.75, -1, 0.95],
      ['turtle', 0.95, 0.95, -1.8, 0.7],
    ] as const) {
      smallAnimal(kit, herd.at(x, 0, z, turn, size), name);
    }
    for (const [x, z] of [
      [-1.75, 0.2],
      [1.7, 0.15],
    ]) {
      // Trees with flat tops, for whoever has a long neck.
      herd.bar(paint('bark'), 0.09, [x, -0.1, z], [x + 0.12, 1.1, z]);
      herd.bar(paint('bark'), 0.06, [x + 0.08, 0.7, z], [x - 0.22, 1.12, z + 0.1]);
      herd.ball(paint('leaf'), 0.62, x, 1.22, z, [1.1, 0.24, 1]);
      herd.ball(paint('lime'), 0.4, x + 0.1, 1.36, z, [1.1, 0.26, 1]);
    }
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
  top.box(paint('accent'), [0.82, 0.3, 0.6], -0.08, 0);
  top.box(paint('accent'), [0.36, 0.12, 0.6], -0.36, 0.3);
  top.box(paint('ink'), [0.34, 0.36, 0.28], 0.12, 0.3, 0.14);
  top.box(paint('accent'), [0.38, 0.05, 0.32], 0.12, 0.66, 0.14);
  top.bar(paint('accent'), 0.13, [0.3, 0.2, -0.12], [0.85, 0.95, -0.12]);
  top.bar(paint('accent'), 0.1, [0.82, 0.95, -0.12], [1.42, 0.5, -0.12]);
  top.bar(paint('foam'), 0.05, [0.42, 0.24, -0.12], [0.74, 0.7, -0.12]);
  top.bar(paint('foam'), 0.05, [0.72, 0.98, -0.12], [1.1, 0.84, -0.12]);
  top.box(paint('stone'), [0.24, 0.26, 0.3], 1.42, 0.2, -0.12, [0, 0, -0.5]);
}

const TRUCKS: Array<(kit: PlaceKit, to: Joiner) => void> = [
  // A fire engine.
  (kit, to) => {
    const { paint } = kit;
    to.box(paint('red'), [1.05, 0.34, 0.42], -0.08, 0.15);
    to.box(paint('red'), [0.36, 0.52, 0.42], 0.56, 0.15);
    to.box(paint('ink'), [0.2, 0.18, 0.44], 0.62, 0.42);
    to.box(paint('foam'), [1.42, 0.06, 0.44], 0.02, 0.26);
    to.box(paint('sky'), [0.1, 0.08, 0.32], 0.5, 0.67);
    for (const side of [-0.1, 0.1])
      to.bar(paint('foam'), 0.035, [-0.68, 0.56, side], [0.34, 0.7, side]);
    for (let rung = 0; rung < 7; rung += 1) {
      to.box(paint('foam'), [0.025, 0.025, 0.2], -0.62 + rung * 0.15, 0.555 + rung * 0.021);
    }
    wheels(kit, to, 0.13, [-0.42, 0.5], 0.2);
  },
  // A dump truck with a full load.
  (kit, to) => {
    const { paint } = kit;
    to.box(paint('ink'), [1.25, 0.08, 0.34], 0, 0.15);
    to.box(paint('accent'), [0.36, 0.42, 0.44], 0.46, 0.2);
    to.box(paint('ink'), [0.2, 0.16, 0.46], 0.52, 0.42);
    to.box(paint('sun'), [0.8, 0.3, 0.5], -0.22, 0.23);
    to.ball(paint('bark'), 0.3, -0.22, 0.5, 0, [1.15, 0.5, 0.75]);
    wheels(kit, to, 0.14, [-0.4, -0.12, 0.46], 0.2);
  },
  // A cement mixer.
  (kit, to) => {
    const { paint } = kit;
    to.box(paint('ink'), [1.25, 0.08, 0.34], 0, 0.15);
    to.box(paint('accent'), [0.36, 0.42, 0.44], 0.46, 0.2);
    to.box(paint('ink'), [0.2, 0.16, 0.46], 0.52, 0.42);
    const lean: Turn = [0, 0, -1.25];
    to.rod(paint('foam'), [0.14, 0.27, 0.32, 10], -0.62, 0.46, 0, lean);
    to.rod(paint('accent'), [0.27, 0.27, 0.16, 10], -0.32, 0.56, 0, lean);
    to.rod(paint('foam'), [0.27, 0.16, 0.24, 10], -0.17, 0.61, 0, lean);
    to.box(paint('stone'), [0.12, 0.24, 0.3], -0.42, 0.2);
    wheels(kit, to, 0.14, [-0.4, -0.12, 0.46], 0.2);
  },
];

export const worksite: Theme = {
  room: 11,
  pines: 20,
  land: { terrace: 0.75, tall: 0.62 },
  sites: [
    { id: 'frame', radius: 2 },
    { id: 'dig', radius: 2, bowl: 0.6, where: 'low' },
    { id: 'drill', radius: 1.3 },
  ],
  routes: ({ round, dock, site }) => [
    { id: 'road', width: 1, stops: round(0.62, 9), steep: 2 },
    { id: 'ramp', width: 0.8, stops: [dock, round(0.62, 9)[0]] },
    { id: 'track', width: 0.5, stops: [round(0.62, 9)[3], site('frame')] },
  ],
  furnish(scene) {
    const { kit, to, small, site, path, pave, move, groundAt, random } = scene;
    const { paint } = kit;
    const road = path('road');
    pave(paint('trail'), path('track'), { width: 0.5, lift: 0.025 });
    pave(paint('slate'), path('ramp'), { width: 0.8, lift: 0.04 });
    pave(paint('slate'), road, { width: 1, lift: 0.05 });
    pave(paint('foam'), road, { width: 0.055, bed: 1, lift: 0.08, dash: [2, 2] });
    for (const { x, y, z } of along(scene, road, 8, 0.66))
      if (isFree(scene, x, z)) cone(kit, small, x, y, z);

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
          paint(brick % 2 ? 'red' : 'accent'),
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
          pile.rod(paint('accent'), [0.13, 0.13, 0.9, 10], px, 0.12 + py, -0.45, ACROSS);
          pile.rod(paint('ink'), [0.09, 0.09, 0.92, 8], px, 0.12 + py, -0.46, ACROSS);
        }
      } else {
        for (let layer = 0; layer < 3; layer += 1)
          pile.box(paint('wood'), [0.9, 0.08, 0.5 - layer * 0.08], 0, layer * 0.09);
      }
    }

    const line = follower(road, groundAt, 1);
    const convoy = TRUCKS.flatMap((build, kind) => {
      const trucks = fleet(scene, 1, (to) => build(kit, to.at(0, 0, 0, 0, 0.78)));
      return [{ trucks, from: (kind / TRUCKS.length) * line.length }];
    });
    move((clock) => {
      for (const { trucks, from } of convoy) {
        const { x, y, z, heading, pitch } = line.at((from + clock * 0.55) % line.length, 0.24);
        trucks.put(0, x, y + 0.07, z, heading, pitch);
        trucks.done();
      }
    });
  },
};

// ---------- TopoStack: maps cut from sheets of wood ----------

export const plywood: Theme = {
  room: 9,
  pines: 0,
  sheets: true,
  sites: [
    { id: 'lake', radius: 2.5 },
    { id: 'laser', radius: 1.7, where: 'low' },
    { id: 'compass', radius: 1.25, where: 'front' },
  ],
  furnish(scene) {
    const { kit, to, small, site, move, group, random } = scene;
    const { THREE, paint } = kit;
    // The laser at work over a small island.
    const laser = site('laser');
    const bed = standOn(to, laser);
    bed.box(paint('ink'), [2.3, 0.16, 1.8], 0, 0);
    bed.box(paint('wood'), [1.9, 0.05, 1.45], 0, 0.16);
    for (const x of [-1.08, 1.08]) bed.box(paint('slate'), [0.13, 0.42, 1.8], x, 0.1);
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
    tool.box(paint('accent'), [0.24, 0.28, 0.24], 0, 0.5, 0.06);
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
          paint(side > 0 ? 'bark' : index ? 'foam' : 'accent'),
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
      const color = paint(index % 5 === 0 ? 'accent' : index % 2 ? 'leaf' : 'lime');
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

export const toytown: Theme = {
  room: 9,
  pines: 0,
  land: { terrace: 0.5, rough: 0.35, tall: 0.55 },
  sites: [
    { id: 'picnic', radius: 1.5, where: 'high' },
    { id: 'spool', radius: 1.1 },
    { id: 'square', radius: 1.2, where: 'front' },
  ],
  routes: ({ round, dock, site }) => {
    const loop = round(0.64, 9);
    return [
      { id: 'road', width: 1.05, stops: loop, steep: 2 },
      { id: 'ramp', width: 0.8, stops: [dock, loop[0]] },
      { id: 'lane', width: 0.6, stops: [loop[4], site('picnic')] },
    ];
  },
  furnish(scene) {
    const { kit, to, small, site, path, pave, move, groundAt, random } = scene;
    const { paint, THREE } = kit;
    const road = path('road');
    pave(paint('slate'), path('ramp'), { width: 0.8, lift: 0.035 });
    pave(paint('slate'), path('lane'), { width: 0.55, lift: 0.035 });
    for (const side of [-0.55, 0.55])
      pave(paint('foam'), road, { width: 0.09, side, bed: 1.02, lift: 0.075 });
    pave(paint('slate'), road, { width: 1.02, lift: 0.06 });
    pave(paint('sun'), road, { width: 0.06, bed: 1.02, lift: 0.085, dash: [2, 2] });

    // Trees like sweets on a stick.
    const crowns: PlacePaint[] = ['lime', 'leaf', 'lime', 'sun'];
    for (const [index, { x, y, z }] of scene.scatter(46, 0.7).entries()) {
      const size = 0.75 + random() * 0.5;
      to.rod(paint('wood'), [0.06 * size, 0.05 * size, 0.55 * size, 6], x, y - 0.05, z);
      to.ball(paint(crowns[index % 4]), 0.36 * size, x, y + 0.78 * size, z);
    }
    // Lights at the crossing, and cones around it.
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
    for (let index = 0; index < 6; index += 1) {
      const turn = (index / 6) * TURN;
      cone(kit, standOn(small, square), Math.cos(turn) * 0.85, 0.08, Math.sin(turn) * 0.85);
    }
    // The spool all of it was printed from.
    const spool = standOn(to, site('spool'));
    const across: Turn = [0, 0, -Math.PI / 2];
    for (const x of [-0.42, 0.34])
      spool.rod(paint('foam'), [0.85, 0.85, 0.09, 24], x, 0.82, 0, across);
    spool.rod(paint('accent'), [0.7, 0.7, 0.68, 24], -0.34, 0.82, 0, across);
    for (const x of [-0.24, -0.06, 0.12]) {
      spool.add(
        paint('accent'),
        new THREE.TorusGeometry(0.7, 0.05, 5, 24).rotateY(Math.PI / 2),
        x,
        0.82
      );
    }
    spool.rod(paint('ink'), [0.2, 0.2, 0.9, 12], -0.46, 0.82, 0, across);
    spool.bar(paint('accent'), 0.06, [0.1, 0.06, 0.72], [0.5, 0.05, 1.15]);

    // The end of the day: a table with a view, and a kite over it.
    const picnic = standOn(to, site('picnic'));
    picnic.box(paint('red'), [0.9, 0.05, 0.5], 0, 0.36);
    for (const x of [-0.3, 0.3]) picnic.box(paint('foam'), [0.1, 0.055, 0.5], x, 0.36);
    for (const x of [-0.32, 0.32]) {
      picnic.bar(paint('foam'), 0.05, [x, 0, -0.4], [x, 0.38, 0.12]);
      picnic.bar(paint('foam'), 0.05, [x, 0, 0.4], [x, 0.38, -0.12]);
    }
    for (const z of [-0.42, 0.42]) picnic.box(paint('foam'), [0.9, 0.05, 0.16], 0, 0.2, z);
    picnic.box(paint('wood'), [0.2, 0.14, 0.14], 0.12, 0.41);
    picnic.rod(paint('foam'), [0.03, 0.025, 1.3, 6], 0.95, 0, -0.5);
    picnic.rod(paint('red'), [0.72, 0.03, 0.3, 8], 0.95, 1.15, -0.5);

    // They never stop: cars, one behind the other, in both lanes.
    const line = follower(road, groundAt, 1.02);
    const count = Math.max(5, Math.min(12, Math.round(line.length / 4)));
    const coat = paint('foam');
    const colors = ['#c9993f', '#a84f38', '#6f8050', '#b9733c', '#557892', '#ebe3d2'];
    const cars = fleet(scene, count, (car) => smallCar(kit, car.at(0, 0, 0, 0, 0.62), coat), {
      surface: coat,
      colors,
    });
    move((clock) => {
      for (let index = 0; index < count; index += 1) {
        const back = index % 2 === 1;
        const from = (index / count) * line.length;
        const way = (from + clock * (back ? 0.62 : 0.74)) % line.length;
        const { x, y, z, heading, pitch } = line.at(
          back ? line.length - way : way,
          back ? -0.25 : 0.25
        );
        cars.put(index, x, y + 0.075, z, heading + (back ? Math.PI : 0), back ? -pitch : pitch);
      }
      cars.done();
    });
  },
};

// ---------- Open Logbook: songs around a fire ----------

export const campfire: Theme = {
  room: 9,
  pines: 34,
  land: { terrace: 0.6, rough: 0.7, tall: 0.6 },
  sites: [
    { id: 'fire', radius: 2.2, where: 'low' },
    { id: 'book', radius: 1.7, where: 'front' },
    { id: 'camp', radius: 1.7 },
  ],
  routes: ({ dock, site, doors }) => [
    { id: 'walk', width: 0.5, stops: [dock, site('book'), site('fire'), ...doors] },
    { id: 'path', width: 0.4, stops: [site('fire'), site('camp')] },
  ],
  furnish(scene) {
    const { kit, to, small, group, site, path, pave, random } = scene;
    const { THREE, paint } = kit;
    pave(paint('trail'), path('walk'), { width: 0.42, lift: 0.03 });
    pave(paint('trail'), path('path'), { width: 0.34, lift: 0.03 });

    const fire = site('fire');
    const ring = standOn(to, fire);
    hearth(kit, ring, 1.25);
    const flame = kit.lamp(0xff8f35, 0xf0782a);
    ring.rod(flame, [0.24, 0.01, 0.62, 6], 0, 0.08);
    ring.rod(paint('sun'), [0.13, 0.01, 0.42, 5], 0.06, 0.1, 0.05);
    kit.glow(group, fire.x, fire.y + 0.5, fire.z, 1.7, 4.6);
    const mouth = new THREE.Object3D();
    mouth.position.set(fire.x, fire.y + 0.7, fire.z);
    group.add(mouth);
    kit.mouths.push(mouth);
    for (let index = 0; index < 6; index += 1) {
      const turn = (index / 6) * TURN;
      bench(kit, ring, Math.sin(turn) * 1.12, Math.cos(turn) * 1.12, 0.78);
    }
    // A guitar leans on one of them.
    const guitar = ring.at(1.18, 0.2, -0.35, 0.8, 0.42);
    guitar.rod(paint('accent'), [0.42, 0.42, 0.18, 14], 0, 0.42, -0.09, ACROSS);
    guitar.rod(paint('accent'), [0.31, 0.31, 0.18, 12], 0, 0.92, -0.09, ACROSS);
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
      page(paint('accent'), 1.18, 1.6, 0, side);
      page(paint('foam'), 1.1, 1.5, 0.07, side);
      for (let line = 0; line < 6; line += 1) {
        const long = side < 0 || line < 4 ? 0.8 : 0.5;
        book.add(
          paint(side < 0 && line === 0 ? 'accent' : 'slate'),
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
          paint(random() < 0.75 ? 'accent' : 'sun'),
          new THREE.ConeGeometry(0.06, 0.06, 5).rotateX(Math.PI),
          px,
          y + 0.16,
          pz
        );
        small.add(paint('leaf'), new THREE.BoxGeometry(0.014, 0.16, 0.014), px, y + 0.07, pz);
      }
    }
  },
};
