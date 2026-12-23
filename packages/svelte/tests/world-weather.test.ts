import { describe, expect, it } from 'vitest';
import { heavensAt } from '../src/lib/world-heavens.js';
import { sunTimes } from '../src/lib/world-sky.js';
import { FAIR, readWeather, windAlong } from '../src/lib/world-weather.js';

const DENVER = [39.74, -104.99] as const;
const MINUTE = 60_000;
const height = ({ y }: { y: number }) => (Math.asin(y) * 180) / Math.PI;

describe('time of day at a place', () => {
  // Denver on 23 December 2026: up at 7:18, down at 16:40, by the almanac.
  const rise = Date.UTC(2026, 11, 23, 14, 18);
  const set = Date.UTC(2026, 11, 23, 23, 40);

  it('knows when the sun rises and sets', () => {
    const day = sunTimes(Date.UTC(2026, 11, 23, 19), ...DENVER)[1];
    expect(Math.abs(day.rise - rise)).toBeLessThan(5 * MINUTE);
    expect(Math.abs(day.set - set)).toBeLessThan(5 * MINUTE);
  });

  it('has the sun and the moon where they really are', () => {
    expect(height(heavensAt(rise, ...DENVER).sun)).toBeCloseTo(-0.8, 0);
    const morning = heavensAt(rise, ...DENVER).sun;
    expect(morning.x).toBeGreaterThan(0.8); // in the east
    const noon = heavensAt((rise + set) / 2, ...DENVER).sun;
    expect(height(noon)).toBeCloseTo(90 - 39.74 - 23.44, 0);
    expect(noon.z).toBeGreaterThan(0.8); // in the south
    // Full moon on 24 December 2026 at 1:28 UTC, new moon on 9 December at 0:52.
    expect(heavensAt(Date.UTC(2026, 11, 24, 1, 28), ...DENVER).moonLit).toBeGreaterThan(0.99);
    expect(heavensAt(Date.UTC(2026, 11, 9, 0, 52), ...DENVER).moonLit).toBeLessThan(0.01);
  });
});

describe('readWeather', () => {
  it('is a fair day without news', () => {
    expect(readWeather(null)).toEqual(FAIR);
  });

  it('keeps amounts within bounds and fills in the rest', () => {
    const weather = readWeather({
      summary: '',
      cloud: 3,
      rain: -1,
      wind: 10,
      windFrom: Number.NaN,
    });
    expect(weather).toMatchObject({ cloud: 1, rain: 0, snow: 0, wind: 10, gusts: 15 });
    expect(weather.windFrom).toBe(FAIR.windFrom);
  });

  it('never has gusts weaker than the wind', () => {
    expect(readWeather({ summary: '', wind: 10, gusts: 4 }).gusts).toBe(10);
  });

  it('turns where the wind comes from into where it goes', () => {
    const south = windAlong(0);
    expect(south.x).toBeCloseTo(0);
    expect(south.z).toBeCloseTo(1);
    expect(windAlong(270).x).toBeCloseTo(1);
  });
});
