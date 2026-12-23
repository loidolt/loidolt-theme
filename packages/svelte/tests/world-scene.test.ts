import { describe, expect, it } from 'vitest';
import { rise, shapeLand } from '../src/lib/world-land.js';
import { shoreMap } from '../src/lib/world-shore.js';
import { lightOf } from '../src/lib/world-air.js';
import { heavensAt } from '../src/lib/world-heavens.js';
import { arrival, DAY, nextTime, NOWHERE, TIMES } from '../src/lib/world-sky.js';
import { FAIR } from '../src/lib/world-weather.js';

describe('the sea', () => {
  const shoreAt = shoreMap((x, z) => Math.hypot(x - 5, z) < 4, { x: 0, z: 0 }, 60, 120);

  it('knows how far it is to the shore', () => {
    expect(shoreAt(5, 0)).toBe(0);
    expect(Math.abs(shoreAt(19, 0) - 10)).toBeLessThan(1);
    expect(shoreAt(-13, 0)).toBeGreaterThan(12);
    // Off the map there is only open water.
    expect(shoreAt(400, 0)).toBeGreaterThan(100);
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

const DENVER = { latitude: 39.74, longitude: -104.99 };
const MIDNIGHT = Date.UTC(2026, 11, 23, 7);
const at = (time: number, weather = {}, place = DENVER) =>
  lightOf({ ...heavensAt(time, place.latitude, place.longitude), ...FAIR, ...weather });

describe('the light', () => {
  const day = Array.from({ length: 288 }, (_, step) => MIDNIGHT + step * 300_000);

  it('never comes from below', () => {
    for (const time of day) {
      const { from } = at(time);
      expect(from.y).toBeGreaterThan(0);
      expect(Math.hypot(from.x, from.y, from.z)).toBeCloseTo(1);
    }
  });

  it('is all but gone when it changes over between sun, moon and stars', () => {
    let before = at(day[0]);
    for (const time of day.slice(1)) {
      const now = at(time);
      const turned = Math.hypot(now.from.x - before.from.x, now.from.z - before.from.z);
      if (turned > 0.2) expect(Math.min(now.strength, before.strength)).toBeLessThan(0.25);
      before = now;
    }
  });

  it('changes little by little', () => {
    let before = at(day[0]);
    for (const time of day.slice(1)) {
      const now = at(time);
      now.horizon.forEach((part, index) =>
        expect(Math.abs(part - before.horizon[index])).toBeLessThan(0.12)
      );
      expect(Math.abs(now.lamps - before.lamps)).toBeLessThan(0.15);
      before = now;
    }
  });

  it('has bright days, and lamps at night', () => {
    const noon = at(Date.UTC(2026, 11, 23, 19));
    const night = at(Date.UTC(2026, 11, 24, 5));
    expect(noon.lamps).toBe(0);
    expect(night.lamps).toBe(1);
    expect(noon.strength).toBeGreaterThan(night.strength * 1.5);
    // A new moon leaves it to the stars.
    expect(at(Date.UTC(2026, 11, 9, 5)).strength).toBeLessThan(night.strength / 2);
  });

  it('loses its shadows and its reach to clouds and fog', () => {
    const noon = Date.UTC(2026, 11, 23, 19);
    const [fair, grey, fog] = [at(noon), at(noon, { cloud: 1 }), at(noon, { fog: 0.9 })];
    expect(grey.strength).toBeLessThan(fair.strength / 5);
    expect(grey.contrast).toBeLessThan(0.4);
    expect(grey.fill).toBeGreaterThan(fair.fill * 0.8);
    expect(fog.sight).toBeLessThan(fair.sight / 2);
    expect(at(noon, { cloud: 1, thunder: 1 }).lamps).toBeGreaterThan(0.3);
  });

  it('hides the sky in fog, and what is more than a little way off', () => {
    const noon = heavensAt(Date.UTC(2026, 11, 23, 19), DENVER.latitude, DENVER.longitude);
    const clear = lightOf({ ...noon, ...FAIR });
    const foggy = lightOf({ ...noon, ...FAIR, fog: 0.9 });
    expect(clear.murk).toBe(0);
    expect(foggy.murk).toBe(1);
    expect(foggy.sight).toBeLessThan(clear.sight * 0.2);
    const apart = ({ zenith, horizon }: typeof clear) =>
      Math.hypot(...zenith.map((part, index) => part - horizon[index]));
    expect(apart(foggy)).toBeLessThan(apart(clear) * 0.2);
  });
});

describe('the times of day', () => {
  it('go round in order, forward in time', () => {
    for (const place of [DENVER, NOWHERE]) {
      let time = MIDNIGHT;
      const names = Array.from({ length: 10 }, () => {
        const next = nextTime(time, place);
        expect(next.time).toBeGreaterThan(time);
        expect(next.time - time).toBeLessThan(DAY);
        time = next.time;
        return next.name;
      });
      const order = TIMES.map(({ name }) => name);
      const first = order.indexOf(names[0]);
      expect(names).toEqual(names.map((_, index) => order[(first + index) % order.length]));
    }
  });

  it('greets people by day in a light theme and by night in a dark one', () => {
    expect(at(arrival('light'), {}, NOWHERE).lamps).toBe(0);
    expect(at(arrival('dark'), {}, NOWHERE).lamps).toBe(1);
  });
});
