import { describe, expect, it } from 'vitest';
import { angleTo, clamp, type Craft } from '../src/lib/world-pilot.js';
import { createSail } from '../src/lib/world-sail.js';

const TICK = 1 / 60;
const DEGREE = Math.PI / 180;
/** From weak to a storm, in metres a second. */
const WINDS = [0.2, 3, 8, 16, 26];
/** The wind comes from −x in all of these, so straight upwind is this way. */
const UPWIND = Math.PI;
const still = { turn: 0, push: 0 };

function launch(speed: number, heading: number, way = 0, set = true) {
  const sail = createSail();
  if (set) sail.fillAway();
  const craft: Craft = { x: 0, y: 0, z: 0, heading, speed: way, lean: 0, drift: 0 };
  const wind = { x: speed, z: 0 };
  return {
    sail,
    craft,
    run(seconds: number, helm: Parameters<typeof sail.move>[2] = still, tick = TICK) {
      for (let step = 0; step < Math.round(seconds / tick); step += 1) {
        sail.move(tick, craft, helm, wind);
      }
      return craft;
    },
    /** Steers for a heading as `navigate` does. */
    steer(heading: number) {
      const off = angleTo(heading, craft.heading);
      sail.move(TICK, craft, { turn: clamp(off * 2.6 - craft.lean * 0.7, -1, 1), push: 0 }, wind);
    },
  };
}
/** Speed it settles at, at an angle to the wind in degrees. */
const settled = (wind: number, angle: number, sheet?: number) =>
  launch(wind, UPWIND - angle * DEGREE, 4).run(25, { ...still, sheet }).speed;

describe('the boat under sail', () => {
  it('is fastest across the wind, slower close to it, and slower before it', () => {
    for (const wind of WINDS.slice(1)) {
      const reach = settled(wind, 90);
      expect(reach).toBeGreaterThan(settled(wind, 45) + 1);
      expect(reach).toBeGreaterThan(settled(wind, 180) + 0.8);
      expect(reach).toBeLessThan(11);
    }
    expect(settled(8, 90)).toBeGreaterThan(settled(3, 90));
  });

  it('gets to windward best at about 40 degrees, as real boats do', () => {
    for (const wind of [5, 10, 20]) {
      const gain = (angle: number) => {
        const { run } = launch(wind, UPWIND - angle * DEGREE, 4);
        const from = run(20).x;
        return from - run(5).x;
      };
      const all = [26, 30, 34, 38, 42, 46, 50, 60].map((angle) => [gain(angle), angle]);
      const [, best] = all.reduce((a, b) => (b[0] > a[0] ? b : a));
      expect(best).toBeGreaterThanOrEqual(38);
      expect(best).toBeLessThanOrEqual(46);
    }
  });

  it('heels away from the wind, slides a little to leeward, and reefs in a storm', () => {
    // The wind on the port side.
    const { sail, craft, run } = launch(20, UPWIND + 50 * DEGREE, 4);
    run(20);
    const leeway = Math.atan2(craft.drift!, craft.speed) / DEGREE;
    expect(sail.state.wind.from).toBeLessThan(0);
    expect(sail.state.heel / DEGREE).toBeGreaterThan(15);
    expect(sail.state.heel / DEGREE).toBeLessThan(28);
    expect(sail.state.boom).toBeGreaterThan(0);
    expect(leeway).toBeGreaterThan(2);
    expect(leeway).toBeLessThan(8);
    expect(sail.state.reef).toBeGreaterThan(0.5);
  });

  it('trims itself about as well as the best hand, and badly trimmed it is slower', () => {
    for (const angle of [50, 75, 110, 150]) {
      const hand = Array.from({ length: 21 }, (_, at) => settled(8, angle, at / 20));
      expect(settled(8, angle)).toBeGreaterThan(Math.max(...hand) * 0.97);
      expect(Math.min(...hand)).toBeLessThan(Math.max(...hand) * 0.9);
    }
  });

  it('keeps enough way on to tack, and comes out of a gybe', () => {
    for (const wind of WINDS) {
      const beat = launch(wind, UPWIND - 0.8, 4);
      const before = beat.run(15).speed;
      let least = before;
      for (let step = 0; step < 60 * 12; step += 1) {
        beat.steer(UPWIND + 0.8);
        least = Math.min(least, beat.craft.speed);
      }
      expect(least).toBeGreaterThan(before * 0.35);
      expect(beat.craft.speed).toBeGreaterThan(before * 0.85);

      const run = launch(wind, 0.5, 4);
      run.run(10);
      const side = Math.sign(run.sail.state.boom);
      let last = run.sail.state.boom;
      for (let step = 0; step < 60 * 6; step += 1) {
        run.steer(-0.5);
        expect(Math.abs(run.sail.state.boom - last)).toBeLessThan(6 * TICK);
        expect(Math.abs(run.sail.state.heel / DEGREE)).toBeLessThan(35);
        last = run.sail.state.boom;
      }
      expect(Math.sign(run.sail.state.boom)).toBe(-side);
    }
  });

  it('gets going again from a standstill at any angle to the wind', () => {
    for (const wind of WINDS) {
      for (let angle = -180; angle < 180; angle += 15) {
        const { run } = launch(wind, UPWIND + angle * DEGREE);
        expect(run(14).speed).toBeGreaterThan(2);
      }
    }
  });

  it('falls off to the side it was last steered to', () => {
    for (const turn of [-1, 1]) {
      const { craft, run } = launch(8, UPWIND);
      run(0.6, { turn, push: 0 });
      run(8);
      expect(Math.sign(craft.heading - UPWIND)).toBe(turn);
    }
  });

  it('stops with the sheets let out, backs off a shore, and stays put until sheeted in', () => {
    for (const wind of WINDS) {
      const { craft, run } = launch(wind, UPWIND - 90 * DEGREE, 7);
      run(4.5, { turn: 0, push: -1 });
      expect(craft.speed).toBeLessThan(0.6);
      run(5, { turn: 0, push: -1 });
      expect(craft.speed).toBeLessThan(-0.4);
      expect(craft.speed).toBeGreaterThan(-2);
      run(6);
      expect(Math.abs(craft.speed)).toBeLessThan(1.2);
      run(1, { turn: 0, push: 1 });
      expect(run(8).speed).toBeGreaterThan(3);
    }
  });

  it('keeps its course and most of its speed through gusts', () => {
    const { sail, craft } = launch(8, UPWIND - 70 * DEGREE, 6);
    const { heading } = craft;
    let [least, most, heel] = [Infinity, 0, 0];
    for (let step = 0; step < 60 * 60; step += 1) {
      const gust = 10 * Math.max(0, Math.sin(step * TICK * 1.1));
      sail.move(TICK, craft, still, { x: 8 + gust, z: 0 });
      if (step < 600) continue;
      least = Math.min(least, craft.speed);
      most = Math.max(most, craft.speed);
      heel = Math.max(heel, Math.abs(sail.state.heel));
    }
    expect(most - least).toBeLessThan(1);
    expect(heel / DEGREE).toBeLessThan(32);
    expect(craft.heading).toBeCloseTo(heading, 5);
  });

  it('goes as fast at 20 frames a second as at 120', () => {
    const [slow, fast] = [1 / 20, 1 / 120].map((tick) => {
      const { run } = launch(8, UPWIND - 60 * DEGREE);
      return run(10, { turn: 0.1, push: 0 }, tick);
    });
    expect(Math.hypot(slow.x - fast.x, slow.z - fast.z)).toBeLessThan(1.5);
  });

  it('does nothing with the sails down', () => {
    const { sail, run } = launch(16, UPWIND - 90 * DEGREE, 4);
    sail.hoist = 0;
    expect(run(20).speed).toBeLessThan(1);
    expect(Math.abs(sail.state.heel)).toBeLessThan(0.05);
  });
});

