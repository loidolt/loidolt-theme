import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createStreaks, windiness } from '../src/lib/world-blown.js';
import { breeze } from '../src/lib/world-sail.js';
import { createWind } from '../src/lib/world-wind.js';

const light = { horizon: new THREE.Color(0.5, 0.5, 0.5), air: new THREE.Color(0.5, 0.5, 0.5) };
const fog = { near: 10, far: 200 };
const boat = { x: 0, z: 0 };

function sail(speed: number, { calm = false, shown = true, seconds = 5 } = {}) {
  const wind = createWind(THREE, calm);
  wind.set({ speed, gusts: speed, from: 270 }, true);
  const made = createStreaks(THREE, wind, 'high', calm);
  for (let time = 0; time < seconds; time += 0.05) made.update(0.05, shown, boat, light, fog);
  const { uniforms } = made.streaks.material;
  return { made, uniforms, count: made.streaks.geometry.instanceCount as number };
}

describe('the streaks of wind around the boat', () => {
  it('grow in number, length and pace with the wind that the sails feel', () => {
    const [light, fresh, storm] = [1, 8, 25].map((speed) => sail(speed));
    for (const [less, more] of [
      [light, fresh],
      [fresh, storm],
    ]) {
      expect(more.count).toBeGreaterThan(less.count);
      expect(more.uniforms.extent.value).toBeGreaterThan(less.uniforms.extent.value);
      expect(more.uniforms.runs.value).toBeGreaterThan(less.uniforms.runs.value);
    }
    expect(windiness(breeze(0))).toBe(0);
    expect(windiness(breeze(60))).toBe(1);
  });

  it('show only while someone sails', () => {
    const { made } = sail(8, { shown: false });
    expect(made.streaks.visible).toBe(false);
    for (let time = 0; time < 1.2; time += 0.05) made.update(0.05, true, boat, light, fog);
    expect(made.streaks.visible).toBe(true);
    for (let time = 0; time < 1.2; time += 0.05) made.update(0.05, false, boat, light, fog);
    expect(made.streaks.visible).toBe(false);
  });

  it('stand still without motion, and can be stilled on the way', () => {
    const { uniforms } = sail(8, { calm: true });
    expect(uniforms.still.value).toBe(1);
    expect(uniforms.runs.value).toBe(0);
    expect(uniforms.strength.value).toBeGreaterThan(0);

    const { made, uniforms: moving } = sail(8);
    const before = moving.runs.value;
    made.setCalm(true);
    made.update(0.05, true, boat, light, fog);
    expect(moving.runs.value).toBe(before);
    expect(moving.still.value).toBe(1);
  });

  it('are fewer on weak devices', () => {
    const { made, count } = sail(25);
    made.setQuality('low');
    made.update(0.05, true, boat, light, fog);
    expect(made.streaks.geometry.instanceCount).toBeLessThan(count);
  });
});
