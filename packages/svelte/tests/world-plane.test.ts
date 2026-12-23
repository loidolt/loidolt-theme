import { describe, expect, it } from 'vitest';
import type { Harbour, Helm, Pilot, Rock } from '../src/lib/world-pilot.js';
import { createPlanePilot, type Air } from '../src/lib/world-plane.js';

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
  it('takes off within ten seconds of one press up, and then flies level', () => {
    const pilot = plane();
    fly(pilot, 0.4, { turn: 0, push: 1 });
    fly(pilot, 10, still);
    expect(pilot.reading!().afloat).toBe(false);
    fly(pilot, 6, still);
    const { y } = pilot.craft;
    expect(y).toBeGreaterThan(3.5);
    fly(pilot, 10, still);
    expect(Math.abs(pilot.craft.y - y)).toBeLessThan(0.8);
  });

  it('comes round without losing height or its wing', () => {
    const pilot = plane();
    fly(pilot, 14, { turn: 0, push: 1 });
    fly(pilot, 5, still);
    const { y, heading } = pilot.craft;
    fly(pilot, 10, { turn: 1, push: 0 }, 60, () => {
      expect(pilot.craft.y).toBeGreaterThan(y - 5);
      expect(pilot.reading!().stall).toBe(false);
    });
    expect(pilot.craft.heading - heading).toBeGreaterThan(2);
  });

  it('lands by itself when held down, and comes to a stop', () => {
    const pilot = plane();
    pilot.place({ x: 60, z: 80, y: 8, heading: 0, speed: 10 });
    fly(pilot, 30, { turn: 0, push: -1 });
    expect(pilot.reading!().afloat).toBe(true);
    expect(pilot.craft.speed).toBeLessThan(1.5);
    expect(pilot.reading!().mishap).toBe(false);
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
        speed: 10,
      });
      const push = index % 2 ? -1 : 0;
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
    fly(pilot, 14, { turn: 0, push: 1 });
    expect(pilot.craft.y).toBeGreaterThan(3);
    pilot.place({ x: 160, z: 60 });
    fly(pilot, 40, { turn: 0, push: -1 });
    expect(pilot.reading!().afloat).toBe(true);
    expect(pilot.reading!().mishap).toBe(false);
  });

  it('comes back from the edge of its airspace', () => {
    const pilot = plane();
    pilot.place({ x: 480, z: 0, y: 12, heading: 0, speed: 10 });
    fly(pilot, 40, still);
    expect(pilot.craft.x).toBeLessThan(480);
  });
});

describe('the real plane', () => {
  const real = (helm: Partial<Helm>): Helm => ({ turn: 0, push: 0, real: true, ...helm });

  it('needs its takeoff run, and then climbs away', () => {
    const pilot = plane();
    fly(pilot, 15, real({ throttle: 1 }));
    expect(pilot.reading!().afloat).toBe(true);
    fly(pilot, 6, real({ throttle: 1 }));
    fly(pilot, 1, real({ throttle: 1, push: -1 }));
    fly(pilot, 20, real({ throttle: 1 }));
    const { altitude, afloat, mishap } = pilot.reading!();
    expect(afloat || mishap).toBe(false);
    expect(altitude).toBeGreaterThan(80);
  });

  it('climbs when pulled and sinks when pushed', () => {
    for (const push of [-1, 1]) {
      const pilot = plane();
      pilot.place({ x: 60, z: 90, y: 40, heading: 0, speed: 13 });
      fly(pilot, 1.5, real({ throttle: 0.6, push }));
      expect(Math.sign(pilot.reading!().climb)).toBe(-push);
    }
  });

  it('keeps a bank when the yoke is let go', () => {
    const pilot = plane();
    pilot.place({ x: 60, z: 90, y: 40, heading: 0, speed: 13 });
    fly(pilot, 0.9, real({ throttle: 0.7, turn: 1 }));
    fly(pilot, 1, real({ throttle: 0.7 }));
    const { roll } = pilot.craft;
    fly(pilot, 8, real({ throttle: 0.7 }));
    expect(roll).toBeGreaterThan(0.25);
    expect(Math.abs(pilot.craft.roll! - roll!)).toBeLessThan(0.1);
  });

  it('can be landed from a glide', () => {
    const pilot = plane();
    pilot.place({ x: 60, z: 90, y: 12, heading: 0, speed: 9.5 });
    fly(pilot, 45, () => {
      const { pitch, y } = pilot.craft;
      return real({ push: pitch! < (y < 1.6 ? 0.1 : -0.08) ? -1 : 0 });
    });
    expect(pilot.reading!()).toMatchObject({ afloat: true, mishap: false });
    expect(pilot.craft.x).toBeGreaterThan(100);
    expect(pilot.craft.speed).toBeLessThan(2);
  });

  it('is back at the nearest dock after a crash, with its engine idling', () => {
    const pilot = plane();
    pilot.place({ x: 70, z: 10, y: 3, heading: 0, speed: 12 });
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
      pilot.place({ x: 60, z: 90, y: 40, heading: 0, speed: 13 });
      const helm = (time: number) => real({ throttle: 0.7, turn: time > 1 && time < 2 ? 1 : 0 });
      fly(pilot, 12, helm, rate);
      return { ...pilot.craft };
    });
    expect(Math.hypot(ends[0].x - ends[1].x, ends[0].z - ends[1].z)).toBeLessThan(6);
    expect(Math.abs(ends[0].y - ends[1].y)).toBeLessThan(3);
  });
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