describe('finding its way under sail', () => {
  function trip(wind: number, angle: number, distance: number) {
    const boat = launch(wind, 0);
    const to = { x: Math.cos(angle) * distance, z: Math.sin(angle) * distance };
    let [tacks, before, since, soonest, time] = [0, 0, 0, Infinity, 0];
    while (time < 160) {
      const { heading, upwind } = boat.sail.course(boat.craft, to);
      const side = upwind ? Math.sign(angleTo(heading!, UPWIND)) : 0;
      if (side && before && side !== before) {
        tacks += 1;
        soonest = Math.min(soonest, time - since);
      }
      if (side && side !== before) [before, since] = [side, time];
      boat.steer(heading!);
      time += TICK;
      if (Math.hypot(boat.craft.x - to.x, boat.craft.z - to.z) < 3) break;
    }
    return { time, tacks, soonest };
  }

  it('gets to any place in any wind, tacking when it lies upwind', () => {
    for (const wind of WINDS) {
      for (let angle = 0; angle < 360; angle += 30) {
        const { time, tacks, soonest } = trip(wind, angle * DEGREE, 100);
        expect(time).toBeLessThan(wind < 1 ? 80 : 50);
        expect(tacks).toBeLessThan(7);
        expect(soonest).toBeGreaterThan(1.5);
      }
      expect(trip(wind, UPWIND, 100).tacks).toBeGreaterThan(0);
      expect(trip(wind, 0, 100).tacks).toBe(0);
    }
  });

  it('takes the open tack, and says so when there is none', () => {
    const { sail, craft, run } = launch(8, UPWIND);
    run(0.1);
    const to = { x: -80, z: 0 };
    const north = sail.course(craft, to, (heading) => Math.sin(heading) < 0);
    expect(Math.sin(north.heading!)).toBeLessThan(0);
    const south = sail.course(craft, to, (heading) => Math.sin(heading) > 0);
    expect(Math.sin(south.heading!)).toBeGreaterThan(0);
    const none = sail.course(craft, to, () => false);
    expect(none).toMatchObject({ heading: null, upwind: true });
    expect(none.longer).toBeGreaterThan(1.5);
    expect(sail.course(craft, { x: 80, z: 0 }).upwind).toBe(false);
  });
});
