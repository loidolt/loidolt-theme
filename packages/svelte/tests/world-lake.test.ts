import { describe, expect, it, vi } from 'vitest';
import { createBoatPilot } from '../src/lib/world-boat.js';
import { inwardOf, layLake, leftOf, shapeShore, GROUNDS } from '../src/lib/world-lake.js';
import type { Harbour, Helm } from '../src/lib/world-pilot.js';
import { PACE, createPlanePilot } from '../src/lib/world-plane.js';

// Hundreds of trips are simulated here, which takes a while on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

const TICK = 1 / 60;
const still: Helm = { turn: 0, push: 0 };

/** A round island with a dock that looks along `angle`. */
function island(id: string, x: number, z: number, angle: number): Harbour {
  const radius = 11;
  const beside = (side: number, out: number) => ({
    x: x + Math.cos(angle) * (radius + out) - Math.sin(angle) * side,
    z: z + Math.sin(angle) * (radius + out) + Math.cos(angle) * side,
  });
  return {
    id,
    x,
    z,
    radius,
    angle,
    berths: { boat: beside(1.35, 1.6), plane: beside(-3.4, 2) },
    jetty: [beside(0, -0.9), beside(0, 2.6)],
    levelAt: (atX, atZ) => Math.max(0, Math.min(6, (radius - Math.hypot(atX - x, atZ - z)) * 0.6)),
    step: 1,
  };
}
const islands = [
  island('home', 0, 0, Math.PI / 2),
  ...Array.from({ length: 8 }, (_, at) => {
    const angle = (at / 8) * Math.PI * 2;
    return island(`${at}`, Math.cos(angle) * 170, Math.sin(angle) * 170, angle + at * 0.9);
  }),
];
const lake = layLake({ x: 0, z: 0 }, 250);
const { heightAt } = lake.shore;

describe('the lake', () => {
  it.each([90, 250, 600])('has open water all the way to a radius of %d', (radius) => {
    const water = layLake({ x: 12, z: -7 }, radius);
    for (let angle = 0; angle < 6.3; angle += 0.02) {
      const at = (away: number) => [12 + Math.cos(angle) * away, -7 + Math.sin(angle) * away];
      const [x, z] = at(radius);
      expect(leftOf(water, x, z)).toBeGreaterThanOrEqual(0);
      expect(water.shore.heightAt(x, z)).toBeLessThanOrEqual(0);
      const [outX, outZ] = at(water.widest + 1);
      expect(leftOf(water, outX, outZ)).toBeLessThan(0);
      expect(water.shore.heightAt(outX, outZ)).toBeGreaterThan(0);
      const inward = inwardOf(water, x, z);
      expect(Math.cos(inward - angle)).toBeLessThan(-0.5);
    }
  });

  it('is shut in by mountains that are no higher than it says', () => {
    let highest = 0;
    for (let angle = 0; angle < 6.3; angle += 0.05) {
      let top = 0;
      for (let away = 250; away < 700; away += 5) {
        top = Math.max(top, heightAt(Math.cos(angle) * away, Math.sin(angle) * away));
      }
      expect(top).toBeGreaterThan(8);
      highest = Math.max(highest, top);
    }
    expect(highest).toBeGreaterThan(55);
    expect(highest).toBeLessThan(lake.highest);
  });

  it('is drawn without holes or anything that is not a number', () => {
    const shape = shapeShore(lake, 192, () => 0.5);
    const covers = new Set(shape.covers.flat());
    expect(covers.size).toBe(GROUNDS.length);
    expect(shape.points.flat().every(Number.isFinite)).toBe(true);
    for (const tree of shape.trees.flat()) expect(leftOf(lake, tree.x, tree.z)).toBeLessThan(0);
  });
});

