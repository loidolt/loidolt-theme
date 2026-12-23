import { describe, expect, it } from 'vitest';
import { createBoatPilot } from '../src/lib/world-boat.js';
import type { Harbour, Helm } from '../src/lib/world-pilot.js';

const TICK = 1 / 60;
const sea = { x: 0, z: 0, radius: 400 };
const still: Helm = { turn: 0, push: 0 };

/** A round island with a beach, and a jetty like the ones in the world. */
function island(id: string, x: number, z: number, angle: number, radius = 8): Harbour {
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
    levelAt: (atX, atZ) => Math.max(0, Math.min(3, (radius - Math.hypot(atX - x, atZ - z)) * 0.6)),
    step: 1,
  };
}
const home = island('home', 0, 0, Math.PI / 2);
const ann = island('ann', 60, 0, Math.PI);

function run(
  pilot: ReturnType<typeof createBoatPilot>,
  seconds: number,
  helm: Helm = still,
  { tick = TICK, wind }: { tick?: number; wind?: { x: number; z: number } } = {}
) {
  for (let step = 0; step < Math.round(seconds / tick); step += 1) {
    const docked = pilot.step(tick, helm, wind);
    pilot.ride?.(tick);
    if (docked) return docked;
  }
  return null;
}
const atSea = (water?: (x: number, z: number) => number) => {
  const pilot = createBoatPilot([home, ann], sea, [], water);
  pilot.place({ x: 0, z: 150, heading: 0, speed: 0 });
  return pilot;
};

describe('the boat under way', () => {
  it('gathers way, coasts on without the engine, and stops with it', () => {
    const { craft, ...pilot } = atSea();
    const boat = { craft, ...pilot } as ReturnType<typeof atSea>;
    run(boat, 1, { turn: 0, push: 1 });
    expect(craft.speed).toBeGreaterThan(2.5);
    expect(craft.speed).toBeLessThan(6);
    run(boat, 9, { turn: 0, push: 1 });
    const top = craft.speed;
    expect(top).toBeGreaterThan(8.5);
    run(boat, 2);
    expect(craft.speed).toBeGreaterThan(2);
    const from = craft.x;
    run(boat, 1.6, { turn: 0, push: -1 });
    expect(craft.speed).toBeLessThan(0.3);
    expect(craft.x - from).toBeLessThan(5);
    run(boat, 6, { turn: 0, push: -1 });
    expect(-craft.speed).toBeGreaterThan(2);
    expect(-craft.speed).toBeLessThan(top / 2);
  });

  it('turns to starboard with a slide to port, and loses speed in it', () => {
    const boat = atSea();
    run(boat, 8, { turn: 0, push: 1 });
    const { speed, heading } = boat.craft;
    run(boat, 2, { turn: 1, push: 1 });
    expect(boat.craft.heading - heading).toBeGreaterThan(1.2);
    expect(boat.craft.drift).toBeLessThan(-1);
    expect(boat.craft.speed).toBeLessThan(speed * 0.8);
    run(boat, 2.5, { turn: 0, push: 1 });
    expect(Math.abs(boat.craft.drift!)).toBeLessThan(0.1);
  });

  it('can turn where it lies, and answers the other way round astern', () => {
    const boat = atSea();
    run(boat, 3, { turn: 1, push: 0 });
    expect(boat.craft.heading).toBeGreaterThan(0.5);
    const back = atSea();
    run(back, 4, { turn: 1, push: -1 });
    expect(back.craft.heading).toBeLessThan(-0.5);
  });

  it('handles the same however fast the pictures come', () => {
    const [fast, slow] = [1 / 120, 1 / 20].map((tick) => {
      const boat = atSea();
      run(boat, 4, { turn: 0, push: 1 }, { tick });
      run(boat, 3, { turn: 0.6, push: 1 }, { tick });
      return boat.craft;
    });
    expect(Math.hypot(fast.x - slow.x, fast.z - slow.z)).toBeLessThan(0.6);
    expect(Math.abs(fast.heading - slow.heading)).toBeLessThan(0.05);
  });

  it('is set down the wind at sea, but not at a dock', () => {
    const storm = { x: 0, z: 25 };
    const boat = atSea();
    run(boat, 10, still, { wind: storm });
    expect(boat.craft.z).toBeGreaterThan(151);
    expect(boat.craft.z).toBeLessThan(170);
    boat.moor('home');
    const { x, z } = boat.craft;
    run(boat, 10, still, { wind: storm });
    expect([boat.craft.x, boat.craft.z]).toEqual([x, z]);
  });
});

