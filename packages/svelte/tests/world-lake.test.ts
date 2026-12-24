import { describe, expect, it, vi } from 'vitest';
import { createBoatPilot } from '../src/lib/world-boat.js';
import {
  airOf,
  roomwardOf,
  inwardOf,
  layLake,
  leftOf,
  shapeShore,
  GROUNDS,
} from '../src/lib/world-lake.js';
import type { Harbour, Helm } from '../src/lib/world-pilot.js';
import { PACE, createPlanePilot } from '../src/lib/world-plane.js';
import { createRoutes } from '../src/lib/world-route.js';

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
/** A world with so many islands around the one in the middle. */
function world(count: number, ring: number, turned = 0.9) {
  const islands = [
    island('home', 0, 0, Math.PI / 2),
    ...Array.from({ length: count }, (_, at) => {
      const angle = (at / count) * Math.PI * 2;
      return island(
        `${at}`,
        Math.cos(angle) * ring,
        Math.sin(angle) * ring,
        angle + Math.PI + at * turned
      );
    }),
  ];
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lake = layLake(
    islands.map(({ x, z, radius, angle, berths }) => ({
      x,
      z,
      radius,
      lane: { ...berths.plane, angle, length: 150 },
    })),
    random
  );
  return { islands, lake };
}
const { islands, lake } = world(8, 170);
const { heightAt } = lake.shore;

/** Points that lie so far within something, spread evenly over all of the lake. */
function spread(far: (x: number, z: number) => number, off: number, count: number, water = lake) {
  const found: Array<{ x: number; z: number; out: number }> = [];
  const { widest } = water.shore;
  for (let x = water.x - widest; x < water.x + widest; x += 3) {
    for (let z = water.z - widest; z < water.z + widest; z += 3) {
      if (Math.abs(far(x, z) - off) > 1.5) continue;
      // The way out, straight at the shore.
      const out = Math.atan2(far(x, z - 2) - far(x, z + 2), far(x - 2, z) - far(x + 2, z));
      found.push({ x, z, out });
    }
  }
  return Array.from(
    { length: count },
    (_, at) => found[Math.floor(((at + 0.5) / count) * found.length)]
  );
}

