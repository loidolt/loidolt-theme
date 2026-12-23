import { describe, expect, it } from 'vitest';
import { createFloat } from '../src/lib/world-float.js';
import { createRipples } from '../src/lib/world-ripples.js';
import { drawRuffle } from '../src/lib/world-ruffle.js';
import { shoreMap } from '../src/lib/world-shore.js';
import { createWaves, strengthOf } from '../src/lib/world-waves.js';
import type { Craft } from '../src/lib/world-pilot.js';
import { disturb } from '../src/lib/world-wake.js';

const NEAR = { x: 0, z: 0 };
const shore = () => ({ distance: 0, outX: 0, outZ: 0, lee: 0 });
/** One round island of radius 4 at x 5. */
const island = () => shoreMap((x, z) => Math.hypot(x - 5, z) < 4, NEAR, 80, 160);
const open = () => shoreMap(() => false, NEAR, 40, 40);

describe('the shores', () => {
  it('point away from land', () => {
    const at = island().at(12, 0, shore());
    expect(at.distance).toBeCloseTo(3, 0);
    expect(at.outX).toBeGreaterThan(0.95);
    expect(Math.abs(at.outZ)).toBeLessThan(0.2);
  });

  it('keep the wind off the water behind them, and only there', () => {
    const shores = island();
    for (const [x, z] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [0.6, 0.8],
    ]) {
      shores.shelter(x, z);
      expect(shores.at(5 + x * 7, z * 7, shore()).lee).toBeGreaterThan(0.6);
      expect(shores.at(5 - x * 7, -z * 7, shore()).lee).toBeLessThan(0.05);
      expect(shores.at(5 + x * 25, z * 25, shore()).lee).toBeLessThan(0.4);
    }
  });
});

describe('the waves', () => {
  const highest = (speed: number, shores = open()) => {
    const waves = createWaves(shores);
    let most = 0;
    for (let index = 0; index < 400; index += 1) {
      waves.update(0.1, { x: 1, z: 0, speed });
      most = Math.max(most, Math.abs(waves.heightAt(index % 7, index % 11)));
    }
    return most;
  };

  it('grow with the wind, but a small boat can always ride them', () => {
    expect(highest(1)).toBeLessThan(highest(5));
    expect(highest(5)).toBeLessThan(highest(14));
    expect(highest(60)).toBeLessThan(1);
    expect(highest(0)).toBeLessThan(highest(5) * 0.15);
    expect(strengthOf(5.5)).toBeCloseTo(1);
  });

  it('do not jump when the wind turns, even far from the middle of the world', () => {
    const waves = createWaves(open());
    const near = { x: 400, z: -300 };
    waves.update(1 / 60, { x: 1, z: 0, speed: 8 });
    let before = waves.heightAt(near.x, near.z);
    for (let index = 0; index < 600; index += 1) {
      waves.update(1 / 60, { x: 0, z: -1, speed: 14 });
      const height = waves.heightAt(near.x, near.z);
      expect(Math.abs(height - before)).toBeLessThan(0.06);
      before = height;
    }
    expect(waves.heading).toBeLessThan(-0.9);
  });

  it('never race when the wind turns, however far away one looks', () => {
    /** The fastest the water rises or falls at a place in 25 seconds. */
    const fastest = (first: { x: number; z: number }, then: { x: number; z: number }) => {
      const waves = createWaves(open());
      waves.update(0, { ...first, speed: 9 });
      let before = waves.heightAt(700, 500);
      let most = 0;
      for (let index = 0; index < 1500; index += 1) {
        waves.update(1 / 60, { ...then, speed: 9 });
        const height = waves.heightAt(700, 500);
        most = Math.max(most, Math.abs(height - before) * 60);
        before = height;
      }
      return most;
    };
    const steady = fastest({ x: 1, z: 0 }, { x: 1, z: 0 });
    expect(fastest({ x: 1, z: 0 }, { x: -0.8, z: 0.6 })).toBeLessThan(steady * 1.4);
  });

  it('come round to the new wind without the sea going flat', () => {
    const waves = createWaves(open());
    const heights = () => {
      let sum = 0;
      for (let at = 2; at < 24; at += 4) sum += waves.trains[at] ** 2;
      return Math.sqrt(sum);
    };
    waves.update(0, { x: 1, z: 0, speed: 9 });
    const usual = heights();
    let least = usual;
    for (let index = 0; index < 1800; index += 1) {
      waves.update(1 / 60, { x: 0, z: 1, speed: 9 });
      least = Math.min(least, heights());
    }
    expect(least).toBeGreaterThan(usual * 0.4);
    expect(Math.atan2(waves.trains[1], waves.trains[0])).toBeCloseTo(Math.PI / 2 - 0.14);
    expect(heights()).toBeCloseTo(usual);
  });

  it('run with the wind, all of them together', () => {
    for (const angle of [0, 1, 2.5, -2]) {
      const waves = createWaves(open());
      waves.update(0, { x: Math.cos(angle), z: Math.sin(angle), speed: 6 });
      let [x, z] = [0, 0];
      for (let at = 0; at < 24; at += 4) {
        const [waveX, waveZ, height] = waves.trains.subarray(at, at + 3);
        x += waveX * Math.hypot(waveX, waveZ) * height ** 2;
        z += waveZ * Math.hypot(waveX, waveZ) * height ** 2;
        // None of them against it, or nearly across.
        expect(
          (waveX * Math.cos(angle) + waveZ * Math.sin(angle)) / Math.hypot(waveX, waveZ)
        ).toBeGreaterThan(0.85);
      }
      expect(Math.cos(Math.atan2(z, x) - angle)).toBeGreaterThan(0.995);
    }
  });

  it('move the way the wind blows', () => {
    const waves = createWaves(open());
    const breeze = { x: 0.6, z: -0.8, speed: 6 };
    waves.update(0, breeze);
    const before = (x: number, z: number) => waves.heightAt(x, z);
    const line = Array.from({ length: 200 }, (_, at) =>
      before(at * 0.3 * 0.6 + 200, at * 0.3 * -0.8)
    );
    waves.update(0.2, breeze);
    const unlike = (shift: number) =>
      line.reduce(
        (sum, height, at) =>
          sum +
          (waves.heightAt((at * 0.3 + shift) * 0.6 + 200, (at * 0.3 + shift) * -0.8) - height) ** 2,
        0
      );
    expect(unlike(0.4)).toBeLessThan(unlike(0) * 0.5);
    expect(unlike(0.4)).toBeLessThan(unlike(-0.4) * 0.2);
  });

  it('build up on their way over a lake', () => {
    const lake = { x: 0, z: 0, radius: 100 };
    const waves = createWaves(
      shoreMap((x, z) => Math.hypot(x, z) > 100, NEAR, 240, 240),
      lake
    );
    const highestAt = (from: number) => {
      let most = 0;
      for (let x = 0; x < 20; x += 0.5) {
        for (let z = -20; z < 20; z += 1) most = Math.max(most, waves.heightAt(from + x, z));
      }
      return most;
    };
    waves.update(0, { x: 1, z: 0, speed: 6 });
    expect(highestAt(-85)).toBeLessThan(highestAt(-10) * 0.85);
  });

  it('stand still when no time passes', () => {
    const waves = createWaves(island());
    waves.update(0, { x: 1, z: 0, speed: 6 });
    const height = waves.heightAt(-8, 3);
    waves.update(0, { x: 1, z: 0, speed: 6 });
    expect(waves.heightAt(-8, 3)).toBeCloseTo(height, 8);
  });
});

