/** Animals of the space and animal island, on its land and in the water around it. */
import { moving } from './world-bake.js';
import { joiner, type Joiner } from './world-join.js';
import type { PlaceKit } from './world-places.js';
import { fleet, standOn } from './world-scenery.js';
import type { Scene, Standing } from './world-themes.js';
import { smallAnimal } from './world-toys.js';
import { herd } from './world-walkers.js';

const TURN = Math.PI * 2;

/** Each looks along x, like the others in world-toys. */
export const BEASTS = {
  zebra(kit: PlaceKit, to: Joiner) {
    const { paint } = kit;
    const [coat, stripe] = [paint('foam'), paint('ink')];
    for (const x of [-0.19, 0.19]) {
      for (const z of [-0.08, 0.08]) to.rod(coat, [0.035, 0.04, 0.34, 6], x, 0, z);
    }
    to.ball(coat, 0.18, 0, 0.44, 0, [1.6, 0.9, 0.8]);
    to.bar(coat, 0.13, [0.2, 0.46, 0], [0.38, 0.72, 0]);
    to.ball(coat, 0.08, 0.45, 0.75, 0, [1.6, 0.85, 0.8]);
    to.ball(stripe, 0.05, 0.56, 0.73, 0);
    to.bar(stripe, 0.05, [0.12, 0.58, 0], [0.33, 0.84, 0]);
    for (const side of [-1, 1]) to.rod(coat, [0.022, 0.006, 0.08, 5], 0.4, 0.8, side * 0.045);
    for (const x of [-0.2, -0.11, -0.02, 0.07, 0.16]) {
      to.rod(stripe, [0.151, 0.151, 0.028, 12], x, 0.445, 0, [0, 0, Math.PI / 2]);
    }
    to.bar(stripe, 0.025, [-0.27, 0.48, 0], [-0.36, 0.28, 0]);
  },
  rhino(kit: PlaceKit, to: Joiner) {
    const { paint } = kit;
    const skin = paint('stone');
    for (const x of [-0.24, 0.24]) {
      for (const z of [-0.13, 0.13]) to.rod(skin, [0.075, 0.08, 0.26, 7], x, 0, z);
    }
    to.ball(skin, 0.28, 0, 0.42, 0, [1.5, 0.9, 0.88]);
    to.ball(skin, 0.16, 0.46, 0.4, 0, [1.4, 0.9, 0.85]);
    to.rod(paint('foam'), [0.045, 0.005, 0.24, 7], 0.64, 0.46, 0, [0, 0, -0.35]);
    to.rod(paint('foam'), [0.035, 0.008, 0.11, 7], 0.52, 0.5, 0, [0, 0, -0.2]);
    for (const side of [-1, 1]) to.rod(skin, [0.035, 0.01, 0.1, 6], 0.36, 0.53, side * 0.08);
  },
  flamingo(kit: PlaceKit, to: Joiner) {
    const { paint } = kit;
    const plume = paint('red');
    to.rod(plume, [0.012, 0.012, 0.36, 5], 0, 0, 0.02);
    to.bar(plume, 0.02, [0, 0.36, -0.02], [-0.09, 0.22, -0.02]);
    to.ball(plume, 0.12, -0.02, 0.43, 0, [1.35, 0.85, 0.75]);
    to.bar(plume, 0.032, [0.1, 0.46, 0], [0.18, 0.6, 0]);
    to.bar(plume, 0.032, [0.18, 0.6, 0], [0.11, 0.76, 0]);
    to.ball(plume, 0.045, 0.14, 0.79, 0, [1.3, 0.9, 0.9]);
    to.bar(paint('ink'), 0.022, [0.18, 0.79, 0], [0.24, 0.73, 0]);
  },
  seal(kit: PlaceKit, to: Joiner) {
    const { paint } = kit;
    const fur = paint('slate');
    to.ball(fur, 0.17, 0, 0.14, 0, [1.9, 0.8, 0.95]);
    to.ball(fur, 0.12, 0.24, 0.27, 0, [0.9, 1.15, 0.9]);
    to.ball(fur, 0.09, 0.31, 0.4, 0, [1.15, 0.9, 0.95]);
    to.ball(paint('ink'), 0.025, 0.41, 0.4, 0);
    for (const side of [-1, 1]) {
      to.ball(fur, 0.08, 0.14, 0.04, side * 0.17, [0.8, 0.3, 1.5]);
      to.ball(fur, 0.07, -0.36, 0.07, side * 0.06, [1.5, 0.4, 0.7], [0, side * 0.4, 0]);
    }
  },
  monkey(kit: PlaceKit, to: Joiner) {
    const { paint } = kit;
    const fur = paint('bark');
    to.ball(fur, 0.09, 0, 0.1, 0, [0.9, 1.2, 0.9]);
    to.ball(fur, 0.075, 0.03, 0.26, 0);
    to.ball(paint('wood'), 0.05, 0.075, 0.25, 0, [0.8, 1, 1]);
    for (const side of [-1, 1]) {
      to.ball(paint('wood'), 0.028, 0.02, 0.27, side * 0.075);
      to.bar(fur, 0.03, [0.02, 0.17, side * 0.07], [0.12, 0.05, side * 0.09]);
      to.bar(fur, 0.034, [0, 0.03, side * 0.05], [0.13, -0.06, side * 0.07]);
    }
    to.bar(fur, 0.022, [-0.07, 0.05, 0], [-0.13, -0.18, 0]);
    to.bar(fur, 0.022, [-0.13, -0.18, 0], [-0.06, -0.26, 0]);
  },
};

