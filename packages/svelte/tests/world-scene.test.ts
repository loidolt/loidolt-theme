import { describe, expect, it } from 'vitest';
import { rise, shapeLand } from '../src/lib/world-land.js';
import { shoreMap, swellAt } from '../src/lib/world-sea.js';
import { ARRIVAL, HOURS, sunAt } from '../src/lib/world-sky.js';

describe('the sea', () => {
  const shoreAt = shoreMap((x, z) => Math.hypot(x - 5, z) < 4, { x: 0, z: 0 }, 60, 120);

  it('knows how far it is to the shore', () => {
    expect(shoreAt(5, 0)).toBe(0);
    expect(Math.abs(shoreAt(19, 0) - 10)).toBeLessThan(1);
    expect(shoreAt(-13, 0)).toBeGreaterThan(12);
    // Off the map there is only open water.
    expect(shoreAt(400, 0)).toBeGreaterThan(100);
  });

  it('is calm along the shore and never higher than a boat can ride', () => {
    for (let time = 0; time < 30; time += 0.7) {
      expect(Math.abs(swellAt(3, 4, time, 0.4))).toBe(0);
      expect(Math.abs(swellAt(time * 3, 4, time, 100))).toBeLessThan(0.4);
    }
  });
});

describe('the land', () => {
  it('rises out of the water, and is flat where something stands', () => {
    const levelAt = (x: number, z: number) => Math.max(0, Math.ceil(6 - Math.hypot(x, z)));
    const { heightAt, faces } = shapeLand(
      levelAt,
      20,
      0.6,
      [{ x: 2, z: 0, level: 4, radius: 1.2 }],
      () => 0.5
    );
    expect(heightAt(9, 0)).toBeLessThan(0);
    expect(heightAt(0, 0)).toBeGreaterThan(2);
    for (const [x, z] of [
      [2, 0],
      [2.5, 0.4],
      [1.6, -0.4],
    ]) {
      expect(heightAt(x, z)).toBeCloseTo(rise(4, 0.6), 1);
    }
    for (const points of Object.values(faces)) expect(points.length % 9).toBe(0);
    expect(faces.rock.length + faces.grass.length).toBeGreaterThan(0);
  });
});

describe('the sky', () => {
  it('always has the sun or the moon above the horizon', () => {
    for (let hour = 0; hour < 24; hour += 0.25) expect(sunAt(hour).y).toBeGreaterThan(0);
  });

  it('moves the light over from sun to moon while neither is to be seen', () => {
    expect(sunAt(19.89).risen).toBeLessThan(0.05);
    expect(sunAt(19.91).risen).toBeLessThan(0.05);
    expect(sunAt(ARRIVAL.light).risen).toBe(1);
  });

  it('offers the times of day in order', () => {
    const hours = HOURS.map(({ hour }) => hour);
    expect(hours).toEqual([...hours].sort((a, b) => a - b));
  });
});
