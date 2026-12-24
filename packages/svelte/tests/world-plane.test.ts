import { describe, expect, it } from 'vitest';
import type { Harbour, Helm, Pilot, Rock } from '../src/lib/world-pilot.js';
import { PACE, createPlanePilot, type Air } from '../src/lib/world-plane.js';

/** A round island with a hill of 7 units, whose dock looks along `angle`. */
function harbour(id: string, x: number, z: number, angle: number): Harbour {
  const at = (out: number) => ({ x: x + Math.cos(angle) * out, z: z + Math.sin(angle) * out });
  return {
    id,
    x,
    z,
    radius: 12,
    angle,
    berths: { boat: at(13.5), plane: at(14) },
    step: 0.6,
    levelAt: (px, pz) => Math.max(0, Math.ceil(12 - Math.hypot(px - x, pz - z))),
  };
}
const harbours = [harbour('home', 0, 0, 0.6), harbour('ann', 110, 10, Math.PI)];
const sea = { x: 55, z: 0, radius: 120 };
const rocks: Rock[] = [
  { x: 40, z: -25, radius: 3, top: 4 },
  { x: 60, z: -45, radius: 6, top: 5 },
];
const still = { turn: 0, push: 0 };

function plane(air?: Air) {
  const pilot = createPlanePilot(harbours, sea, rocks, air);
  pilot.moor('home');
  return pilot;
}
type Hand = Helm | ((time: number) => Helm);
function fly(pilot: Pilot, seconds: number, helm: Hand, rate = 60, watch = () => {}) {
  for (let frame = 0; frame < seconds * rate; frame += 1) {
    pilot.step(1 / rate, typeof helm === 'function' ? helm(frame / rate) : helm);
    watch();
  }
}
const land = (x: number, z: number) =>
  Math.max(...harbours.map((each) => each.levelAt(x, z) * each.step));

describe('the easy plane', () => {
  it('takes off within ten seconds of setting the power, and then flies level', () => {
    const pilot = plane();
    fly(pilot, 10, { ...still, throttle: 0.75 });
    expect(pilot.reading!().afloat).toBe(false);
    fly(pilot, 6, still);
    const { y } = pilot.craft;
    expect(y).toBeGreaterThan(3.5);
    fly(pilot, 10, still);
    expect(Math.abs(pilot.craft.y - y)).toBeLessThan(0.8);
  });

  it('comes round without losing height or its wing', () => {
    const pilot = plane();
    fly(pilot, 14, { turn: 0, push: -1, throttle: 0.75 });
    fly(pilot, 5, still);
    const { y, heading } = pilot.craft;
    fly(pilot, 10, { turn: 1, push: 0 }, 60, () => {
      expect(pilot.craft.y).toBeGreaterThan(y - 5);
      expect(pilot.reading!().stall).toBe(false);
    });
    expect(pilot.craft.heading - heading).toBeGreaterThan(2);
  });

  it('lands softly when held down without power, and comes to a stop', () => {
    const pilot = plane();
    pilot.place({ x: 60, z: 80, y: 8, heading: 0, speed: 10 * PACE });
    fly(pilot, 30, { turn: 0, push: 1, throttle: 0 });
    expect(pilot.reading!().afloat).toBe(true);
    expect(pilot.craft.speed).toBeLessThan(1.5);
    expect(pilot.reading!().mishap).toBe(false);
  });

  it('takes off on power alone, and settles on the water once it is cut', () => {
    const pilot = plane();
    pilot.place({ x: 60, z: 80, heading: 0.6 });
    fly(pilot, 2, { ...still, power: 1 });
    fly(pilot, 16, still);
    expect(pilot.reading!().throttle).toBeCloseTo(1);
    expect(pilot.craft.y).toBeGreaterThan(3.5);
    fly(pilot, 2, { ...still, power: -1 });
    let hardest = 0;
    fly(pilot, 28, still, 60, () => (hardest = Math.max(hardest, pilot.craft.slam ?? 0)));
    expect(pilot.reading!()).toMatchObject({ afloat: true, mishap: false, throttle: 0 });
    expect(pilot.craft.speed).toBeLessThan(1.5);
    expect(hardest).toBeLessThan(0.5);
  });

  it('goes round again when the power comes back during a landing', () => {
    const pilot = plane();
    pilot.place({ x: 60, z: 80, y: 6, heading: 0, speed: 8 * PACE });
    fly(pilot, 4, { ...still, throttle: 0 });
    const { y } = pilot.craft;
    expect(y).toBeLessThan(5);
    fly(pilot, 6, { ...still, throttle: 0.8 });
    expect(pilot.craft.y).toBeGreaterThan(y + 0.5);
  });

  it('turns within the water between two islands', () => {
    const pilot = plane();
    pilot.place({ x: 60, z: 150, y: 10, heading: 0, speed: 8 * PACE });
    fly(pilot, 4, { turn: 1, push: 0 });
    const { heading } = pilot.craft;
    let way = 0;
    fly(pilot, 5, { turn: 1, push: 0 }, 60, () => (way += pilot.craft.speed / 60));
    expect(way / (pilot.craft.heading - heading)).toBeLessThan(22);
  });

  it('never flies into an island, whatever is held', () => {
    for (let index = 0; index < 40; index += 1) {
      const pilot = plane();
      const around = index * 2.4;
      pilot.place({
        x: Math.cos(around) * 50,
        z: Math.sin(around) * 50,
        y: 1 + (index % 4) * 2,
        heading: around + Math.PI + ((index % 5) - 2) * 0.1,
        speed: 10 * PACE,
      });
      const push = index % 2 ? 1 : 0;
      fly(
        pilot,
        14,
        (time) => ({ turn: time > 4 ? (index % 3) - 1 : 0, push }),
        60,
        () => {
          const { x, y, z } = pilot.craft;
          expect(y + 0.7, `flight ${index}`).toBeGreaterThan(land(x, z));
        }
      );
      expect(pilot.reading!().mishap).toBe(false);
    }
  });

  it('takes off and lands in a storm', () => {
    let gust = 0;
    const pilot = plane(() => ({ x: 9, y: Math.sin((gust += 0.05)) * 2, z: 12 }));
    fly(pilot, 14, { turn: 0, push: -1, throttle: 0.75 });
    expect(pilot.craft.y).toBeGreaterThan(3);
    pilot.place({ x: 160, z: 60 });
    fly(pilot, 40, { turn: 0, push: 1, throttle: 0 });
    expect(pilot.reading!().afloat).toBe(true);
    expect(pilot.reading!().mishap).toBe(false);
  });

  it('comes back from the edge of its airspace', () => {
    const pilot = plane();
    pilot.place({ x: 480, z: 0, y: 12, heading: 0, speed: 10 * PACE });
    fly(pilot, 40, still);
    expect(pilot.craft.x).toBeLessThan(480);
  });
});