function elephant(kit: PlaceKit, to: Joiner) {
  const skin = kit.paint('slate');
  to.ball(skin, 0.3, 0, 0.47, 0, [1.25, 0.95, 0.9]);
  to.ball(skin, 0.2, 0.42, 0.58, 0);
  for (const side of [-1, 1]) {
    to.ball(skin, 0.17, 0.36, 0.6, side * 0.2, [0.3, 1.1, 0.9], [0, side * 0.5, 0]);
    to.rod(kit.paint('foam'), [0.02, 0.008, 0.16, 6], 0.55, 0.46, side * 0.08, [0, 0, -1.2]);
  }
  to.rod(skin, [0.065, 0.045, 0.34, 7], 0.66, 0.2, 0, [0, 0, 0.25]);
  to.bar(skin, 0.03, [-0.36, 0.52, 0], [-0.44, 0.3, 0]);
}

/** Grassland with trees whose tops are flat, and an elephant family that walks around it. */
export function savanna(scene: Scene, spot: Standing) {
  const { kit, to, move, groundAt } = scene;
  const { paint } = kit;
  scene.cover(paint('lime'), spot, spot.radius * 0.84);
  const land = standOn(to, spot);
  for (const [name, x, z, turn, size] of [
    ['giraffe', -1, -0.55, -0.5, 1.15],
    ['giraffe', -0.3, -1, -0.9, 0.85],
    ['lion', 0.75, 0.5, -0.9, 0.95],
    ['lion', 1.05, 0.05, -1.5, 0.7],
    ['turtle', -0.2, 0.85, -1.8, 0.7],
  ] as const) {
    smallAnimal(kit, land.at(x, 0, z, turn, size), name);
  }
  for (const [x, z, turn, size] of [
    [-0.95, 0.4, -0.7, 0.95],
    [-0.5, 0.12, -1.1, 0.95],
    [-0.75, 0.85, -0.3, 0.7],
  ]) {
    BEASTS.zebra(kit, land.at(x, 0, z, turn, size));
  }
  BEASTS.rhino(kit, land.at(0.65, 0, -0.75, -2.4, 1));
  for (const [x, z] of [
    [-1.45, 0.05],
    [0.15, -0.35],
  ]) {
    land.bar(paint('bark'), 0.09, [x, -0.1, z], [x + 0.12, 1.1, z]);
    land.bar(paint('bark'), 0.06, [x + 0.08, 0.7, z], [x - 0.22, 1.12, z + 0.1]);
    land.ball(paint('leaf'), 0.62, x, 1.22, z, [1.1, 0.24, 1]);
    land.ball(paint('leaf'), 0.4, x + 0.1, 1.36, z, [1.1, 0.26, 1]);
  }
  BEASTS.monkey(kit, land.at(0.3, 1.46, -0.2, -1.2, 1.15));

  const skin = paint('slate');
  const family = [1.05, 0.62, 0.9];
  const walk = herd(scene, family, (body) => elephant(kit, body), {
    surface: skin,
    high: 0.32,
    thick: 0.08,
    x: 0.2,
    z: 0.13,
  });
  const round = spot.radius * 0.72;
  move((clock) => {
    for (const index of family.keys()) {
      const far = clock * 0.13 - [0, 1.05, 1.95][index];
      const turn = far / round + 0.6;
      const [x, z] = [spot.x + Math.cos(turn) * round, spot.z + Math.sin(turn) * round];
      walk.put(index, x, groundAt(x, z) + 0.05, z, turn + Math.PI / 2, far);
    }
    walk.done();
  });
}