describe('the lake', () => {
  const worlds = [
    [0, 0],
    [1, 130],
    [3, 130],
    [7, 151],
    [8, 170],
    [12, 260],
  ];
  it.each(worlds)('leaves room round %d islands and out of every dock', (count, ring) => {
    const { islands, lake } = world(count, ring);
    for (const { x, z, radius, angle, berths } of islands) {
      for (let turn = 0; turn < 6.3; turn += 0.1) {
        const out = radius + 32;
        expect(leftOf(lake, x + Math.cos(turn) * out, z + Math.sin(turn) * out)).toBeGreaterThan(0);
      }
      for (let out = 0; out <= 150; out += 5) {
        const [atX, atZ] = [
          berths.plane.x + Math.cos(angle) * out,
          berths.plane.z + Math.sin(angle) * out,
        ];
        expect(leftOf(lake, atX, atZ)).toBeGreaterThan(20);
        expect(heightAt(atX, atZ)).toBeDefined();
        expect(airOf(lake, atX, atZ)).toBeGreaterThan(-12);
      }
    }
  });

  it.each(worlds)(
    'has arms and headlands with %d islands, all of it within reach',
    (count, ring) => {
      const { islands, lake } = world(count, ring);
      const { widest } = lake.shore;
      const shores: number[] = [];
      for (let angle = 0; angle < 6.28; angle += 0.05) {
        let away = 5;
        while (leftOf(lake, lake.x + Math.cos(angle) * away, lake.z + Math.sin(angle) * away) > 0) {
          away += 2;
        }
        shores.push(away);
        expect(away).toBeLessThan(widest + 3);
      }
      // Anything but a circle.
      expect(Math.max(...shores) / Math.min(...shores)).toBeGreaterThan(1.7);

      const routes = createRoutes(lake, islands);
      for (const from of spread(lake.shore.left, 12, 40, lake)) {
        let at: { x: number; z: number } = from;
        for (let leg = 0; leg < 40 && at !== islands[0].berths.boat; leg += 1) {
          const next = routes.next(at, islands[0].berths.boat);
          expect(routes.open(at, next)).toBe(true);
          at = next;
        }
        expect(at, `from ${from.x.toFixed()}, ${from.z.toFixed()}`).toBe(islands[0].berths.boat);
      }
    }
  );

  it.each(worlds)('names coves that a boat gets into, with %d islands', (count, ring) => {
    const { islands, lake } = world(count, ring);
    const { coves } = lake;
    expect(new Set(coves.map(({ kind }) => kind)).size).toBeGreaterThan(2);
    expect(new Set(coves.map(({ id }) => id)).size).toBe(coves.length);
    for (const { id, x, z, radius } of coves) {
      const around = Array.from({ length: 40 }, (_, at) => {
        const out = (at % 5) * 0.18 * radius;
        return leftOf(lake, x + Math.cos(at) * out, z + Math.sin(at) * out);
      });
      expect(Math.max(...around), id).toBeGreaterThan(9);
      for (const each of islands) {
        expect(Math.hypot(each.x - x, each.z - z), id).toBeGreaterThan(radius);
      }
    }
  });

  it('says how far the shore is', () => {
    for (const off of [3, 12, 30]) {
      for (const { x, z, out } of spread(lake.shore.left, off, 60)) {
        const left = leftOf(lake, x, z);
        const around = (far: number) =>
          Array.from({ length: 90 }, (_, at) => {
            const turn = (at / 90) * Math.PI * 2;
            return leftOf(lake, x + Math.cos(turn) * far, z + Math.sin(turn) * far);
          });
        expect(Math.min(...around(left - 2))).toBeGreaterThan(0);
        expect(Math.min(...around(left * 1.08 + 1.5))).toBeLessThan(0);
        const inward = inwardOf(lake, x, z);
        expect(Math.cos(inward - out)).toBeLessThan(-0.8);
      }
    }
  });

  it('is shut in by mountains that are no higher than it says', () => {
    let highest = 0;
    for (let angle = 0; angle < 6.3; angle += 0.05) {
      let top = 0;
      for (let away = 250; away < 800; away += 5) {
        top = Math.max(top, heightAt(Math.cos(angle) * away, Math.sin(angle) * away));
      }
      expect(top).toBeGreaterThan(8);
      highest = Math.max(highest, top);
    }
    expect(highest).toBeGreaterThan(55);
    expect(highest).toBeLessThan(lake.highest);
  });

  it.each(['low', 'medium', 'high'] as const)('is drawn without holes in %s quality', (quality) => {
    let seed = 3;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const shape = shapeShore(lake, quality, random);
    const covers = new Set(shape.covers.flat());
    expect(covers.size).toBe(GROUNDS.length);
    const points = shape.points.flat();
    expect(points.every(Number.isFinite)).toBe(true);
    for (const tree of shape.trees.flat()) expect(leftOf(lake, tree.x, tree.z)).toBeLessThan(1);

    const edges = new Map<string, number>();
    const name = (at: number) => `${points[at].toFixed(3)},${points[at + 2].toFixed(3)}`;
    for (let at = 0; at < points.length; at += 9) {
      const [ax, , az, bx, , bz, cx, , cz] = points.slice(at, at + 9);
      // Every one looks up.
      expect((bz - az) * (cx - ax) - (bx - ax) * (cz - az)).toBeGreaterThan(-1e-6);
      for (const [from, to] of [
        [0, 3],
        [3, 6],
        [6, 0],
      ]) {
        const [one, two] = [name(at + from), name(at + to)];
        const back = edges.get(`${two}|${one}`);
        if (back === undefined) edges.set(`${one}|${two}`, at + from);
        else edges.delete(`${two}|${one}`);
      }
    }
    // What has no neighbour lies deep under water or far behind the mountains.
    for (const at of edges.values()) {
      const left = leftOf(lake, points[at], points[at + 2]);
      expect(left > 3 || left < -300, `${points[at]}, ${points[at + 2]}: ${left}`).toBe(true);
    }
  });
});

