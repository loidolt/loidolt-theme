import { describe, expect, it } from 'vitest';
import { createWind } from '../src/lib/world-wind.js';

class Vector {
  x = 0;
  y = 0;
  z = 0;
  w = 0;
  constructor(...values: number[]) {
    this.set(...values);
  }
  set(x = 0, y = 0, z = 0, w = 0) {
    Object.assign(this, { x, y, z, w });
  }
}
const THREE = { Vector2: Vector, Vector3: Vector, Vector4: Vector };
const eye = { x: 0, z: 0 };

describe('the wind', () => {
  it.each([
    [0, 0, 1],
    [90, -1, 0],
    [180, 0, -1],
    [270, 1, 0],
  ])('from %i degrees blows the other way', (from, x, z) => {
    const wind = createWind(THREE);
    wind.set({ speed: 5, from }, true);
    expect(wind.now.x).toBeCloseTo(x);
    expect(wind.now.z).toBeCloseTo(z);
  });

  it('comes about slowly, the short way round', () => {
    const wind = createWind(THREE);
    wind.set({ speed: 2, from: 350 }, true);
    wind.set({ speed: 12, gusts: 20, from: 10 });
    for (let time = 0; time < 60; time += 1 / 30) {
      wind.update(1 / 30, eye);
      expect(wind.now.z).toBeGreaterThan(0.95);
      expect(Math.hypot(wind.now.x, wind.now.z)).toBeCloseTo(1);
      if (time < 1) expect(wind.now.speed).toBeLessThan(5);
    }
    expect(wind.now.speed).toBeCloseTo(12, 1);
    expect(wind.now.x).toBeCloseTo(-Math.sin(Math.PI / 18), 2);
  });

  it('brings gusts that come and go, up to the ones reported', () => {
    const wind = createWind(THREE);
    wind.set({ speed: 8, gusts: 18, from: 270 }, true);
    const seen: number[] = [];
    for (let time = 0; time < 120; time += 1 / 10) {
      wind.update(1 / 10, eye);
      seen.push(wind.now.gust);
    }
    expect(Math.min(...seen)).toBeLessThan(0.5);
    expect(Math.max(...seen)).toBeGreaterThan(8);
    expect(Math.max(...seen)).toBeLessThanOrEqual(10.001);
  });

  it('turns without sweeping far gusts over the world', () => {
    const wind = createWind(THREE);
    wind.set({ speed: 6, gusts: 12, from: 250 }, true);
    wind.set({ speed: 6, gusts: 12, from: 20 });
    let before = wind.gustAt(600, 400);
    for (let step = 0; step < 1500; step += 1) {
      wind.update(1 / 60, { x: 0, z: 0 });
      const gust = wind.gustAt(600, 400);
      expect(Math.abs(gust - before) * 60).toBeLessThan(12);
      before = gust;
    }
    expect(wind.now.x).toBeCloseTo(Math.cos((110 * Math.PI) / 180), 1);
  });

  it('carries a gust along with it', () => {
    const wind = createWind(THREE);
    wind.set({ speed: 10, gusts: 10, from: 270 }, true);
    const before = wind.gustAt(0, 3);
    // 11 with half a gust, at 0.9 units for each metre.
    for (let step = 0; step < 100; step += 1) wind.update(0.02, eye);
    expect(wind.gustAt(2 * 11 * 0.9, 3)).toBeCloseTo(before, 1);
  });

  it('blows harder higher up, where it also rises and sinks', () => {
    const wind = createWind(THREE);
    wind.set({ speed: 10, gusts: 18, from: 270 }, true);
    const low = wind.airAt(4, 9);
    const high = wind.airAt(4, 9, 14);
    expect(low.x).toBeCloseTo(10 + wind.gustAt(4, 9));
    expect(low.y).toBeCloseTo(0);
    expect(high.x / low.x).toBeGreaterThan(1.25);
    expect(high.x / low.x).toBeLessThan(1.4);
    const rises = Array.from({ length: 200 }, (_, at) => wind.airAt(at, 9, 14).y);
    expect(Math.max(...rises)).toBeGreaterThan(1);
    expect(Math.min(...rises)).toBeLessThan(-1);
    expect(Math.max(...rises.map(Math.abs))).toBeLessThan(3);
  });

  it('stands still when calm', () => {
    const wind = createWind(THREE, true);
    wind.set({ speed: 10, gusts: 20, from: 200 });
    wind.update(1, eye);
    expect(wind.now).toMatchObject({ speed: 10, gust: 0 });
    expect(wind.gustAt(5, 5)).toBe(0);
    expect(wind.uniforms.windPhase.value).toMatchObject({ x: 0, y: 0, z: 0 });
  });
});
