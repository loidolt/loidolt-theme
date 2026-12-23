import { describe, expect, it } from 'vitest';
import { drawnMeasure, drawnPoints, ringArea, withDrawnPoint } from '../../src/lib/core/draw.js';
import type { Geometry, LngLat } from '../../src/lib/core/types.js';

const square: LngLat[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const hole: LngLat[] = [
  [0.4, 0.4],
  [0.6, 0.4],
  [0.6, 0.6],
  [0.4, 0.4],
];
const polygon: Geometry = { type: 'Polygon', coordinates: [[...square, square[0]], hole] };

describe('drawn shapes', () => {
  it('measures a ring on the sphere, open or closed, in either direction', () => {
    // One degree by one degree at the equator is about 12,364 square kilometres.
    expect(ringArea(square) / 1e6).toBeCloseTo(12_364, -1);
    expect(ringArea([...square, square[0]])).toBeCloseTo(ringArea(square), 3);
    expect(ringArea([...square].reverse())).toBeCloseTo(ringArea(square), 3);
  });

  it('reads and replaces points, keeping the ring closed and its holes', () => {
    expect(drawnPoints(polygon)).toEqual(square);
    expect(withDrawnPoint(polygon, 0, [-1, -1])).toEqual({
      type: 'Polygon',
      coordinates: [[[-1, -1], ...square.slice(1), [-1, -1]], hole],
    });
  });

  it('words the measure for a line and an area, and leaves points alone', () => {
    expect(drawnMeasure({ type: 'LineString', coordinates: square.slice(0, 2) })).toBe('111 km');
    expect(drawnMeasure(polygon)).toMatch(/km²$/);
    expect(drawnMeasure({ type: 'Point', coordinates: [0, 0] })).toBe('');
    expect(drawnMeasure(null)).toBe('');
  });
});