describe('the boat at the shore', () => {
  const breezes = [0, 5, 14].flatMap((speed) =>
    (speed ? [0, 1, 2, 3, 4, 5] : [0]).map((way) => ({
      x: Math.cos(way * 1.05) * speed,
      z: Math.sin(way * 1.05) * speed,
    }))
  );
  /** Out near the shore on some side, with the bow at it. */
  function atShore(side: number, off: number) {
    const angle = side * 0.79;
    const boat = createBoatPilot(islands, lake);
    boat.place({
      x: Math.cos(angle) * 235,
      z: Math.sin(angle) * 235,
      heading: angle + off,
      speed: 6,
    });
    return boat;
  }

  it('never gets onto the land, and never stays at it with the sheets or the throttle held', () => {
    for (const [index, wind] of breezes.entries()) {
      for (let side = 0; side < 8; side += 1) {
        const motor = side % 2 === 0;
        const boat = atShore(side, ((index % 5) - 2) * 0.3);
        let [slow, longest] = [0, 0];
        for (let time = 0; time < 40; time += TICK) {
          boat.step(TICK, { turn: 0, push: 1, motor }, wind);
          boat.ride!(TICK, false, wind);
          const { x, z, speed, drift } = boat.craft;
          expect(leftOf(lake, x, z)).toBeGreaterThan(0);
          slow = leftOf(lake, x, z) < 9 && Math.hypot(speed, drift!) < 0.7 ? slow + TICK : 0;
          longest = Math.max(longest, slow);
        }
        expect(longest, `wind ${index}, side ${side}`).toBeLessThan(6);
      }
    }
  });

  it('stays in the water with the helm hard over, astern, or let go in a storm', () => {
    const helms = [
      { turn: 1, push: 1 },
      { turn: -1, push: 1 },
      { turn: 0, push: -1 },
      { turn: 1, push: -1 },
      still,
    ];
    for (const helm of helms) {
      for (let side = 0; side < 8; side += 1) {
        const boat = atShore(side, Math.PI * (helm.push < 0 ? 1 : 0));
        const wind = { x: Math.cos(side * 0.79) * 16, z: Math.sin(side * 0.79) * 16 };
        for (let time = 0; time < 30; time += TICK) {
          boat.step(TICK, { ...helm, motor: side % 2 === 0 }, wind);
          boat.ride!(TICK, false, wind);
          expect(leftOf(lake, boat.craft.x, boat.craft.z)).toBeGreaterThan(0);
        }
      }
    }
  });

  it('finds its own way between docks and from the shore, in any wind', () => {
    for (const [index, wind] of breezes.entries()) {
      for (let to = 0; to < islands.length; to += 1) {
        const boat = atShore(index + to, index);
        const { berths, id } = islands[to];
        boat.goTo({ ...berths.boat, harbour: id });
        let arrived: string | null = null;
        for (let time = 0; time < 260 && !arrived; time += TICK * 2) {
          arrived = boat.step(TICK * 2, still, wind);
          boat.ride!(TICK * 2, false, wind);
        }
        expect(arrived, `wind ${index} to ${id}`).toBe(id);
      }
    }
  });
});