describe('the boat among things', () => {
  it('slides along a shore it meets at a slant', () => {
    const boat = createBoatPilot([home, ann], sea);
    boat.place({ x: -16, z: -6, heading: 0, speed: 7 });
    for (let time = 0; time < 5; time += TICK) {
      boat.step(TICK, { turn: 0, push: 1 });
      expect(Math.hypot(boat.craft.x, boat.craft.z)).toBeGreaterThan(8);
    }
    expect(boat.craft.x).toBeGreaterThan(6);
  });

  it('gets off a shore it ran straight onto', () => {
    const boat = createBoatPilot([home, ann], sea);
    boat.place({ x: -20, z: 0, heading: 0, speed: 8 });
    let slowest = Infinity;
    for (let step = 0; step < 2 / TICK; step += 1) {
      run(boat, TICK, { turn: 0, push: 1 });
      slowest = Math.min(slowest, Math.abs(boat.craft.speed));
    }
    expect(slowest).toBeLessThan(1);
    run(boat, 4, { turn: 0, push: -1 });
    expect(Math.hypot(boat.craft.x, boat.craft.z)).toBeGreaterThan(12);
    // Pushing on instead, it turns away along the shore.
    boat.place({ x: -20, z: 0, heading: 0, speed: 8 });
    run(boat, 8, { turn: 0, push: 1 });
    expect(Math.hypot(boat.craft.x, boat.craft.z)).toBeGreaterThan(14);
  });

  it('does not go through a jetty', () => {
    const boat = createBoatPilot([home, ann], sea);
    // Across the jetty, which runs from the shore along z.
    boat.place({ x: 6, z: 9.7, heading: Math.PI, speed: 6 });
    run(boat, 1.2, { turn: 0, push: 0.6 });
    expect(boat.craft.x).toBeGreaterThan(1.5);
  });
});

it('brushes past a buoy instead of stopping at it', () => {
  const buoy = { x: 12, z: 150.2, radius: 1.05, soft: true };
  const boat = createBoatPilot([home, ann], sea, [buoy]);
  boat.place({ x: 0, z: 150, heading: 0, speed: 8 });
  run(boat, 3, { turn: 0, push: 1 });
  expect(boat.craft.x).toBeGreaterThan(20);
  expect(boat.craft.z).toBeLessThan(150);
});

describe('docking', () => {
  it('ties up when it is brought in slowly by hand, and lies with its bow to the sea', () => {
    const boat = createBoatPilot([home, ann], sea);
    const { x, z } = home.berths.boat;
    boat.place({ x, z: z + 6, heading: -Math.PI / 2, speed: 2.2 });
    expect(run(boat, 6)).toBe('home');
    // Nobody is at the helm now, but it is still turned round.
    for (let time = 0; time < 6; time += TICK) boat.ride!(TICK);
    expect(boat.craft.x).toBeCloseTo(x);
    expect(boat.craft.z).toBeCloseTo(z);
    expect(Math.sin(boat.craft.heading)).toBeCloseTo(1);
  });

  it('does not tie up when it only goes past', () => {
    const boat = createBoatPilot([home, ann], sea);
    const { z } = home.berths.boat;
    boat.place({ x: 14, z: z + 1.9, heading: Math.PI, speed: 8 });
    expect(run(boat, 3, { turn: 0, push: 1 })).toBeNull();
  });

  it('lets someone leave without tying up again at once', () => {
    const boat = createBoatPilot([home, ann], sea);
    boat.moor('home');
    expect(run(boat, 0.4, { turn: 0, push: 1 })).toBeNull();
    expect(run(boat, 3)).toBeNull();
    expect(boat.craft.z).toBeGreaterThan(home.berths.boat.z);
  });

  it('finds its way by itself in a storm, from wherever it is', () => {
    for (let start = 0; start < 24; start += 1) {
      const boat = createBoatPilot([home, ann], sea);
      const wind = { x: Math.cos(start) * 28, z: Math.sin(start) * 28 };
      const target = start % 2 ? home : ann;
      if (start % 3 === 0) boat.moor(start % 2 ? 'ann' : 'home');
      else {
        const away = 14 + start * 3;
        const [x, z] = [Math.cos(start * 2.4) * away, Math.sin(start * 2.4) * away];
        if (Math.hypot(x - ann.x, z) < 12) continue;
        boat.place({ x, z, heading: start * 1.7, speed: 4 });
      }
      boat.goTo({ ...target.berths.boat, harbour: target.id });
      expect(run(boat, 60, still, { wind })).toBe(target.id);
    }
  });
});