describe('the real plane', () => {
  const real = (helm: Partial<Helm>): Helm => ({ turn: 0, push: 0, real: true, ...helm });

  it('needs its takeoff run, and then climbs away', () => {
    const pilot = plane();
    fly(pilot, 9, real({ throttle: 1 }));
    expect(pilot.reading!().afloat).toBe(true);
    fly(pilot, 4, real({ throttle: 1 }));
    fly(pilot, 0.6, real({ throttle: 1, push: -1 }));
    fly(pilot, 12, real({ throttle: 1 }));
    const { altitude, afloat, mishap } = pilot.reading!();
    expect(afloat || mishap).toBe(false);
    expect(altitude).toBeGreaterThan(80);
  });

  it.each([true, false])('climbs when pulled and sinks when pushed (real: %s)', (real) => {
    for (const push of [-1, 1]) {
      const pilot = plane();
      pilot.place({ x: 60, z: 90, y: 40, heading: 0, speed: 13 * PACE });
      fly(pilot, 1.5, { turn: 0, throttle: 0.6, push, real });
      expect(Math.sign(pilot.reading!().climb)).toBe(-push);
      expect(Math.sign(pilot.craft.surfaces!.elevator)).toBe(-push);
    }
  });

  it('keeps a bank when the yoke is let go', () => {
    const pilot = plane();
    pilot.place({ x: 60, z: 90, y: 40, heading: 0, speed: 13 * PACE });
    fly(pilot, 0.9, real({ throttle: 0.7, turn: 1 }));
    fly(pilot, 1, real({ throttle: 0.7 }));
    const { roll } = pilot.craft;
    fly(pilot, 8, real({ throttle: 0.7 }));
    expect(roll).toBeGreaterThan(0.25);
    expect(Math.abs(pilot.craft.roll! - roll!)).toBeLessThan(0.1);
  });

  it('can be landed from a glide', () => {
    const pilot = plane();
    pilot.place({ x: 60, z: 90, y: 12, heading: 0, speed: 9.5 * PACE });
    fly(pilot, 45, () => {
      const { pitch, y } = pilot.craft;
      return real({ throttle: 0, push: pitch! < (y < 1.6 ? 0.1 : -0.08) ? -1 : 0 });
    });
    expect(pilot.reading!()).toMatchObject({ afloat: true, mishap: false });
    expect(pilot.craft.x).toBeGreaterThan(75);
    expect(pilot.craft.speed).toBeLessThan(2);
  });

  it('is back at the nearest dock after a crash, with its engine idling', () => {
    const pilot = plane();
    pilot.place({ x: 70, z: 10, y: 3, heading: 0, speed: 12 * PACE });
    fly(pilot, 5, real({ throttle: 1 }));
    expect(pilot.reading!().mishap).toBe(true);
    expect(pilot.near()).toBe('ann');
    fly(pilot, 6, real({ throttle: 1 }));
    expect(pilot.reading!()).toMatchObject({ mishap: false, afloat: true });
    expect(pilot.near()).toBe('ann');
  });

  it('flies much the same at 20 and at 120 frames a second', () => {
    const ends = [20, 120].map((rate) => {
      const pilot = plane();
      pilot.place({ x: 60, z: 90, y: 40, heading: 0, speed: 13 * PACE });
      const helm = (time: number) =>
        real({ throttle: 0.7, turn: time > 0.99 && time < 1.59 ? 1 : 0 });
      fly(pilot, 8, helm, rate);
      return { ...pilot.craft };
    });
    expect(Math.hypot(ends[0].x - ends[1].x, ends[0].z - ends[1].z)).toBeLessThan(6);
    expect(Math.abs(ends[0].y - ends[1].y)).toBeLessThan(3);
  });
});

