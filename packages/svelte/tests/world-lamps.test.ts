import { describe, expect, it } from 'vitest';
import { carried, shownTo } from '../src/lib/world-lamps.js';

const SIDE = (112.5 * Math.PI) / 180;

describe('the lights a craft carries', () => {
  it('show on their own side, from right ahead to just behind abeam', () => {
    const starboard = (from: number) => shownTo(from, SIDE / 2, SIDE);
    expect(starboard(0.2)).toBe(1);
    expect(starboard(Math.PI / 2)).toBe(1);
    expect(starboard(-0.2)).toBe(0);
    expect(starboard(Math.PI)).toBe(0);
    const stern = (from: number) => shownTo(from, Math.PI, 2 * (Math.PI - SIDE));
    expect(stern(Math.PI)).toBe(1);
    expect(stern(-3)).toBe(1);
    expect(stern(1.5)).toBe(0);
    expect(shownTo(2)).toBe(1);
  });

  it('are on in the dark and in fog, and off on a clear day', () => {
    expect(carried(1, 0.3)).toBe(1);
    expect(carried(0, 0.85)).toBe(1);
    expect(carried(0, 0.45)).toBe(0);
  });
});