describe('the boat on the waves', () => {
  let time = 0;
  const waves = (x: number) => Math.sin(x * 0.45 + time * 1.3) * 0.35;
  const sail = (helm: Helm, seconds = 12) => {
    time = 0;
    const boat = atSea((x) => waves(x));
    const seen = { pitch: 0, off: 0 };
    for (let step = 0; step < seconds / TICK; step += 1) {
      time += TICK;
      boat.step(TICK, helm);
      boat.ride!(TICK);
      const { x, pitch, heave } = boat.craft as Required<typeof boat.craft>;
      seen.pitch = Math.max(seen.pitch, Math.abs(pitch));
      seen.off = Math.max(seen.off, Math.abs(heave - waves(x)));
    }
    return { boat, seen };
  };

  it('goes up and down with them, neither under nor in the air', () => {
    const { seen } = sail({ turn: 0, push: 1 });
    expect(seen.pitch).toBeGreaterThan(0.05);
    expect(seen.pitch).toBeLessThan(0.45);
    expect(seen.off).toBeLessThan(0.45);
  });

  it('leans out of a turn', () => {
    const boat = atSea(() => 0);
    run(boat, 6, { turn: 0, push: 1 });
    run(boat, 2, { turn: 1, push: 1 });
    expect(boat.craft.roll).toBeLessThan(-0.05);
  });

  it('does not rock for someone who asked for less motion', () => {
    const boat = atSea((x) => waves(x));
    for (let step = 0; step < 300; step += 1) {
      boat.step(TICK, { turn: 1, push: 1 });
      boat.ride!(TICK, true);
      expect([boat.craft.pitch, boat.craft.roll]).toEqual([0, 0]);
    }
  });
});