describe('living water', () => {
  const run = (ripples: ReturnType<typeof createRipples>, seconds: number) => {
    for (let at = 0; at < seconds; at += 1 / 60) ripples.step(1 / 60);
  };

  it('sends rings out from where it is pushed, and comes to rest', () => {
    const ripples = createRipples(80, 0.4, () => true);
    ripples.follow(100, -50);
    ripples.push(100, -50, 0.6, 0.3);
    expect(ripples.heightAt(100, -50)).toBeGreaterThan(0.15);
    expect(ripples.heightAt(104, -50)).toBe(0);
    let most = 0;
    for (let at = 0; at < 120; at += 1) {
      ripples.step(1 / 60);
      most = Math.max(most, ripples.heightAt(104, -50));
    }
    expect(most).toBeGreaterThan(0.004);
    run(ripples, 40);
    expect(ripples.step(1)).toBe(false);
    expect(ripples.heightAt(104, -50)).toBe(0);
  });

  it('keeps what lies there when its window moves on, and starts clean where it is new', () => {
    const ripples = createRipples(40, 0.5, () => true);
    ripples.follow(0, 0);
    for (const [x, z] of [
      [3, 2],
      [-6, 5],
      [7, -7],
    ]) {
      ripples.froth(x, z, 0.8, 0.9);
    }
    const before = ripples.foamAt(3, 2);
    for (const [x, z] of [
      [2.5, 0],
      [2.5, 3.5],
      [-2, 1.5],
      [0, -2],
    ]) {
      ripples.follow(x, z);
      expect(ripples.foamAt(3, 2)).toBeCloseTo(before);
      expect(ripples.foamAt(x + 9, z + 9)).toBeLessThan(0.02);
      expect(ripples.foamAt(x - 9, z - 9)).toBeLessThan(0.02);
    }
    ripples.follow(500, 0);
    expect(ripples.foamAt(500, 0)).toBe(0);
    ripples.follow(0, 0);
    expect(ripples.foamAt(3, 2)).toBe(0);
  });

  it('stays bounded however hard a boat churns it', () => {
    const ripples = createRipples(60, 0.4, (x) => x < 6);
    let x = -100;
    for (let at = 0; at < 1200; at += 1) {
      x += 0.15;
      ripples.follow(Math.min(x, 5), 0);
      ripples.push(Math.min(x, 5), 0, 0.5, 0.12);
      ripples.froth(Math.min(x, 5), 0, 0.5, 0.2);
      ripples.step(1 / 60);
    }
    for (let z = -8; z < 8; z += 0.5) expect(Math.abs(ripples.heightAt(3, z))).toBeLessThan(1);
    expect(ripples.heightAt(7, 0)).toBe(0);
  });

  it('has foam but no ripples when motion is reduced', () => {
    const ripples = createRipples(40, 0.5, () => true, true);
    ripples.follow(0, 0);
    ripples.push(0, 0, 1, 0.4);
    ripples.froth(0, 0, 1, 0.4);
    ripples.step(1 / 60);
    expect(ripples.heightAt(0, 0)).toBe(0);
    expect(ripples.foamAt(0, 0)).toBeGreaterThan(0.2);
  });
});