describe('the boat at the shore', () => {
  const breezes = [0, 5, 14].flatMap((speed) =>
    (speed ? [0, 1, 2, 3, 4, 5] : [0]).map((way) => ({
      x: Math.cos(way * 1.05) * speed,
      z: Math.sin(way * 1.05) * speed,
    }))
  );
  const shores = spread(lake.shore.left, 14, 24);
  /** Out near the shore somewhere, with the bow at it. */
  function atShore(side: number, off: number) {
    const { x, z, out } = shores[side % shores.length];
    const boat = createBoatPilot(islands, lake);
    boat.place({ x, z, heading: out + off, speed: 6 });
    return boat;
  }

  it('never gets onto the land, and never stays at it with the sheets or the throttle held', () => {
    for (const [index, wind] of breezes.entries()) {
      for (let count = 0; count < 8; count += 1) {
        const motor = count % 2 === 0;
        const side = count * 3 + (index % 3);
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
      for (let side = 0; side < shores.length; side += 1) {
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
        const boat = atShore(index * 5 + to * 7, index);
        const { berths, id } = islands[to];
        boat.goTo({ ...berths.boat, harbour: id });
        let arrived: string | null = null;
        for (let time = 0; time < 400 && !arrived; time += TICK * 2) {
          arrived = boat.step(TICK * 2, still, wind);
          boat.ride!(TICK * 2, false, wind);
        }
        expect(arrived, `wind ${index} to ${id}`).toBe(id);
      }
    }
  });
});

describe('the plane at the shore', () => {
  const { above } = lake.shore;
  /** Places so far from the end of the air, with the way straight at it. */
  const inAir = (off: number, count = 24) => spread(above, off, count);
  const hands: Array<[string, Helm]> = [
    ['nothing', still],
    ['the nose down', { turn: 0, push: -1 }],
    ['the nose up', { turn: 0, push: 1 }],
    ['a turn', { turn: 1, push: 0 }],
    ['a turn the other way', { turn: -1, push: 0 }],
  ];

  it.each(hands)('comes back by itself in easy mode with %s held', (name, helm) => {
    for (const [side, { x, z, out }] of inAir(75).entries()) {
      const pilot = createPlanePilot(islands, lake);
      pilot.place({
        x,
        z,
        y: 14 + (side % 4) * 5,
        heading: out + ((side % 3) - 1) * 0.4,
        speed: 9 * PACE,
      });
      for (let time = 0; time < 45; time += TICK) {
        pilot.step(TICK, { ...helm, throttle: 0.8 });
        const { x, y, z } = pilot.craft;
        const where = `${name}, side ${side}, after ${time.toFixed(1)} s`;
        expect(y + 0.7, where).toBeGreaterThan(heightAt(x, z));
        expect(airOf(lake, x, z), where).toBeGreaterThan(-10);
        expect(pilot.reading!().mishap, where).toBe(false);
      }
    }
  });

  const powers = [0.55, 0.7, 0.85, 1];
  it.each(powers.flatMap((throttle) => [8, 14, 30, 60].map((y) => [throttle, y])))(
    'turns back before the mountains in real mode, at a power of %d from %d up',
    (throttle, y) => {
      for (const water of [lake, world(12, 260).lake]) {
        for (const [side, { x, z, out }] of spread(water.shore.above, 85, 16, water).entries()) {
          const pilot = createPlanePilot([], water);
          pilot.place({
            x,
            z,
            y,
            heading: out,
            speed: (side % 2 ? 13 : 9) * PACE,
          });
          for (let time = 0; time < 30; time += TICK) {
            pilot.step(TICK, { ...still, real: true, throttle });
            const { x, y: height, z, roll } = pilot.craft;
            const where = `side ${side}, lake ${water.radius.toFixed()}, after ${time.toFixed(1)} s`;
            // It is put down here closer to the shore than so fast a plane would get by itself.
            expect(airOf(water, x, z), where).toBeGreaterThan(-36);
            expect(height, where).toBeGreaterThan(water.shore.heightAt(x, z) + 4);
            expect(Math.abs(roll!), where).toBeLessThan(1.05);
          }
        }
      }
    }
  );

  it.each([0.5, 0.65, 0.8, 1])(
    'comes round in one go in easy mode, at a power of %d',
    (throttle) => {
      for (const [side, { x, z, out }] of inAir(75).entries()) {
        const pilot = createPlanePilot([], lake);
        pilot.place({ x, z, y: 14, heading: out + 0.2, speed: 8.4 * PACE });
        let [began, ended] = [0, 0];
        for (let time = 0; time < 30 && !ended; time += TICK) {
          pilot.step(TICK, { ...still, throttle });
          const { heading } = pilot.craft;
          const home = Math.cos(roomwardOf(lake, pilot.craft.x, pilot.craft.z, true) - heading);
          if (!began && Math.abs(heading - out - 0.2) > 0.4) {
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
        for (const [side, { x, z, out }] of inAir(90, 16).entries()) {
          const pilot = createPlanePilot([], lake);
          const y = 8 + (side % 4) * 6;
          pilot.place({ x, z, y, heading: out + (side % 3) * 0.35, speed: 9 * PACE });
          for (let time = 0; time < 28; time += TICK) {
            pilot.step(TICK, { turn: 0, push, throttle });
            const { craft } = pilot;
            const past = -airOf(lake, craft.x, craft.z);
            const where = `power ${throttle}, push ${push}, side ${side}, ${time.toFixed(1)} s`;
            expect(past, where).toBeLessThan(8);
            // No trees stand lower than that, and none are taller than six units.
            const ground = heightAt(craft.x, craft.z);
            if (ground > 0.9) expect(craft.y - ground, where).toBeGreaterThan(6);
          }
        }
      }
    }
  });

  it.each([false, true])('taxies freely near the shore, but not onto it (real: %s)', (real) => {
    for (const [side, { x, z, out }] of spread(lake.shore.left, 14, 24).entries()) {
      const pilot = createPlanePilot([], lake);
      pilot.place({ x, z, heading: out });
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