it.each([false, true])('stays on course in gusts, hands off (real: %s)', (real) => {
  let time = 0;
  const pilot = plane(() => {
    time += 1 / 60;
    const gust = 5 + 5 * Math.sin(time * 2.1);
    return { x: 3, y: 2 * Math.sin(time * 3), z: 6 + gust };
  });
  pilot.place({ x: 0, z: 90, y: 14, heading: 0, speed: 8.4 * PACE });
  // It is dropped into the wind here, and has to find its course again first.
  fly(pilot, 5, { ...still, real, throttle: 0.75 });
  fly(pilot, 15, { ...still, real }, 60, () => {
    expect(Math.abs(pilot.craft.heading)).toBeLessThan(0.08);
    expect(Math.abs(pilot.craft.roll!)).toBeLessThan(0.15);
    expect(pilot.reading!().mishap).toBe(false);
  });
});

it.each([false, true])('answers the yoke at once (real: %s)', (real) => {
  const pilot = plane(() => ({ x: 4, y: 0, z: 9 }));
  pilot.place({ x: 0, z: 90, y: 14, heading: 0, speed: 8.4 * PACE });
  fly(pilot, 2, { ...still, real, throttle: 0.75 });
  fly(pilot, 1.3, { turn: 1, push: 0, real });
  expect(pilot.craft.roll).toBeGreaterThan(0.5);
});

it('hands over between flying itself and being flown without a jolt', () => {
  const pilot = plane();
  pilot.goTo({ ...harbours[1].berths.plane, harbour: 'ann' });
  fly(pilot, 6, still);
  const before = { ...pilot.craft };
  fly(pilot, 0.1, { turn: 1, push: 0 });
  expect(pilot.destination).toBeNull();
  expect(Math.abs(pilot.craft.y - before.y)).toBeLessThan(0.6);
  expect(Math.abs(pilot.craft.speed - before.speed)).toBeLessThan(1);
});

it('shows where its moving parts are', () => {
  const pilot = plane();
  pilot.place({ x: 0, z: 90, y: 14, heading: 0, speed: 8.4 * PACE });
  fly(pilot, 0.3, { ...still, turn: 1, throttle: 0.75 });
  expect(pilot.craft.surfaces!.aileron).toBeGreaterThan(0.3);
  expect(pilot.craft.surfaces!.rudder).toBeGreaterThan(0.3);
  fly(pilot, 0.3, { ...still, push: -1 });
  expect(pilot.craft.surfaces!.elevator).toBeGreaterThan(0.5);
  let flaps = 0;
  fly(pilot, 12, { ...still, throttle: 0 }, 60, () => {
    flaps = Math.max(flaps, pilot.craft.surfaces!.flaps);
  });
  expect(flaps).toBeGreaterThan(0.5);
});

