import { describe, expect, it } from 'vitest';
import { ALONG, AROUND, createTops, FURTHEST, ROWS } from '../src/lib/world-reach.js';

/** A block of 1 by 6 units, 4 east of the middle, as the two triangles of its roof. */
const roofed = (height: number) => {
  const tops = createTops({ x: 0, z: 0 }, 40);
  tops.add([4, height, -3, 5, height, -3, 5, height, 3]);
  tops.add([4, height, -3, 5, height, 3, 4, height, 3]);
  return tops;
};
/** How high the shadow of a lamp in the middle reaches, in one direction and so far out. */
function shadowAt(tops: ReturnType<typeof createTops>, y: number, turn: number, far: number) {
  const map = new Uint8Array(ALONG * ROWS);
  tops.survey({ x: 0, y, z: 0 }, 0.3, 30, map);
  const step = Math.round(Math.sqrt(far / FURTHEST) * ALONG - 0.5);
  const row = 1 + (((Math.round(turn * AROUND) % AROUND) + AROUND) % AROUND);
  return (map[row * ALONG + step] / 255) * 20 - 2;
}

describe('the light of a lamp', () => {
  it('stops at what is higher than the lamp, and only behind it', () => {
    const tops = roofed(3);
    expect(tops.topAt(4.5, 0)).toBeCloseTo(3, 1);
    expect(tops.topAt(6, 0)).toBe(-2);
    expect(shadowAt(tops, 2, 0, 3)).toBeLessThan(0);
    // The shadow rises further out.
    expect(shadowAt(tops, 2, 0, 9)).toBeGreaterThan(3.5);
    expect(shadowAt(tops, 2, 0, 18)).toBeGreaterThan(shadowAt(tops, 2, 0, 9));
    expect(shadowAt(tops, 2, 0.5, 9)).toBeLessThan(0);
    expect(shadowAt(tops, 2, 0.25, 9)).toBeLessThan(0);
  });

  it('passes over what is lower, and reaches the ground again further out', () => {
    const tops = roofed(1);
    const [close, far] = [shadowAt(tops, 2, 0, 6), shadowAt(tops, 2, 0, 16)];
    expect(close).toBeGreaterThan(0);
    expect(close).toBeLessThan(1.2);
    expect(far).toBeLessThan(0);
  });

  it('closes the circle', () => {
    const map = new Uint8Array(ALONG * ROWS);
    roofed(3).survey({ x: 0, y: 2, z: 0 }, 0.3, 30, map);
    const row = (index: number) => [...map.slice(index * ALONG, (index + 1) * ALONG)];
    expect(row(0)).toEqual(row(AROUND));
    expect(row(AROUND + 1)).toEqual(row(1));
  });
});