function whale(kit: PlaceKit, to: Joiner) {
  const { paint } = kit;
  const [back, belly] = [paint('slate'), paint('foam')];
  to.ball(back, 0.62, 0.25, 0, 0, [1.75, 0.78, 0.86]);
  to.ball(belly, 0.58, 0.36, -0.12, 0, [1.65, 0.7, 0.84]);
  to.ball(back, 0.4, -0.75, 0.04, 0, [1.9, 0.62, 0.66]);
  to.bar(back, 0.24, [-1.1, 0.06, 0], [-1.75, 0.16, 0]);
  to.ball(back, 0.12, -0.55, 0.32, 0, [1.4, 0.9, 0.35]);
  for (const side of [-1, 1]) {
    to.ball(back, 0.3, -1.9, 0.18, side * 0.3, [0.62, 0.14, 1.15], [0, side * 0.5, 0]);
    to.ball(belly, 0.34, 0.35, -0.25, side * 0.62, [0.5, 0.14, 1.3], [side * 0.3, side * 0.6, 0]);
    to.ball(paint('ink'), 0.035, 0.98, -0.02, side * 0.36);
  }
}

function dolphin(kit: PlaceKit, to: Joiner) {
  const { paint } = kit;
  const [back, belly] = [paint('lake'), paint('foam')];
  to.ball(back, 0.17, 0, 0, 0, [2.2, 0.95, 0.9]);
  to.ball(belly, 0.15, 0.06, -0.035, 0, [2, 0.9, 0.88]);
  to.ball(back, 0.055, 0.39, -0.02, 0, [2, 0.7, 0.8]);
  to.bar(back, 0.1, [-0.28, 0.01, 0], [-0.52, 0.03, 0]);
  to.rod(back, [0.075, 0.01, 0.17, 5], -0.03, 0.12, 0, [0, 0, 0.5]);
  for (const side of [-1, 1]) {
    to.ball(back, 0.1, -0.55, 0.03, side * 0.08, [0.7, 0.18, 1.2], [0, side * 0.5, 0]);
    to.ball(back, 0.09, 0.14, -0.1, side * 0.15, [0.6, 0.18, 1.3], [side * 0.5, side * 0.5, 0]);
  }
}

function octopus(kit: PlaceKit, to: Joiner) {
  const { paint, THREE } = kit;
  const skin = paint('red');
  to.ball(skin, 0.42, -0.05, 0.3, 0, [0.95, 1.15, 0.95]);
  for (const side of [-1, 1]) {
    to.ball(paint('foam'), 0.1, 0.3, 0.36, side * 0.17);
    to.ball(paint('ink'), 0.05, 0.38, 0.37, side * 0.18);
  }
  // Its arms come out of the water in bows.
  for (let arm = 0; arm < 7; arm += 1) {
    const turn = (arm / 7) * TURN + 0.45;
    const out = 0.72 + (arm % 3) * 0.14;
    const bow = new THREE.TorusGeometry(0.2 + (arm % 2) * 0.07, 0.065, 6, 10, Math.PI);
    to.add(skin, bow, Math.cos(turn) * out, -0.03, Math.sin(turn) * out, [0, -turn, 0]);
  }
}