it.each([false, true])('taxies for as long as the power is low (real: %s)', (real) => {
  const pilot = plane();
  pilot.place({ x: 60, z: 80, heading: 0 });
  fly(pilot, 30, { ...still, real, throttle: 0.25 });
  expect(pilot.craft.y).toBeLessThan(0.3);
  expect(pilot.reading!().airspeed).toBeGreaterThan(5);
  expect(pilot.reading!().airspeed).toBeLessThan(20);
  const { heading } = pilot.craft;
  fly(pilot, 4, { turn: 1, push: 0, real, throttle: 0.25 });
  expect(pilot.craft.heading - heading).toBeGreaterThan(2);
  expect(pilot.reading!().throttle).toBeCloseTo(0.25);
});

it.each([false, true])('pulls to the left on takeoff until right is held (real: %s)', (real) => {
  const run = (turn: number) => {
    const pilot = plane();
    pilot.place({ x: 60, z: 80, heading: 0 });
    fly(pilot, 5, { turn: 0, push: 0, real, throttle: 1 }, 60);
    const drifted = pilot.craft.heading;
    fly(pilot, 2, { turn, push: 0, real, throttle: 1 });
    return [drifted, pilot.craft.heading];
  };
  const [drifted, held] = run(1);
  expect(drifted).toBeLessThan(-0.05);
  expect(drifted).toBeGreaterThan(-0.4);
  expect(held).toBeGreaterThan(drifted!);
  expect(run(0)[1]).toBeLessThan(held!);
});

it.each([false, true])('never moves the power with up and down (real: %s)', (real) => {
  for (const [throttle, y] of [
    [0, 0],
    [0.3, 0],
    [0.7, 0],
    [0, 12],
    [0.35, 12],
    [0.7, 12],
  ]) {
    for (const push of [1, -1]) {
      const pilot = plane();
      pilot.place({ x: 60, z: 80, y, heading: 0, speed: y ? 9 * PACE : 0 });
      fly(pilot, 0.1, { ...still, real, throttle });
      fly(pilot, 5, { turn: 0, push, real }, 60, () => {
        if (!pilot.reading!().mishap) expect(pilot.reading!().throttle).toBeCloseTo(throttle!);
      });
      if (!y && throttle! < 0.5) expect(pilot.reading!().afloat).toBe(true);
    }
  }
});

it('stays on the water under power while down is held, and flies off once it is let go', () => {
  const pilot = plane();
  pilot.place({ x: 60, z: 80, y: 6, heading: 0, speed: 9 * PACE });
  let hardest = 0;
  fly(pilot, 9, { turn: 0, push: 1, throttle: 0.7 }, 60, () => {
    hardest = Math.max(hardest, pilot.craft.slam ?? 0);
  });
  expect(pilot.craft.y).toBeLessThan(0.4);
  expect(hardest).toBeLessThan(0.6);
  fly(pilot, 8, still);
  expect(pilot.craft.y).toBeGreaterThan(1.5);
});

it('keeps the power where it was set, and trades height and speed for it', () => {
  const pilot = plane();
  pilot.place({ x: 0, z: 90, y: 16, heading: 0, speed: 8.4 * PACE });
  fly(pilot, 6, { ...still, throttle: 0.7 });
  fly(pilot, 3, still);
  expect(pilot.reading!().throttle).toBeCloseTo(0.7);
  const level = { pitch: pilot.craft.pitch!, y: pilot.craft.y, speed: pilot.reading!().airspeed };
  // Pulling costs speed.
  fly(pilot, 3, { turn: 0, push: -1 });
  expect(pilot.reading!().airspeed).toBeLessThan(level.speed - 4);
  const slow = pilot.reading!().airspeed;
  fly(pilot, 2, { turn: 0, push: 1 });
  expect(pilot.reading!().airspeed).toBeGreaterThan(slow + 4);
  fly(pilot, 5, still);
  // Without power the nose goes down, and it glides.
  const { y, pitch } = pilot.craft;
  fly(pilot, 2, { ...still, throttle: 0 });
  expect(pilot.craft.pitch!).toBeLessThan(pitch! - 0.08);
  fly(pilot, 2, still);
  expect(pilot.craft.y).toBeLessThan(y - 3);
});

it.each([
  ['a climb', { turn: 0, push: -1 }],
  ['a descent', { turn: 0, push: 1 }],
  ['a turn', { turn: 1, push: 0 }],
])('levels off after %s without its nose swinging', (_, helm) => {
  const pilot = plane();
  pilot.place({ x: 0, z: 90, y: 16, heading: 0, speed: 8.4 * PACE });
  fly(pilot, 4, { ...still, throttle: 0.7 });
  fly(pilot, 2, helm);
  fly(pilot, 2.5, still);
  const { pitch } = pilot.craft;
  fly(pilot, 6, still, 60, () => {
    expect(Math.abs(pilot.craft.pitch! - pitch!)).toBeLessThan(0.04);
  });
});