describe('the boat under sail', () => {
  /** From the north, so that a boat that heads east has it on its port beam. */
  const beam = { x: 0, z: 9 };

  it('sails in the wind, and goes by engine for whoever asks', () => {
    const [sailed, motored] = [undefined, true].map((motor) => {
      const boat = atSea();
      run(boat, 20, { turn: 0, push: 1, motor }, { wind: beam });
      return boat;
    });
    expect(sailed.craft.rig!.hoist).toBe(1);
    expect(sailed.craft.throttle).toBeCloseTo(0);
    expect(sailed.craft.speed).toBeGreaterThan(5);
    expect(sailed.craft.rig!.boom).toBeGreaterThan(0.2);
    expect(sailed.log!().wind!.angle).toBeLessThan(0);
    expect(motored.craft.rig!.hoist).toBe(0);
    expect(motored.craft.throttle).toBeCloseTo(1);
    expect(motored.log!().wind).toBeNull();
  });

  it('changes over without losing its way', () => {
    const boat = atSea();
    run(boat, 15, { turn: 0, push: 1 }, { wind: beam });
    for (const motor of [true, false]) {
      let least = Infinity;
      for (let time = 0; time < 6; time += TICK) {
        run(boat, TICK, { turn: 0, push: 1, motor }, { wind: beam });
        least = Math.min(least, boat.craft.speed);
      }
      expect(least).toBeGreaterThan(4.5);
      expect(boat.craft.rig!.hoist).toBe(motor ? 0 : 1);
    }
  });

  it('heels away from the wind, but not for someone who asked for less motion', () => {
    const boat = atSea(() => 0);
    run(boat, 15, { turn: 0, push: 1 }, { wind: beam });
    expect(boat.craft.roll).toBeGreaterThan(0.08);
    boat.step(TICK, { turn: 0, push: 1 }, beam);
    boat.ride!(TICK, true, beam);
    expect(boat.craft.roll).toBe(0);
    expect(boat.craft.rig!.flutter).toBe(0);
  });

  it('gets going for someone who only holds the sheets in, wherever the wind is', () => {
    for (let from = -180; from < 180; from += 15) {
      const angle = home.angle + (from * Math.PI) / 180;
      const wind = { x: -Math.cos(angle) * 6, z: -Math.sin(angle) * 6 };
      const boat = createBoatPilot([home, ann], sea);
      boat.moor('home');
      let flapping = 0;
      for (let step = 0; step < 8 / TICK; step += 1) {
        boat.step(TICK, { turn: 0, push: 1 }, wind);
        boat.ride!(TICK, false, wind);
        const { hoist, fill } = boat.craft.rig!;
        if (hoist === 1 && fill < 0.6) flapping += TICK;
      }
      expect(flapping, `the wind at ${from} degrees`).toBeLessThan(1);
      expect(boat.craft.speed, `the wind at ${from} degrees`).toBeGreaterThan(4);
    }
  });

  it('waits until someone steers, and then sets off at once', () => {
    const wind = { x: -7, z: 0 };
    for (const place of ['dock', 'sea']) {
      const boat = createBoatPilot([home, ann], sea);
      boat.moor('home');
      if (place === 'sea') {
        boat.place({ x: 0, z: 150, heading: 0.3, speed: 3 });
        boat.rest!();
      }
      const { x, z } = boat.craft;
      const steer = (push: number, seconds: number) => {
        for (let step = 0; step < seconds / TICK; step += 1) {
          boat.step(TICK, { turn: 0, push }, wind);
          boat.ride!(TICK, false, wind);
          expect(boat.craft.speed).toBeGreaterThan(-0.05);
        }
        return Math.hypot(boat.craft.x - x, boat.craft.z - z);
      };
      expect(steer(0, 20)).toBe(0);
      expect(steer(1, 3), place).toBeGreaterThan(6);
    }
  });

  it('turns away by itself from a rock it runs into', () => {
    for (const from of [-150, -90, -30, 30, 90, 150]) {
      for (const aside of [-1.5, 0, 1.5]) {
        const angle = (from * Math.PI) / 180;
        const wind = { x: -Math.cos(angle) * 6, z: -Math.sin(angle) * 6 };
        const boat = createBoatPilot([home, ann], sea, [{ x: 12, z: 150 + aside, radius: 3 }]);
        boat.place({ x: 0, z: 150, heading: 0, speed: 5 });
        let longest = 0;
        let slow = 0;
        for (let step = 0; step < 20 / TICK; step += 1) {
          boat.step(TICK, { turn: 0, push: 1 }, wind);
          boat.ride!(TICK, false, wind);
          slow = Math.abs(boat.craft.speed) < 1 ? slow + TICK : 0;
          longest = Math.max(longest, slow);
        }
        const { x, z, speed } = boat.craft;
        const said = `the wind at ${from} degrees, ${aside} aside`;
        expect(longest, said).toBeLessThan(3.5);
        expect(speed, said).toBeGreaterThan(3);
        expect(Math.hypot(x - 12, z - 150 - aside), said).toBeGreaterThan(12);
      }
    }
  });

  it('gets away from a dock that faces the wind, and takes the sails down at one', () => {
    const boat = createBoatPilot([home, ann], sea);
    boat.moor('home');
    const onshore = { x: 0, z: -14 };
    run(boat, 4, { turn: 0, push: 1 }, { wind: onshore });
    expect(boat.craft.z).toBeGreaterThan(home.berths.boat.z + 8);
    boat.goTo({ ...ann.berths.boat, harbour: 'ann' });
    expect(run(boat, 90, still, { wind: onshore })).toBe('ann');
    for (let time = 0; time < 6; time += TICK) boat.ride!(TICK, false, onshore);
    expect(boat.craft.rig!.hoist).toBe(0);
    expect(boat.craft.rig!.boom).toBeCloseTo(0);
  });
});

describe('the way past an island in between', () => {
  it('goes round its jetty, by sail and by engine', () => {
    const middle = island('middle', 0, 0, Math.PI / 2);
    for (const motor of [false, true]) {
      for (let at = 0; at < 24; at += 1) {
        const angle = (at / 24) * Math.PI * 2;
        const far = (id: string, out: number) =>
          island(id, Math.cos(angle) * out, Math.sin(angle) * out, angle + (out > 0 ? Math.PI : 0));
        const pilot = createBoatPilot([middle, far('here', 90), far('there', -90)], sea);
        pilot.moor('here');
        pilot.goTo({ ...far('there', -90).berths.boat, harbour: 'there' });
        const helm = { turn: 0, push: 0, motor };
        expect(run(pilot, 90, helm, { wind: { x: 5, z: 2 } })).toBe('there');
      }
    }
  });
});