/** What swims around the island, away from its dock. */
export function waters(scene: Scene) {
  const { kit, group, move, groundAt, dock, radius } = scene;
  const { THREE, paint } = kit;
  const landing = Math.atan2(dock.z, dock.x);
  /** A point in the water, so far from the shore in a direction seen from the dock. */
  const offshore = (turn: number, far: number) => {
    const [x, z] = [Math.cos(landing + turn), Math.sin(landing + turn)];
    let edge = radius * 1.1;
    while (edge > 2 && groundAt(x * edge, z * edge) < 0.05) edge -= 0.2;
    return { x: x * (edge + far), z: z * (edge + far) };
  };
  const afloat = (build: (to: Joiner) => void) => {
    const thing = moving(new THREE.Group());
    const to = joiner(kit, thing);
    build(to);
    to.done(false);
    group.add(thing);
    return thing;
  };

  // A whale comes up to breathe, and dives again.
  const deep = offshore(0.95, 5);
  const giant = afloat((to) => whale(kit, to));
  giant.rotation.order = 'YZX';
  const breath = afloat((to) => {
    for (const lean of [-0.35, 0, 0.35]) {
      to.rod(paint('foam'), [0.02, 0.09, 0.75, 6], 0, 0, 0, [lean, 0, 0]);
    }
  });
  move((clock) => {
    const turn = clock * 0.075 + 1.2;
    const dive = clock * 0.42 + 1;
    giant.position.set(
      deep.x + Math.cos(turn) * 2.6,
      -0.42 + Math.sin(dive) * 0.5,
      deep.z + Math.sin(turn) * 2.6
    );
    giant.rotation.set(0, -turn - Math.PI / 2, Math.cos(dive) * 0.2);
    const blow = Math.max(0, Math.sin(dive - 0.35) * 5 - 4);
    breath.visible = blow > 0.02;
    breath.position.set(
      giant.position.x + Math.cos(turn + Math.PI / 2) * 0.7,
      giant.position.y + 0.5,
      giant.position.z + Math.sin(turn + Math.PI / 2) * 0.7
    );
    breath.scale.setScalar(Math.max(0.02, blow));
  });

  // Dolphins leap one after the other.
  const bay = offshore(-1.35, 3.6);
  const pod = fleet(scene, 5, (to) => dolphin(kit, to));
  move((clock) => {
    for (let index = 0; index < 5; index += 1) {
      const wide = 2.1 + (index % 2) * 0.5;
      const turn = clock * 0.24 - index * 0.36;
      const leap = (((clock * 0.2 - index * 0.17) % 1) + 1) % 1;
      const share = Math.min(1, leap / 0.38);
      const up = share < 1;
      pod.put(
        index,
        bay.x + Math.cos(turn) * wide,
        up
          ? Math.sin(share * Math.PI) * 0.95 - 0.3
          : -0.3 - Math.sin(((leap - 0.38) / 0.62) * Math.PI) * 0.2,
        bay.z + Math.sin(turn) * wide,
        turn + Math.PI / 2,
        up ? Math.cos(share * Math.PI) * 0.85 : -0.85 + ((leap - 0.38) / 0.62) * 1.7
      );
    }
    pod.done();
  });

  // Sea turtles, in no hurry.
  const calm = offshore(-0.55, 1.9);
  const shells = fleet(scene, 3, (to) => {
    to.ball(paint('leaf'), 0.27, 0, 0.02, 0, [1.15, 0.5, 0.95]);
    to.ball(paint('lime'), 0.09, 0.38, 0.05, 0, [1.3, 0.9, 0.9]);
  });
  const fins = fleet(scene, 12, (to) => {
    to.ball(paint('lime'), 0.15, 0, 0, 0, [1.4, 0.2, 0.6]);
  });
  move((clock) => {
    for (let index = 0; index < 3; index += 1) {
      const wide = 0.9 + index * 0.42;
      const turn = (clock * 0.12) / wide + index * 2.3;
      const heading = turn + Math.PI / 2;
      const [x, z] = [calm.x + Math.cos(turn) * wide, calm.z + Math.sin(turn) * wide];
      shells.put(index, x, 0.03, z, heading);
      for (let fin = 0; fin < 4; fin += 1) {
        const side = fin & 1 ? 1 : -1;
        const front = fin < 2;
        const row = Math.sin(clock * 1.5 + index) * (front ? 0.5 : 0.25);
        const off = heading + side * (front ? 0.95 : 2.35);
        fins.put(
          index * 4 + fin,
          x + Math.cos(off) * 0.32,
          0.02,
          z + Math.sin(off) * 0.32,
          heading + side * (1.25 + row + (front ? 0 : 0.7))
        );
      }
    }
    shells.done();
    fins.done();
  });

  const reef = offshore(0.42, 1.5);
  const eight = afloat((to) => octopus(kit, to));
  const facing = Math.atan2(dock.z - reef.z, dock.x - reef.x);
  eight.rotation.y = -facing;
  move((clock) => eight.position.set(reef.x, -0.04 + Math.sin(clock * 0.8) * 0.05, reef.z));

  // Seals on ice that drifts a little.
  const cold = offshore(1.5, 2);
  const floe = afloat((to) => {
    to.rod(paint('foam'), [1, 0.92, 0.28, 8], 0, -0.16);
    to.rod(paint('foam'), [0.42, 0.34, 0.18, 7], -0.4, 0.11, -0.35);
    BEASTS.seal(kit, to.at(0.2, 0.12, 0.25, -0.9, 1.1));
    BEASTS.seal(kit, to.at(0.35, 0.12, -0.45, 0.3, 0.8));
    smallAnimal(kit, to.at(-0.4, 0.29, -0.35, -1.3, 0.7), 'penguin');
  });
  move((clock) => {
    floe.position.set(cold.x, 0.02 + Math.sin(clock * 0.6) * 0.03, cold.z);
    floe.rotation.set(Math.sin(clock * 0.5) * 0.02, Math.sin(clock * 0.07) * 0.4, 0);
  });

  // Flamingos in the shallows.
  const { to } = scene;
  for (let index = 0; index < 5; index += 1) {
    const { x, z } = offshore(-0.32 - index * 0.055, 0.1 + (index % 2) * 0.35);
    BEASTS.flamingo(kit, to.at(x, -0.12, z, index * 1.3, 0.95 + (index % 3) * 0.12));
  }
}
