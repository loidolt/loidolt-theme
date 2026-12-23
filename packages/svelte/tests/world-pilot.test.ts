import { describe, expect, it } from 'vitest';
import { angleTo, createPilot, type Harbour } from '../src/lib/world-pilot.js';

/** A round island of radius 8 whose dock looks along `angle`. */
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

/** The plane may fly on past the sea before it comes round. */
const beyond = { boat: 14, plane: 420 };

describe.each(['boat', 'plane'] as const)('the %s', (kind) => {
  it('finds its own way to a dock from anywhere, without running aground', () => {
    for (let index = 0; index < 48; index += 1) {
      const pilot = createPilot(kind, harbours, sea);
      const around = (index / 48) * Math.PI * 2;
      const out = index % 2 ? 22 : 31;
      const [x, z] = [sea.x + Math.cos(around) * out, sea.z + Math.sin(around) * out];
      pilot.place({ x, z, heading: index * 1.7 });
      const target = harbours[index % 3 ? 1 : 0];
      pilot.goTo({ ...target.berths[kind], harbour: target.id });
      let docked: string | null = null;
      for (let time = 0; time < 45 && !docked; time += TICK) {
        docked = pilot.step(TICK, still);
        if (kind === 'boat') {
          for (const each of harbours) {
            expect(Math.hypot(pilot.craft.x - each.x, pilot.craft.z - each.z)).toBeGreaterThan(7.9);
          }
        }
      }
      expect(docked, `from ${x.toFixed()}, ${z.toFixed()}`).toBe(target.id);
      expect(pilot.craft.y).toBe(0);
    }
  });

  it('goes from one dock to the next', () => {
    const pilot = createPilot(kind, harbours, sea);
    pilot.moor('home');
    expect(pilot.near()).toBe('home');
    pilot.goTo({ ...harbours[1].berths[kind], harbour: 'ann' });
    let docked: string | null = null;
    for (let time = 0; time < 45 && !docked; time += TICK) docked = pilot.step(TICK, still);
    expect(docked).toBe('ann');
  });

  it('stays in the sea however long someone holds a key', () => {
    const pilot = createPilot(kind, harbours, sea);
    pilot.moor('home');
    for (let time = 0; time < 60; time += TICK) {
      pilot.step(TICK, { turn: 0, push: 1 });
      const { x, z } = pilot.craft;
      expect(Math.hypot(x - sea.x, z - sea.z)).toBeLessThan(sea.radius + beyond[kind]);
    }
  });

  it('gives the helm back as soon as someone steers', () => {
    const pilot = createPilot(kind, harbours, sea);
    pilot.moor('home');
    pilot.goTo({ x: 13, z: 20 });
    pilot.step(TICK, { turn: 1, push: 0 });
    expect(pilot.destination).toBeNull();
  });
});

it('keeps the boat off the land', () => {
  const pilot = createPilot('boat', harbours, sea);
  pilot.place({ x: 14, z: 0, heading: Math.PI });
  for (let time = 0; time < 10; time += TICK) {
    pilot.step(TICK, { turn: 0, push: 1 });
    expect(Math.hypot(pilot.craft.x, pilot.craft.z)).toBeGreaterThan(8);
  }
});

it('lifts the plane over a hill', () => {
  const pilot = createPilot('plane', harbours, sea);
  pilot.place({ x: 22, z: 0, y: 3, heading: Math.PI, speed: 9 });
  for (let time = 0; time < 4; time += TICK) {
    pilot.step(TICK, { turn: 0, push: -1 });
    const { x, y, z } = pilot.craft;
    expect(y).toBeGreaterThan(harbours[0].levelAt(x, z) * 0.5);
  }
});

it('turns the short way round', () => {
  expect(angleTo(3, -3)).toBeCloseTo(6 - 2 * Math.PI);
  expect(angleTo(0.5, 0.2)).toBeCloseTo(0.3);
});

it('goes round rocks on its way, and slides off them when steered into one', () => {
  const rock = { x: 13, z: 16, radius: 3 };
  const clear = (pilot: ReturnType<typeof createPilot>) =>
    expect(Math.hypot(pilot.craft.x - rock.x, pilot.craft.z - rock.z)).toBeGreaterThan(2.9);
  const auto = createPilot('boat', harbours, sea, [rock]);
  auto.place({ x: 13, z: 26, heading: 0 });
  auto.goTo({ ...harbours[1].berths.boat, harbour: 'ann' });
  let docked: string | null = null;
  for (let time = 0; time < 60 && !docked; time += TICK) {
    docked = auto.step(TICK, still);
    clear(auto);
  }
  expect(docked).toBe('ann');
  const steered = createPilot('boat', harbours, sea, [rock]);
  steered.place({ x: 13, z: 26, heading: -Math.PI / 2 });
  for (let time = 0; time < 12; time += TICK) {
    steered.step(TICK, { turn: 0, push: 1 });
    clear(steered);
  }
});