describe('the plane at the shore', () => {
  const hands: Array<[string, Helm]> = [
    ['nothing', still],
    ['the nose down', { turn: 0, push: 1 }],
    ['the nose up', { turn: 0, push: -1 }],
    ['a turn', { turn: 1, push: 0 }],
    ['a turn the other way', { turn: -1, push: 0 }],
  ];

  it.each(hands)('comes back by itself in easy mode with %s held', (name, helm) => {
    for (let side = 0; side < 16; side += 1) {
      const angle = side * 0.393;
      const pilot = createPlanePilot(islands, lake);
      pilot.place({
        x: Math.cos(angle) * 170,
        z: Math.sin(angle) * 170 + 14,
        y: 9 + (side % 4) * 5,
        heading: angle + ((side % 3) - 1) * 0.4,
        speed: 9 * PACE,
      });
      for (let time = 0; time < 45; time += TICK) {
        pilot.step(TICK, { ...helm, throttle: 0.8 });
        const { x, y, z } = pilot.craft;
        const where = `${name}, side ${side}, after ${time.toFixed(1)} s`;
        expect(y + 0.7, where).toBeGreaterThan(heightAt(x, z));
        expect(leftOf(lake, x, z), where).toBeGreaterThan(-15);
        expect(pilot.reading!().mishap, where).toBe(false);
      }
    }
  });

  const powers = [0.55, 0.7, 0.85, 1];
  it.each(powers.flatMap((throttle) => [8, 14, 30, 60].map((y) => [throttle, y])))(
    'turns back before the mountains in real mode, at a power of %d from %d up',
    (throttle, y) => {
      for (const water of [lake, layLake({ x: 0, z: 0 }, 300)]) {
        for (let side = 0; side < 16; side += 1) {
          const angle = side * 0.393 + throttle;
          const pilot = createPlanePilot([], water);
          pilot.place({
            x: Math.cos(angle) * 190,
            z: Math.sin(angle) * 190,
            y,
            heading: angle,
            speed: (side % 2 ? 13 : 9) * PACE,
          });
          for (let time = 0; time < 30; time += TICK) {
            pilot.step(TICK, { ...still, real: true, throttle });
            const { x, y: height, z, roll } = pilot.craft;
            const where = `side ${side}, lake ${water.radius}, after ${time.toFixed(1)} s`;
            // It is put down here closer to the shore than so fast a plane would get by itself.
            expect(leftOf(water, x, z), where).toBeGreaterThan(-20);
            expect(height, where).toBeGreaterThan(water.shore.heightAt(x, z) + 0.2);
            expect(Math.abs(roll!), where).toBeLessThan(1.05);
          }
        }
      }
    }
  );

  it.each([0.5, 0.65, 0.8, 1])(
    'comes round in one go in easy mode, at a power of %d',
    (throttle) => {
      for (let side = 0; side < 16; side += 1) {
        const angle = side * 0.393;
        const pilot = createPlanePilot([], lake);
        const [x, z] = [Math.cos(angle) * 190, Math.sin(angle) * 190];
        pilot.place({ x, z, y: 12, heading: angle + 0.2, speed: 8.4 * PACE });
        let [began, ended] = [0, 0];
        for (let time = 0; time < 30 && !ended; time += TICK) {
          pilot.step(TICK, { ...still, throttle });
          const { heading } = pilot.craft;
          const home = Math.cos(inwardOf(lake, pilot.craft.x, pilot.craft.z) - heading);
          if (!began && Math.abs(heading - angle - 0.2) > 0.4) {
            began = time;
            expect(pilot.reading!().homing).toBe(true);
          }
          if (began && home > 0.8) ended = time;
        }
        expect(began, `side ${side}`).toBeGreaterThan(0);
        expect(ended - began, `side ${side}`).toBeGreaterThan(0);
        expect(ended - began, `side ${side}`).toBeLessThan(6);
      }
    }
  );

  it('keeps over the water in easy mode, and well above the trees where it does not', () => {
    for (const throttle of [0, 0.2, 0.5, 0.7, 1]) {
      for (const push of [0, -1, 1]) {
        for (let side = 0; side < 16; side += 1) {
          const angle = side * 0.393 + throttle;
          const pilot = createPlanePilot([], lake);
          const [x, z] = [Math.cos(angle) * 130, Math.sin(angle) * 130];
          const y = 8 + (side % 4) * 6;
          pilot.place({ x, z, y, heading: angle + (side % 3) * 0.35, speed: 9 * PACE });
          for (let time = 0; time < 28; time += TICK) {
            pilot.step(TICK, { turn: 0, push, throttle });
            const { craft } = pilot;
            const over = -leftOf(lake, craft.x, craft.z);
            const where = `power ${throttle}, push ${push}, side ${side}, ${time.toFixed(1)} s`;
            expect(over, where).toBeLessThan(8);
            if (over > 0) expect(craft.y - heightAt(craft.x, craft.z), where).toBeGreaterThan(8);
          }
        }
      }
    }
  });

  it.each([false, true])('taxies freely near the shore, but not onto it (real: %s)', (real) => {
    for (let side = 0; side < 16; side += 1) {
      const angle = side * 0.393;
      const pilot = createPlanePilot([], lake);
      const out = lake.radius - 12;
      const [x, z] = [Math.cos(angle) * out, Math.sin(angle) * out];
      pilot.place({ x, z, heading: angle });
      const from = pilot.craft.heading;
      let least = Infinity;
      for (let time = 0; time < 40; time += TICK) {
        pilot.step(TICK, { ...still, real, throttle: 0.25 });
        const left = leftOf(lake, pilot.craft.x, pilot.craft.z);
        least = Math.min(least, left);
        if (left > 6 && least === left) {
          expect(Math.abs(pilot.craft.heading - from), `side ${side}`).toBeLessThan(0.35);
        }
        expect(pilot.reading!().mishap, `side ${side}`).toBe(false);
      }
      expect(least, `side ${side}`).toBeGreaterThan(0);
      expect(least, `side ${side}`).toBeLessThan(6);
    }
  });

  it('flies itself from any dock to any other', () => {
    for (const from of islands) {
      for (const to of islands) {
        if (from === to) continue;
        const pilot = createPlanePilot(islands, lake);
        pilot.moor(from.id);
        pilot.goTo({ ...to.berths.plane, harbour: to.id });
        let arrived: string | null = null;
        for (let time = 0; time < 150 && !arrived; time += TICK * 2) {
          arrived = pilot.step(TICK * 2, still);
        }
        expect(arrived, `${from.id} to ${to.id}`).toBe(to.id);
      }
    }
  });
});