describe('the drawing of small water', () => {
  it('repeats without a seam', () => {
    const side = 64;
    const pixels = drawRuffle(side);
    const jump = (from: number, to: number) => {
      let sum = 0;
      for (let row = 0; row < side; row += 1) {
        sum += Math.abs(pixels[(row * side + from) * 4 + 3] - pixels[(row * side + to) * 4 + 3]);
      }
      return sum / side;
    };
    expect(jump(side - 1, 0)).toBeLessThan(jump(20, 21) * 3 + 2);
  });
});

describe('something that floats', () => {
  const hull = { length: 1.2, beam: 0.6, heave: 5, pitch: 4, roll: 3, steady: 0.3 };

  it('settles on the water, however it lies', () => {
    const float = createFloat(hull);
    const at = { x: 0, z: 0, heading: 0 };
    float.step(1 / 60, at, () => 0);
    for (let step = 0; step < 900; step += 1) float.step(1 / 60, at, (x) => 1 + x * 0.1);
    expect(float.y).toBeCloseTo(1, 2);
    expect(float.pitch).toBeCloseTo(Math.atan(0.1), 2);
    expect(float.roll).toBeCloseTo(0, 3);
  });

  it('has weight, and stays in one piece at a low frame rate', () => {
    const float = createFloat(hull);
    const at = { x: 0, z: 0, heading: 1 };
    float.step(0.05, at, () => 0);
    float.step(1 / 60, at, () => 1);
    expect(float.y).toBeLessThan(0.1);
    let most = 0;
    for (let step = 0; step < 200; step += 1) {
      float.step(0.05, at, () => 1);
      most = Math.max(most, float.y);
    }
    expect(most).toBeGreaterThan(1.05);
    expect(most).toBeLessThan(1.6);
  });

  it('is where it is put when the world stands still', () => {
    const float = createFloat(hull);
    float.step(0, { x: 9, z: 0, heading: 0 }, (x) => x);
    expect(float.y).toBeCloseTo(9);
  });
});

describe('disturb', () => {
  const hull = { length: 1.15, beam: 0.6, deep: 0.2 };
  /** Foam to port and to starboard of a boat that heads along x, in one second. */
  function foam(craft: Partial<Craft>) {
    const sides = { port: 0, starboard: 0, all: 0, pushed: 0 };
    const sea = {
      push: (_x: number, _z: number, _radius: number, amount: number) => {
        sides.pushed += amount;
      },
      froth: (_x: number, z: number, _radius: number, amount: number) => {
        sides.all += amount;
        if (z > 0.2) sides.starboard += amount;
        if (z < -0.2) sides.port += amount;
      },
    };
    const whole = { x: 0, y: 0, z: 0, heading: 0, speed: 0, lean: 0, ...craft };
    for (let step = 0; step < 60; step += 1) disturb(sea, hull, whole, { slam: 0 }, 1 / 60);
    return sides;
  }

  it('foams on the side the boat slides toward, and moves water without making any', () => {
    const right = foam({ speed: 6, throttle: 1, drift: 2 });
    const left = foam({ speed: 6, throttle: 1, drift: -2 });
    expect(right.starboard).toBeGreaterThan(right.port * 1.5);
    expect(left.port).toBeCloseTo(right.starboard);
    expect(right.pushed).toBeCloseTo(0);
  });

  it('churns when the engine works, most of all before the boat follows', () => {
    expect(foam({}).all).toBe(0);
    expect(foam({ throttle: 1 }).all).toBeGreaterThan(5);
    expect(foam({ throttle: -1, speed: 3 }).all).toBeGreaterThan(foam({ speed: 3 }).all);
    expect(foam({ throttle: 1, speed: 6 }).all).toBeGreaterThan(
      foam({ throttle: 0, speed: 6 }).all
    );
  });
});
