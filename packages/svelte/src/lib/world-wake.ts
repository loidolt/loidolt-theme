import type { Float } from './world-float.js';
import type { Craft } from './world-pilot.js';
import type { Sea } from './world-sea.js';

/** How a hull stands in the water: half its length, half its beam, and how deep it goes. */
export interface Keel {
  length: number;
  beam: number;
  deep: number;
}

type Touch = Pick<Sea, 'push' | 'froth'>;

/**
 * What a hull does to the water: it shoves water aside at the bow, leaves a hollow behind it that
 * fills again, and churns the water at the stern. Sliding sideways it piles water up on that side,
 * and its screw stirs up more the harder it works. The waves that come of it make the wake.
 */
export function disturb(
  sea: Touch,
  { length, beam, deep }: Keel,
  { x, z, heading, speed, lean, drift = 0, throttle }: Craft,
  float: Pick<Float, 'slam'>,
  seconds: number
) {
  const pace = Math.abs(speed);
  const [aheadX, aheadZ] = [Math.cos(heading), Math.sin(heading)];
  const way = Math.sign(speed) || 1;
  const at = (along: number, aside: number): [number, number] => [
    x + aheadX * along - aheadZ * aside,
    z + aheadZ * along + aheadX * aside,
  ];
  if (pace > 0.15) {
    // As much water as the hull moves into, it leaves behind it.
    const shove = Math.min(0.12, (deep * pace * seconds) / (beam * 1.1));
    sea.push(...at(length * 0.8 * way, 0), beam * 0.85, shove);
    sea.push(...at(-length * 0.8 * way, 0), beam * 0.85, -shove);
    const force = Math.min(1, pace / 7);
    // The churn behind it, on the outside of a turn, and less of it once the engine rests.
    const boil = force * seconds * 15 * (0.55 + 0.45 * Math.abs(throttle ?? 1));
    sea.froth(...at(-length * 1.02 * way, lean * -0.2), beam * 0.62, boil);
    // And the water that curls away from the bow.
    for (const side of [-1, 1]) {
      const curl = Math.max(0, force - 0.22) * seconds * 12;
      sea.froth(...at(length * 0.55 * way, side * beam * 0.95), beam * 0.42, curl);
    }
  }
  const slide = Math.min(1, (Math.abs(drift) - 0.35) / 1.8);
  if (slide > 0) {
    // The side it slides toward shoves the water up, and a hollow opens on the other.
    const side = Math.sign(drift);
    const shove = Math.min(0.06, (deep * Math.abs(drift) * seconds) / (beam * 2.2));
    for (const along of [-0.6, 0.15]) {
      sea.push(...at(length * along, side * beam * 1.1), beam * 0.8, shove);
      sea.push(...at(length * along, side * beam * -1.1), beam * 0.8, -shove);
    }
    // The stern swings widest, so most of the foam is there.
    sea.froth(...at(-length * 0.9, side * beam * 1.35), beam * 0.8, slide * seconds * 6);
    sea.froth(...at(-length * 0.2, side * beam * 1.3), beam * 0.5, slide * seconds * 5);
  }
  if (throttle) {
    // The screw works hardest while the boat has yet to follow it, or is being stopped.
    const idle = 1 - Math.min(1, Math.max(0, speed * Math.sign(throttle)) / 5);
    const work = Math.abs(throttle) * idle * seconds;
    if (throttle > 0) {
      sea.froth(...at(-length * 1.25, 0), beam * 0.7, work * 6);
    } else {
      // Going astern, the water it draws in runs forward along both sides.
      for (const side of [-1, 1]) {
        sea.froth(...at(-length * 0.75, side * beam * 0.95), beam * 0.55, work * 6);
      }
    }
  }
  if (float.slam > 0.9) {
    // It came down hard.
    const hard = Math.min(1, (float.slam - 0.9) / 1.6);
    sea.push(...at(length * 0.9, 0), beam, hard * 2.4 * seconds);
    for (const side of [-1, 1]) {
      sea.froth(...at(length * 0.8, side * beam * 1.1), beam * 0.6, hard * seconds * 9);
    }
  }
}
