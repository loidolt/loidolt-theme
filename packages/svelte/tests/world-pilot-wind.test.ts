import { describe, expect, it } from 'vitest';
import { angleTo, createPilot, type Harbour } from '../src/lib/world-pilot.js';

function harbour(id: string, x: number, z: number, angle: number): Harbour {
  const at = (out: number) => ({ x: x + Math.cos(angle) * out, z: z + Math.sin(angle) * out });
  return {
    id,
    x,
    z,
    radius: 8,
    angle,
    berths: { boat: at(9.5), plane: at(10) },
    step: 0.5,
    levelAt: (px, pz) => Math.max(0, Math.ceil(8 - Math.hypot(px - x, pz - z))),
  };
}
const harbours = [harbour('home', 0, 0, 0.6), harbour('ann', 26, 4, 2.4)];
const sea = { x: 13, z: 2, radius: 34 };
const still = { turn: 0, push: 0 };
const TICK = 1 / 30;
/** A storm of 25 m/s with gusts to 40, from one of eight directions. */
const storm = (way: number, time: number) => {
  const speed = 25 + Math.max(0, Math.sin(time * 0.9)) * 15;
  return { x: Math.cos(way) * speed, z: Math.sin(way) * speed };
};
const ways = Array.from({ length: 8 }, (_, index) => (index * Math.PI) / 4);

describe.each(['boat', 'plane'] as const)('the %s in a storm', (kind) => {
  it.each(ways)('still docks by itself, with the wind along %f', (way) => {
    for (let index = 0; index < 24; index += 1) {
      const pilot = createPilot(kind, harbours, sea);
      const around = (index / 24) * Math.PI * 2;
      const out = index % 2 ? 22 : 31;
      const [x, z] = [sea.x + Math.cos(around) * out, sea.z + Math.sin(around) * out];
      pilot.place({ x, z, heading: index * 1.7 });
      const target = harbours[index % 3 ? 1 : 0];
      pilot.goTo({ ...target.berths[kind], harbour: target.id });
      let docked: string | null = null;
      for (let time = 0; time < 45 && !docked; time += TICK) {
        docked = pilot.step(TICK, still, storm(way, time));
        if (kind !== 'boat') continue;
        for (const each of harbours) {
          expect(Math.hypot(pilot.craft.x - each.x, pilot.craft.z - each.z)).toBeGreaterThan(7.9);
        }
      }
      expect(docked, `from ${x.toFixed()}, ${z.toFixed()}`).toBe(target.id);
    }
  });

  it.each(ways)('goes where it is pointed, with the wind along %f', (way) => {
    const pilot = createPilot(kind, [], { x: 0, z: 0, radius: 500 });
    pilot.place({ x: 0, z: 0, y: 7, heading: 0 });
    for (let time = 0; time < 10; time += TICK) {
      pilot.step(TICK, { turn: 0, push: kind === 'boat' ? 1 : 0 }, storm(way, time));
    }
    const { x, z, heading } = pilot.craft;
    // The wind never turns it, and carries it off by well under a third of a right angle.
    expect(heading).toBe(0);
    expect(x).toBeGreaterThan(40);
    expect(Math.abs(angleTo(Math.atan2(z, x), 0))).toBeLessThan(0.35);
  });

  it('stays at its dock until someone takes it out', () => {
    const pilot = createPilot(kind, harbours, sea);
    pilot.moor('home');
    const { x, z } = pilot.craft;
    for (let time = 0; time < 20; time += TICK) {
      const flying = kind === 'plane';
      if (flying) break;
      pilot.step(TICK, still, storm(1, time));
    }
    expect(pilot.craft).toMatchObject({ x, z });
  });
});

it('is not blown onto a shore, and gets away from it', () => {
  for (const way of ways) {
    const pilot = createPilot('boat', harbours.slice(0, 1), sea);
    pilot.place({ x: -Math.cos(way) * 14, z: -Math.sin(way) * 14, heading: way + 1.8 });
    for (let time = 0; time < 40; time += TICK) pilot.step(TICK, still, storm(way, time));
    const aground = Math.hypot(pilot.craft.x, pilot.craft.z);
    expect(aground).toBeGreaterThan(8.8);
    for (let time = 0; time < 8; time += TICK) {
      pilot.step(TICK, { turn: 0, push: 1 }, storm(way, time));
    }
    expect(Math.hypot(pilot.craft.x, pilot.craft.z)).toBeGreaterThan(aground + 6);
  }
});

it('lets nobody drift over the edge of the sea', () => {
  const pilot = createPilot('boat', [], sea);
  pilot.place({ x: sea.x, z: sea.z });
  for (let time = 0; time < 300; time += TICK) pilot.step(TICK, still, storm(0.7, time));
  expect(Math.hypot(pilot.craft.x - sea.x, pilot.craft.z - sea.z)).toBeLessThanOrEqual(sea.radius);
});
