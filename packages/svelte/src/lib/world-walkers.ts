/** People and animals that walk: their legs carry them as far as they go. */
import type { Joiner } from './world-join.js';
import type { PlaceKit } from './world-places.js';
import { fleet } from './world-scenery.js';
import type { Scene } from './world-themes.js';

/** A leg, and how far it swings to either side. */
interface Gait {
  leg: number;
  swing: number;
}
/** How far something gets with one step of each leg. */
const strideOf = ({ leg, swing }: Gait) => 4 * leg * Math.sin(swing);

const PERSON = { leg: 0.2, swing: 0.44 };
const HIP = 0.2;
const SHOULDER = 0.36;

/** Someone from the hips up, with a pack, looking along x. */
function torso(kit: PlaceKit, to: Joiner, shirt: any) {
  const { paint } = kit;
  to.rod(paint('ink'), [0.05, 0.055, 0.05, 7], 0, HIP - 0.025);
  to.rod(shirt, [0.055, 0.07, 0.17, 7], 0, HIP + 0.02, 0, [0, 0, -0.07]);
  to.box(paint('bark'), [0.07, 0.14, 0.1], -0.085, HIP + 0.05);
  to.ball(paint('wood'), 0.052, 0.02, HIP + 0.255);
  to.rod(paint('sun'), [0.085, 0.08, 0.014, 10], 0.02, HIP + 0.28);
  to.rod(paint('sun'), [0.052, 0.04, 0.045, 8], 0.02, HIP + 0.29);
}

/** Hikers, `far` being how far each has come, or null for one who stands still. */
export function hikers(scene: Scene, count: number, colors: string[]) {
  const { kit } = scene;
  const { paint } = kit;
  const shirt = paint('foam');
  const coat = { surface: shirt, colors };
  const bodies = fleet(scene, count, (to) => torso(kit, to, shirt), coat);
  const half = PERSON.leg / 2;
  const thighs = fleet(scene, count * 2, (to) =>
    to.rod(paint('slate'), [0.024, 0.031, half + 0.01, 6], 0, -half - 0.005)
  );
  const shins = fleet(scene, count * 2, (to) => {
    to.rod(paint('slate'), [0.02, 0.025, half, 6], 0, -half);
    to.box(paint('ink'), [0.075, 0.03, 0.042], 0.016, -half - 0.005);
  });
  const arms = fleet(
    scene,
    count * 2,
    (to) => to.rod(shirt, [0.017, 0.022, 0.16, 6], 0, -0.16),
    // Two for each of them.
    { surface: shirt, colors: Array.from({ length: count * 2 }, (_, at) => pick(colors, at >> 1)) }
  );
  return {
    put(index: number, x: number, y: number, z: number, heading: number, far: number | null) {
      const turn = far === null ? 0 : (far / strideOf(PERSON)) * Math.PI * 2;
      const wide = far === null ? 0 : PERSON.swing;
      const [aheadX, aheadZ] = [Math.cos(heading), Math.sin(heading)];
      // On the leg that carries, the body is a little lower with the feet far apart.
      const base = y - PERSON.leg * (1 - Math.cos(wide * Math.sin(turn))) * 0.8;
      bodies.put(index, x, base, z, heading);
      for (const side of [0, 1]) {
        const phase = turn + side * Math.PI;
        const swing = Math.sin(phase) * wide;
        const off = side ? 0.035 : -0.035;
        const [hipX, hipZ] = [x - aheadZ * off, z + aheadX * off];
        // The knee bends while the leg comes forward.
        const bend = Math.max(0, Math.cos(phase)) * wide * 1.9;
        thighs.put(index * 2 + side, hipX, base + HIP, hipZ, heading, swing + bend * 0.35);
        const knee = swing + bend * 0.35;
        shins.put(
          index * 2 + side,
          hipX + aheadX * Math.sin(knee) * half,
          base + HIP - Math.cos(knee) * half,
          hipZ + aheadZ * Math.sin(knee) * half,
          heading,
          knee - bend
        );
        arms.put(
          index * 2 + side,
          x - aheadZ * off * 2.3,
          base + SHOULDER,
          z + aheadX * off * 2.3,
          heading,
          -swing * 0.8 + 0.1
        );
      }
    },
    done() {
      for (const part of [bodies, thighs, shins, arms]) part.done();
    },
  };
}
const pick = <T>(from: T[], index: number) => from[index % from.length];

/** Animals on four legs, each as large as its `sizes` say. */
export function herd(
  scene: Scene,
  sizes: number[],
  body: (to: Joiner) => void,
  leg: { surface: any; high: number; thick: number; x: number; z: number }
) {
  const bodies = fleet(scene, sizes.length, body);
  const legs = fleet(scene, sizes.length * 4, (to) =>
    to.rod(leg.surface, [leg.thick * 0.9, leg.thick, leg.high, 7], 0, -leg.high)
  );
  const gait = { leg: leg.high, swing: 0.32 };
  return {
    put(index: number, x: number, y: number, z: number, heading: number, far: number) {
      const size = sizes[index];
      const turn = (far / (strideOf(gait) * size)) * Math.PI * 2;
      const [aheadX, aheadZ] = [Math.cos(heading), Math.sin(heading)];
      bodies.put(index, x, y, z, heading, Math.sin(turn * 2) * 0.012, size);
      for (let at = 0; at < 4; at += 1) {
        const ahead = (at & 1 ? leg.x : -leg.x) * size;
        const side = (at & 2 ? leg.z : -leg.z) * size;
        // One after the other, as elephants and zebras walk.
        const phase = turn + [0, 0.25, 0.5, 0.75][at] * Math.PI * 2;
        legs.put(
          index * 4 + at,
          x + aheadX * ahead - aheadZ * side,
          y + leg.high * size,
          z + aheadZ * ahead + aheadX * side,
          heading,
          Math.sin(phase) * gait.swing,
          size
        );
      }
    },
    done() {
      bodies.done();
      legs.done();
    },
  };
}
